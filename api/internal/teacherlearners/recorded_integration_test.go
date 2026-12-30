package teacherlearners

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// classWorld is a school's Mathematics class with two topics, its teacher and two learners.
type classWorld struct {
	*testkit.World
	t                    *testing.T
	school, teacher      int64
	class, subject       int64
	sets, algebra        int64
	outcome              int64
	amy, ben             int64
	version, institution int64
}

func newClassWorld(t *testing.T) *classWorld {
	t.Helper()
	w := &classWorld{World: testkit.New(t), t: t}
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	w.school = w.School("Heatmap School")
	w.teacher = w.Person("teacher", "subject_teacher", w.school)
	w.amy, w.ben = w.Person("student", "student", w.school), w.Person("student", "student", w.school)
	level := w.ClassLevel()
	w.subject = w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Heatmap %d", w.amy))
	w.institution = w.id(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, w.school, w.subject)
	topic := func(name string, order int) int64 {
		return w.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4) RETURNING id`, name, order, level, w.subject)
	}
	w.sets, w.algebra = topic("Sets", 1), topic("Algebra", 2)
	track := w.id(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1`, level)
	w.version = w.id(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('heatmap-test', false, current_date, $1) RETURNING id`, track)
	w.outcome = w.id(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('Forms an equation from words', $1, $2) RETURNING id`, w.version, w.algebra)
	w.class = w.Class(w.school, w.teacher)
	w.run(`UPDATE classes_class SET title = 'Mathematics', class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, w.institution, w.class)
	w.Enrol(w.class, w.amy)
	w.Enrol(w.class, w.ben)
	t.Cleanup(func() {
		for _, q := range []struct {
			sql string
			arg any
		}{
			{`DELETE FROM competency_evidence WHERE competency_id = $1`, w.outcome},
			{`DELETE FROM curriculum_topiccompetency WHERE id = $1`, w.outcome},
			{`DELETE FROM assessments_assessment WHERE topic_id = $1`, w.algebra},
			{`DELETE FROM curriculum_topic WHERE subject_id = $1`, w.subject},
			{`DELETE FROM curriculum_curriculumversion WHERE id = $1`, w.version},
			{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, w.institution},
			{`DELETE FROM institutions_institutionsubject WHERE id = $1`, w.institution},
			{`DELETE FROM curriculum_subject WHERE id = $1`, w.subject},
		} {
			_, _ = w.Pool.Exec(context.Background(), q.sql, q.arg)
		}
	})
	return w
}

func (w *classWorld) id(q string, args ...any) int64 {
	w.t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
	return id
}

func (w *classWorld) run(q string, args ...any) {
	w.t.Helper()
	if _, err := w.Pool.Exec(context.Background(), q, args...); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
}

func (w *classWorld) page(user int64) LearnersResponse {
	w.t.Helper()
	code, raw := w.Call(user, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusOK {
		w.t.Fatalf("GET learners = %d %v", code, raw)
	}
	b, err := json.Marshal(raw)
	if err != nil {
		w.t.Fatal(err)
	}
	var out LearnersResponse
	if err := json.Unmarshal(b, &out); err != nil {
		w.t.Fatal(err)
	}
	return out
}

// stand keeps what the learner's Skill Tree holds on a topic.
func (w *classWorld) stand(learner, topic int64, score, soFar any, status string) {
	w.run(`INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, score_so_far, status) VALUES ($1, $2, $3, $4, $5, $6)`,
		learner, fmt.Sprintf("skill-subject-%d-t%d", w.subject, topic), fmt.Sprintf("subject-%d", w.subject), score, soFar, status)
}

func (p LearnersResponse) learner(t *testing.T, id int64) StudentRow {
	t.Helper()
	for _, s := range p.Students {
		if s.ID == id {
			return s
		}
	}
	t.Fatalf("learner %d is not on the heatmap: %+v", id, p.Students)
	return StudentRow{}
}

func is(got *int, want int) bool { return got != nil && *got == want }

// A teacher's class is on the heatmap without anyone making it, with its topics, its learners and the percentages their
// own Skill Trees draw (audit A11).
func TestTheHeatmapShowsTheClassAsItsLearnersSkillTreesDo(t *testing.T) {
	w := newClassWorld(t)
	w.stand(w.amy, w.sets, 82.4, 90, "mastered")
	w.stand(w.amy, w.algebra, 47.6, nil, "developing")
	w.stand(w.ben, w.sets, nil, 20, "mastery_evidence_incomplete")
	w.stand(w.ben, w.algebra, nil, nil, "not_yet_assessed")

	p := w.page(w.teacher)
	if len(p.Cohorts) != 1 || p.Cohorts[0].Title != "Mathematics" || p.Cohorts[0].StudentCount != 2 || !p.Cohorts[0].Recorded {
		t.Fatalf("cohorts = %+v, want the Mathematics class with its 2 learners", p.Cohorts)
	}
	if len(p.Competencies) != 2 || p.Competencies[0].Label != "Sets" || p.Competencies[1].Label != "Algebra" {
		t.Fatalf("columns = %+v, want the class's topics in order", p.Competencies)
	}
	amy := p.learner(t, w.amy)
	if !is(amy.Scores[0], 82) || !is(amy.Scores[1], 48) || amy.Status != "at_risk" || amy.WeakestCompetency != "Algebra" {
		t.Fatalf("Amy = %+v, want 82 and 48, at risk, weakest in Algebra", amy)
	}
	ben := p.learner(t, w.ben)
	if !is(ben.Scores[0], 20) || !ben.SoFar[0] || ben.Scores[1] != nil || ben.Overall != nil || ben.Status != "no_data" {
		t.Fatalf("Ben = %+v: too little marked is neither a nought nor a risk", ben)
	}
	if amy.SoFar[0] || !is(p.Competencies[0].Avg, 82) || !is(p.OverallAvg, 65) {
		t.Fatalf("averages %+v and %v, want Amy's alone", p.Competencies[0].Avg, p.OverallAvg)
	}
	if again := w.page(w.teacher); len(again.Cohorts) != 1 || again.Cohorts[0].ID != p.Cohorts[0].ID {
		t.Fatalf("opened again: %+v, want the same one class", again.Cohorts)
	}
}

// A gap names the outcome and the work it was seen in; once a later piece shows the outcome, it goes.
func TestTheHeatmapNamesALearnersGapAndItsWork(t *testing.T) {
	w := newClassWorld(t)
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
		VALUES ('assignment', 'teacher', 20, now(), '', true, 'Market sums', '{}', $1, $2) RETURNING id`, w.algebra, w.teacher)
	handIn := w.id(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now()) RETURNING id`, work, w.amy)
	judge := func(level string) {
		w.run(`INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by) VALUES ($1, $2, $3, 'assignment', $4, $5)`,
			w.amy, w.outcome, level, handIn, w.teacher)
	}
	judge("developing")
	w.run(`INSERT INTO learner_learning_gaps (learner_id, gap_code, skill_code, subject_key, category, severity, summary)
		VALUES ($1, 'gap-a', $2, $3, 'problem_solving', 'medium', 'Assignment performance in Algebra is below the standard.')`,
		w.amy, fmt.Sprintf("skill-subject-%d-t%d", w.subject, w.algebra), fmt.Sprintf("subject-%d", w.subject))

	p := w.page(w.teacher)
	amy := p.learner(t, w.amy)
	if amy.Status != "needs_support" || amy.WeakestCompetency != "Algebra" || len(amy.Gaps) != 1 {
		t.Fatalf("Amy = %+v, want one gap in Algebra", amy)
	}
	g := amy.Gaps[0]
	if g.TopicID != w.algebra || g.Summary == "" || len(g.Outcomes) != 1 || g.Outcomes[0].Outcome != "Forms an equation from words" ||
		g.Outcomes[0].Level != "developing" || g.Outcomes[0].Work != "Market sums" {
		t.Fatalf("gap = %+v, want the outcome, its level and the work", g)
	}
	if ben := p.learner(t, w.ben); len(ben.Gaps) != 0 {
		t.Fatalf("Ben has Amy's gap: %+v", ben.Gaps)
	}

	judge("demonstrating")
	w.run(`UPDATE learner_learning_gaps SET resolved_at = now() WHERE learner_id = $1`, w.amy)
	if amy := w.page(w.teacher).learner(t, w.amy); len(amy.Gaps) != 0 || amy.Status != "no_data" {
		t.Fatalf("after the outcome was shown: %+v, want no gap", amy)
	}
}

// Figures from marked work can't be typed over, and a class given to someone else leaves the teacher's heatmap.
func TestAClassHeatmapFollowsTheMarksAndTheClass(t *testing.T) {
	w := newClassWorld(t)
	w.stand(w.amy, w.sets, 60, nil, "developing")
	p := w.page(w.teacher)
	cohort := p.Cohorts[0].ID
	code, body := w.Call(w.teacher, http.MethodPut, "/api/v1/teacher/learners/scores/", map[string]any{
		"cohort_id": cohort, "student_id": w.amy, "competency_id": w.sets, "score": 99})
	if code != http.StatusConflict {
		t.Fatalf("typing over marked work = %d %v, want 409", code, body)
	}
	log := map[string]any{"cohort_id": cohort, "student_ids": []int64{w.amy}, "kind": "check_in", "summary": "Talked"}
	if code, body := w.Call(w.teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", log); code != http.StatusCreated {
		t.Fatalf("support for a learner of the class = %d %v", code, body)
	}

	w.run(`UPDATE classes_classenrollment SET status = 'suspended' WHERE enrolled_class_id = $1 AND student_id = $2`, w.class, w.ben)
	if p := w.page(w.teacher); len(p.Students) != 1 || p.Cohorts[0].StudentCount != 1 {
		t.Fatalf("a learner who left is still there: %+v", p.Students)
	}

	next := w.Person("teacher", "subject_teacher", w.school)
	w.run(`UPDATE classes_class SET teacher_id = $1 WHERE id = $2`, next, w.class)
	if p := w.page(w.teacher); len(p.Cohorts) != 0 || len(p.Students) != 0 {
		t.Fatalf("the class's old teacher still reads it: %+v", p)
	}
	if code, _ := w.Call(w.teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", log); code != http.StatusNotFound {
		t.Fatalf("the old teacher's support = %d, want 404", code)
	}
	if p := w.page(next); len(p.Cohorts) != 1 || len(p.Students) != 1 {
		t.Fatalf("the new teacher's heatmap: %+v", p)
	}
}

// The New Cohort box offers the teacher's classes, starts on the school's own term, and names the class's heatmap
// instead of making a second one.
func TestANewCohortTakesOneOfTheTeachersClasses(t *testing.T) {
	w := newClassWorld(t)
	w.Term(w.school)
	w.run(`UPDATE scheduling_academicterm SET name = 'Term 1 2027', is_active = true WHERE institution_id = $1`, w.school)
	p := w.page(w.teacher)
	if len(p.Classes) != 1 || p.Classes[0].ID != w.class || p.Classes[0].Title != "Mathematics" || p.Term != "Term 1 2027" || p.Cohorts[0].Term != "Term 1 2027" {
		t.Fatalf("classes = %+v, term %q, cohort %+v", p.Classes, p.Term, p.Cohorts)
	}
	code, made := w.Call(w.teacher, http.MethodPost, "/api/v1/teacher/learners/cohorts/", map[string]any{"title": "S1 Maths revision", "color_key": "green", "class_id": w.class})
	if code != http.StatusCreated {
		t.Fatalf("new cohort = %d %v", code, made)
	}
	after := w.page(w.teacher)
	if len(after.Cohorts) != 1 || after.Cohorts[0].Title != "S1 Maths revision" || after.Cohorts[0].ColorKey != "green" || after.Cohorts[0].Term != "Term 1 2027" ||
		!after.Cohorts[0].Recorded || len(after.Students) != 2 || len(after.Competencies) != 2 {
		t.Fatalf("after naming it: %+v", after.Cohorts)
	}
}
