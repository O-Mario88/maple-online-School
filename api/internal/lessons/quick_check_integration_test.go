package lessons

import (
	"context"
	"net/http"
	"testing"
)

func (c classroom) one(t *testing.T, q string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := c.w.Pool.QueryRow(t.Context(), q, args...).Scan(&id); err != nil {
		t.Fatalf("fixture: %v", err)
	}
	return id
}

// onTopic gives the lesson a topic of its own with two outcomes.
func (c classroom) onTopic(t *testing.T, lesson int64) (first, second int64) {
	t.Helper()
	topic := c.one(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Quick check topic', 900, (SELECT min(id) FROM curriculum_classlevel), (SELECT min(id) FROM curriculum_subject) RETURNING id`)
	outcome := func(text string, position int) int64 {
		return c.one(t, `INSERT INTO curriculum_topiccompetency (description, topic_id, curriculum_version_id, position)
			SELECT $1, $2, min(id), $3 FROM curriculum_curriculumversion RETURNING id`, text, topic, position)
	}
	first, second = outcome("Say what a leaf needs", 1), outcome("Explain why a leaf is green", 2)
	c.exec(t, `UPDATE lessons_lesson SET topic_id = $2 WHERE id = $1`, lesson, topic)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM competency_evidence WHERE competency_id IN (SELECT id FROM curriculum_topiccompetency WHERE topic_id = $1)`,
			`DELETE FROM exercises WHERE topic_id = $1`,
			`UPDATE lessons_lesson SET topic_id = NULL WHERE topic_id = $1`,
			`DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`,
			`DELETE FROM curriculum_topic WHERE id = $1`,
		} {
			if _, err := c.w.Pool.Exec(context.Background(), q, topic); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
	})
	return first, second
}

func checkURL(lesson int64) string { return lessonsURL + itoa(lesson) + "/quick-check/" }

func quickCheck(outcome any) map[string]any {
	return map[string]any{"question": " What does a leaf need? ", "options": []string{"Light", "Sand"}, "answer": 0,
		"right_note": "Yes, to make food.", "wrong_note": "Look at the first minute again.", "outcome_id": outcome}
}

// answers keeps a learner's answer: right by now, and right or wrong at first.
func (c classroom) answers(t *testing.T, lesson, learner int64, first bool) {
	t.Helper()
	c.exec(t, `INSERT INTO lesson_quick_check_answers (user_id, lesson_id, choice, correct, first_correct) VALUES ($1, $2, 0, true, $3)`, learner, lesson, first)
}

func TestATeacherWritesALessonsQuickCheck(t *testing.T) {
	c := newClassroom(t)
	lesson := c.lesson(t, "published")
	first, _ := c.onTopic(t, lesson)

	code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), quickCheck(first))
	if code != http.StatusOK {
		t.Fatalf("write it: %d %v", code, body)
	}
	check := body["check"].(map[string]any)
	if check["question"] != "What does a leaf need?" || check["outcome_id"] != float64(first) || len(body["outcomes"].([]any)) != 2 {
		t.Errorf("as written: %v", body)
	}
	if people := body["learners"].([]any); len(people) != 2 || people[0].(map[string]any)["first"] != "not_answered" {
		t.Errorf("everyone in the class is listed, answered or not: %v", people)
	}
	for who, user := range map[string]int64{"a learner": c.student, "a colleague": c.colleague, "another school": c.outsider, "a parent": c.parent} {
		for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodDelete} {
			if code, _ := c.w.Call(user, method, checkURL(lesson), quickCheck(nil)); code != http.StatusForbidden && code != http.StatusNotFound {
				t.Errorf("%s %s = %d", who, method, code)
			}
		}
	}

	// A learner got it wrong, read the note and answered again: the teacher sees the first answer.
	c.answers(t, lesson, c.student, false)
	_, body = c.w.Call(c.teacher, http.MethodGet, checkURL(lesson), nil)
	seen := map[string]int{}
	for _, p := range body["learners"].([]any) {
		seen[p.(map[string]any)["first"].(string)]++
	}
	if seen["wrong"] != 1 || seen["not_answered"] != 1 {
		t.Errorf("first answers: %v", seen)
	}
	changed := quickCheck(first)
	changed["answer"] = 1
	if code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), changed); code != http.StatusConflict || body["code"] != "answered" {
		t.Errorf("changing the right answer once answered = %d %v", code, body)
	}
	if code, _ := c.w.Call(c.teacher, http.MethodDelete, checkURL(lesson), nil); code != http.StatusConflict {
		t.Errorf("taking it off once answered = %d", code)
	}
	reworded := quickCheck(first)
	reworded["wrong_note"] = "Watch the part about light."
	if code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), reworded); code != http.StatusOK || body["check"].(map[string]any)["wrong_note"] != "Watch the part about light." {
		t.Errorf("a clearer note = %d %v", code, body)
	}
}

func TestAQuickCheckIsRefusedUnlessItCanBeAnswered(t *testing.T) {
	c := newClassroom(t)
	lesson := c.lesson(t, "published")
	c.onTopic(t, lesson)
	elsewhere, _ := c.onTopic(t, c.lesson(t, "published"))
	for name, change := range map[string]map[string]any{
		"no question":              {"question": "  "},
		"one answer":               {"options": []string{"Light"}},
		"the same answer twice":    {"options": []string{"Light", " Light"}},
		"an empty answer":          {"options": []string{"Light", ""}},
		"a right answer not there": {"answer": 2},
		"no right answer chosen":   {"answer": nil},
		"another topic's outcome":  {"outcome_id": elsewhere},
	} {
		in := quickCheck(nil)
		for k, v := range change {
			in[k] = v
		}
		if code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), in); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, body)
		}
	}
	if code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), quickCheck(nil)); code != http.StatusOK {
		t.Fatalf("a check tied to no outcome = %d %v", code, body)
	}
	if code, body := c.w.Call(c.teacher, http.MethodDelete, checkURL(lesson), nil); code != http.StatusOK || body["check"] != nil {
		t.Errorf("taking it off = %d %v", code, body)
	}
}

// The baseline names every learner on every outcome, those with no result included, and a first try is no level.
func TestABaselineListsLearnersWithNoResult(t *testing.T) {
	c := newClassroom(t)
	lesson := c.lesson(t, "published")
	first, second := c.onTopic(t, lesson)
	if code, body := c.w.Call(c.teacher, http.MethodPut, checkURL(lesson), quickCheck(first)); code != http.StatusOK {
		t.Fatalf("write the check: %d %v", code, body)
	}
	c.answers(t, lesson, c.student, false)

	exercise := c.one(t, `INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, outcome_id, difficulty, origin, status, published_at, created_by)
		SELECT 'Leaves', (SELECT min(id) FROM curriculum_curriculumversion), class_level_id, subject_id, id, $1, 'standard', 'maple', 'published', now(), $2 FROM curriculum_topic
		WHERE id = (SELECT topic_id FROM curriculum_topiccompetency WHERE id = $1) RETURNING id`, second, c.teacher)
	for i, marks := range []int{1, 3} { // the first try, then a better one
		attempt := c.one(t, `INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked, submitted_at)
			VALUES ($1, $2, '{}', '[]', $3, 3, true, now() + make_interval(mins => $4)) RETURNING id`, exercise, c.student, marks, i)
		c.exec(t, `INSERT INTO exercise_attempt_outcomes (attempt_id, outcome_id, marks, max_marks) VALUES ($1, $2, $3, 3)`, attempt, second, marks)
	}
	c.exec(t, `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by, recorded_at)
		VALUES ($1, $2, 'demonstrating', 'assignment', 1, $3, now())`, c.classmate, second, c.teacher)

	code, body := c.w.Call(c.teacher, http.MethodGet, lessonsURL+itoa(lesson)+"/baseline/", nil)
	if code != http.StatusOK || body["learners"] != 2.0 {
		t.Fatalf("baseline = %d %v", code, body)
	}
	outcomes := body["outcomes"].([]any)
	count := func(i int, key string) any { return outcomes[i].(map[string]any)[key] }
	if count(0, "assessed") != 0.0 || count(0, "no_result") != 1.0 || count(1, "assessed") != 1.0 || count(1, "demonstrated") != 1.0 || count(1, "no_result") != 0.0 {
		t.Errorf("the counts: %v", outcomes)
	}
	person := func(i int, id int64) map[string]any {
		for _, p := range count(i, "learners").([]any) {
			if row := p.(map[string]any); row["learner"] == float64(id) {
				return row
			}
		}
		t.Fatalf("learner %d is missing from outcome %d", id, i)
		return nil
	}
	if p := person(0, c.classmate); p["level"] != nil || p["first_max"] != 0.0 {
		t.Errorf("a learner with no result is listed as having none: %v", p)
	}
	if p := person(0, c.student); p["level"] != nil || p["first_marks"] != 0.0 || p["first_max"] != 1.0 {
		t.Errorf("the quick check's first answer: %v", p)
	}
	if p := person(1, c.student); p["level"] != nil || p["first_marks"] != 1.0 || p["first_max"] != 3.0 {
		t.Errorf("the first try at the exercise: %v", p)
	}
	for who, user := range map[string]int64{"a learner": c.student, "a colleague": c.colleague, "a parent": c.parent} {
		if code, _ := c.w.Call(user, http.MethodGet, lessonsURL+itoa(lesson)+"/baseline/", nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s reading the class's baseline = %d", who, code)
		}
	}
}
