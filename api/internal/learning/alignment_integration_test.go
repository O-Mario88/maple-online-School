package learning

import (
	"context"
	"net/http"
	"testing"
	"time"
)

func (w *world) scalar(sql string, args ...any) int64 {
	w.t.Helper()
	var id int64
	if err := w.pool.QueryRow(context.Background(), sql, args...).Scan(&id); err != nil {
		w.t.Fatalf("%s: %v", sql, err)
	}
	return id
}

// topic makes a topic of the curriculum with this many learning outcomes.
func (w *world) topic(outcomes int) (id int64, ids []int64) {
	w.t.Helper()
	version := w.scalar(`SELECT min(id) FROM curriculum_curriculumversion`)
	id = w.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		VALUES ('Topic ' || $1, 900, (SELECT min(id) FROM curriculum_classlevel), (SELECT min(id) FROM curriculum_subject)) RETURNING id`, suffix())
	for range outcomes {
		ids = append(ids, w.scalar(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id)
			VALUES ('Outcome ' || $1, $2, $3) RETURNING id`, suffix(), version, id))
	}
	w.t.Cleanup(func() {
		ctx := context.Background()
		for _, sql := range []string{
			`UPDATE assessments_assessment SET topic_id = NULL WHERE topic_id = $1`,
			`DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`,
			`DELETE FROM curriculum_topic WHERE id = $1`,
		} {
			if _, err := w.pool.Exec(ctx, sql, id); err != nil {
				w.t.Errorf("clean up the topic: %v", err)
			}
		}
	})
	return id, ids
}

// term makes a term of the school that runs these days, counted from today.
func (w *world) term(school int64, from, to int) int64 {
	w.t.Helper()
	id := w.scalar(`INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term ' || $1, (now() AT TIME ZONE 'Africa/Kampala')::date + $2::int, (now() AT TIME ZONE 'Africa/Kampala')::date + $3::int, false, $4) RETURNING id`,
		suffix(), from, to, school)
	w.t.Cleanup(func() {
		ctx := context.Background()
		for _, sql := range []string{
			`UPDATE assessments_assessment SET term_id = NULL WHERE term_id = $1`,
			`DELETE FROM scheduling_academicterm WHERE id = $1`,
		} {
			if _, err := w.pool.Exec(ctx, sql, id); err != nil {
				w.t.Errorf("clean up the term: %v", err)
			}
		}
	})
	return id
}

type rubricLine map[string]any

func alignedWork(class, topic int64, outcomes []int64, rubric ...rubricLine) map[string]any {
	cfg := map[string]any{"school_class_ids": []int64{class}, "rubric": rubric}
	if topic != 0 {
		cfg["curriculum"] = map[string]any{"topic_id": topic, "outcome_ids": outcomes}
	}
	return map[string]any{"title": "Aligned", "instructions": "x", "max_score": "20", "is_published": true, "builder_config": cfg}
}

func TestAnAssignmentKeepsItsTopicTermOutcomesAndRubricAsRecords(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	school := w.school("Aligned School")
	teacher, learner := w.person("teacher", "subject_teacher", school), w.person("student", "student", school)
	class := w.schoolClass(w.class(teacher, school, learner))
	topic, outcomes := w.topic(3)
	now, next := w.term(school, -10, 5), w.term(school, 6, 60)

	body := alignedWork(class, topic, outcomes[:2],
		rubricLine{"id": "r1", "criteria": " Method ", "description": "Shows the steps.", "weight": 60, "levels": 4, "outcome_id": outcomes[1]},
		rubricLine{"id": "r2", "criteria": "Answer", "description": "", "weight": 40, "levels": 3})
	code, a := w.call(teacher, http.MethodPost, assessmentsURL, body)
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, a)
	}
	if got, _ := a["topic"].(float64); int64(got) != topic {
		t.Errorf("topic = %v, want %d", a["topic"], topic)
	}
	if got, _ := a["term"].(float64); int64(got) != now {
		t.Errorf("term = %v, want this term %d", a["term"], now)
	}
	if n := w.scalar(`SELECT count(*) FROM assessment_outcomes WHERE assessment_id = $1 AND competency_id = ANY($2)`, idOf(a), outcomes[:2]); n != 2 {
		t.Errorf("%d outcomes kept, want 2", n)
	}
	rows, err := w.pool.Query(ctx, `SELECT name, description, weight::float8, levels, COALESCE(competency_id, 0) FROM assessment_rubric_lines WHERE assessment_id = $1 ORDER BY position`, idOf(a))
	if err != nil {
		t.Fatal(err)
	}
	type line struct {
		name, description string
		weight            float64
		levels            int
		outcome           int64
	}
	var got []line
	for rows.Next() {
		var l line
		if err := rows.Scan(&l.name, &l.description, &l.weight, &l.levels, &l.outcome); err != nil {
			t.Fatal(err)
		}
		got = append(got, l)
	}
	want := []line{{"Method", "Shows the steps.", 60, 4, outcomes[1]}, {"Answer", "", 40, 3, 0}}
	if len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
		t.Errorf("rubric = %+v, want %+v", got, want)
	}

	// Work belongs to the term it is due in.
	body["due_at"] = time.Now().AddDate(0, 0, 20).UTC().Format(time.RFC3339)
	if _, later := w.call(teacher, http.MethodPost, assessmentsURL, body); int64(later["term"].(float64)) != next {
		t.Errorf("due next term: term = %v, want %d", later["term"], next)
	}
}

func TestAnAssignmentIsRefusedAnOutcomeOrRubricThatDoesNotFit(t *testing.T) {
	w := newWorld(t)
	school := w.school("Refused School")
	teacher, learner := w.person("teacher", "subject_teacher", school), w.person("student", "student", school)
	class := w.schoolClass(w.class(teacher, school, learner))
	topic, outcomes := w.topic(2)
	_, elsewhere := w.topic(1)
	whole := rubricLine{"criteria": "All", "weight": 100, "levels": 4}

	for name, body := range map[string]map[string]any{
		"a topic that is not there":              alignedWork(class, 9_999_999_999, nil, whole),
		"an outcome of another topic":            alignedWork(class, topic, elsewhere, whole),
		"weights that do not make 100":           alignedWork(class, topic, outcomes, rubricLine{"criteria": "Half", "weight": 50, "levels": 4}),
		"a line with no name":                    alignedWork(class, topic, outcomes, rubricLine{"criteria": " ", "weight": 100, "levels": 4}),
		"a line with one level":                  alignedWork(class, topic, outcomes, rubricLine{"criteria": "All", "weight": 100, "levels": 1}),
		"a line for an outcome the work has not": alignedWork(class, topic, outcomes[:1], rubricLine{"criteria": "All", "weight": 100, "levels": 4, "outcome_id": outcomes[1]}),
	} {
		if code, out := w.call(teacher, http.MethodPost, assessmentsURL, body); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v, want 400", name, code, out)
		}
	}
	if n := w.scalar(`SELECT count(*) FROM assessments_assessment WHERE created_by_id = $1`, teacher); n != 0 {
		t.Errorf("%d refused assignments were saved", n)
	}
	code, plain := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, nil, []int64{class}))
	if code != http.StatusCreated || plain["topic"] != nil {
		t.Errorf("work with no topic or rubric: %d topic %v", code, plain["topic"])
	}
}
