package teachergrading

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// markWorld is one piece of work set for a class of three, two of whom handed it in.
type markWorld struct {
	*testkit.World
	teacher, other, work int64
	learners             [3]int64
	subs                 [2]int64
}

func newMarkWorld(t *testing.T) markWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Marks School")
	m := markWorld{World: w, teacher: w.Person("teacher", "teacher", school), other: w.Person("teacher", "teacher", school)}
	class := w.Class(school, m.teacher)
	for i := range m.learners {
		m.learners[i] = w.Person("student", "student", school)
		w.Enrol(class, m.learners[i])
	}
	m.work = m.id(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, 'Fractions') RETURNING id`, m.teacher)
	m.id(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2) RETURNING id`, m.work, class)
	for i := range m.subs {
		m.subs[i] = m.id(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			VALUES ('submitted', now(), '{"text":"x"}', $1, $2) RETURNING id`, m.work, m.learners[i])
	}
	return m
}

func (m markWorld) id(q string, args ...any) int64 {
	m.T.Helper()
	var id int64
	if err := m.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		m.T.Fatal(err)
	}
	return id
}

func (m markWorld) path(sub int64, rest string) string {
	return fmt.Sprintf("/api/v1/teacher/grading/submissions/%d/%s", sub, rest)
}

func (m markWorld) mark(sub int64, body map[string]any) (int, map[string]any) {
	m.T.Helper()
	return m.Call(m.teacher, http.MethodPut, m.path(sub, ""), body)
}

func (m markWorld) notices(user int64) int64 {
	return m.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'grade'`, user)
}

func TestAChangedMarkKeepsTheOneBeforeItAndWhy(t *testing.T) {
	m := newMarkWorld(t)
	if code, out := m.mark(m.subs[0], map[string]any{"score": 12, "feedback": "Show the steps."}); code != http.StatusOK || out["version"] != 1.0 {
		t.Fatalf("first mark = %d %v", code, out)
	}
	if code, out := m.mark(m.subs[0], map[string]any{"score": 14, "feedback": "Show the steps.", "version": 1, "reason": "I missed question 4."}); code != http.StatusOK || out["version"] != 2.0 {
		t.Fatalf("second mark = %d %v", code, out)
	}
	code, out := m.Call(m.teacher, http.MethodGet, m.path(m.subs[0], "marks/"), nil)
	list, _ := out["results"].([]any)
	if code != http.StatusOK || len(list) != 2 {
		t.Fatalf("the marks given = %d %v", code, out)
	}
	now, before := list[0].(map[string]any), list[1].(map[string]any)
	if now["version"] != 2.0 || now["score"] != 14.0 || now["reason"] != "I missed question 4." || now["replaced_at"] != nil || now["marked_by"] == "" {
		t.Errorf("the mark that counts = %v", now)
	}
	if before["version"] != 1.0 || before["score"] != 12.0 || before["replaced_at"] == nil {
		t.Errorf("the mark before it = %v", before)
	}
	if code, _ := m.Call(m.other, http.MethodGet, m.path(m.subs[0], "marks/"), nil); code != http.StatusNotFound {
		t.Errorf("another teacher read the marks: %d", code)
	}
	if code, _ := m.Call(m.learners[0], http.MethodGet, m.path(m.subs[0], "marks/"), nil); code != http.StatusForbidden {
		t.Errorf("the learner read the teacher's record: %d", code)
	}
}

func TestSavingTheSameMarkAgainChangesNothing(t *testing.T) {
	m := newMarkWorld(t)
	body := map[string]any{"score": 15, "feedback": "Good."}
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if code, out := m.mark(m.subs[0], body); code != http.StatusOK {
				t.Errorf("mark = %d %v", code, out)
			}
		})
	}
	wg.Wait()
	if n := m.id(`SELECT version FROM grading_graderecord WHERE submission_id = $1`, m.subs[0]); n != 1 {
		t.Errorf("four presses made version %d", n)
	}
	if n := m.notices(m.learners[0]); n != 1 {
		t.Errorf("four presses told the learner %d times", n)
	}
}

func TestAMarkFromAnOldPageDoesNotReplaceANewerOne(t *testing.T) {
	m := newMarkWorld(t)
	m.mark(m.subs[0], map[string]any{"score": 12, "feedback": "", "version": 0})
	if code, out := m.mark(m.subs[0], map[string]any{"score": 16, "feedback": "", "version": 0}); code != http.StatusConflict {
		t.Fatalf("a mark from a page that never saw the first = %d %v", code, out)
	}
	if n := m.id(`SELECT score::int FROM grading_graderecord WHERE submission_id = $1`, m.subs[0]); n != 12 {
		t.Errorf("score = %d, want 12", n)
	}
}

func TestADraftIsTheTeachersUntilItIsReleased(t *testing.T) {
	m := newMarkWorld(t)
	draft := func(sub int64, body map[string]any) (int, map[string]any) {
		return m.Call(m.teacher, http.MethodPut, m.path(sub, "draft/"), body)
	}
	release := func(user int64) (int, map[string]any) {
		return m.Call(user, http.MethodPost, fmt.Sprintf("/api/v1/teacher/grading/assignments/%d/release/", m.work), nil)
	}
	if code, out := draft(m.subs[0], map[string]any{"feedback": "Half read."}); code != http.StatusOK || out["score"] != nil || out["ready"] != false {
		t.Fatalf("a draft with no score yet = %d %v", code, out)
	}
	if code, _ := draft(m.subs[0], map[string]any{"feedback": "x", "ready": true}); code != http.StatusBadRequest {
		t.Errorf("a finished draft with no score = %d", code)
	}
	if code, _ := draft(m.subs[0], map[string]any{"score": 21, "feedback": "x"}); code != http.StatusBadRequest {
		t.Errorf("a draft above the marks = %d", code)
	}
	draft(m.subs[0], map[string]any{"score": 17, "feedback": "Clear.", "ready": true})
	draft(m.subs[1], map[string]any{"score": 9, "feedback": "Still reading."})
	if n := m.id(`SELECT count(*) FROM grading_graderecord WHERE submission_id = ANY($1)`, m.subs[:]); n != 0 || m.notices(m.learners[0]) != 0 {
		t.Fatalf("a draft reached the learner's mark (%d) or told them", n)
	}

	_, page := m.Call(m.teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
	first := page["submissions"].([]any)[0].(map[string]any)
	if d, _ := first["draft"].(map[string]any); d["score"] != 17.0 || d["ready"] != true || first["score"] != nil || first["version"] != 0.0 {
		t.Errorf("the queue's draft = %v, score %v", first["draft"], first["score"])
	}

	if code, _ := release(m.other); code != http.StatusNotFound {
		t.Errorf("another teacher released the marks: %d", code)
	}
	if code, out := release(m.teacher); code != http.StatusOK || out["released"] != 1.0 {
		t.Fatalf("release = %d %v", code, out)
	}
	if n := m.id(`SELECT score::int FROM grading_graderecord WHERE submission_id = $1`, m.subs[0]); n != 17 || m.notices(m.learners[0]) != 1 {
		t.Errorf("released score = %d, told %d times", n, m.notices(m.learners[0]))
	}
	if n := m.id(`SELECT count(*) FROM mark_drafts WHERE submission_id = ANY($1)`, m.subs[:]); n != 1 {
		t.Errorf("%d drafts left, want only the unfinished one", n)
	}
	if _, out := release(m.teacher); out["released"] != 0.0 || m.notices(m.learners[0]) != 1 {
		t.Errorf("releasing again = %v", out)
	}
	// A finished correction says why the mark changes.
	if code, _ := draft(m.subs[0], map[string]any{"score": 18, "feedback": "Clear.", "ready": true}); code != http.StatusBadRequest {
		t.Errorf("a correction with no reason = %d", code)
	}
	if code, _ := draft(m.subs[0], map[string]any{"score": 18, "feedback": "Clear.", "ready": true, "reason": "Question 2 is right."}); code != http.StatusOK {
		t.Errorf("a correction with its reason = %d", code)
	}
	if code, _ := m.Call(m.teacher, http.MethodDelete, m.path(m.subs[0], "draft/"), nil); code != http.StatusNoContent {
		t.Errorf("set the draft aside = %d", code)
	}
}

func TestTheQueueNamesWhoHasNotHandedIn(t *testing.T) {
	m := newMarkWorld(t)
	_, page := m.Call(m.teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
	active := page["active_assignment"].(map[string]any)
	missing, _ := active["not_handed_in"].([]any)
	if active["expected"] != 3.0 || len(missing) != 1 || missing[0].(map[string]any)["id"] != float64(m.learners[2]) {
		t.Errorf("expected %v, not handed in %v", active["expected"], missing)
	}
}

// outcomes gives the work a rubric whose first criterion assesses a learning outcome, and returns the outcome.
func (m markWorld) outcomes() int64 {
	m.T.Helper()
	topic := m.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		VALUES ('Fractions', 900, (SELECT min(id) FROM curriculum_classlevel), (SELECT min(id) FROM curriculum_subject)) RETURNING id`)
	outcome := m.id(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id)
		VALUES ('Adds fractions.', (SELECT min(id) FROM curriculum_curriculumversion), $1) RETURNING id`, topic)
	m.id(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels, competency_id) VALUES ($1, 1, 'Method', 60, 4, $2) RETURNING id`, m.work, outcome)
	m.id(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels) VALUES ($1, 2, 'Layout', 40, 4) RETURNING id`, m.work)
	m.T.Cleanup(func() {
		_, _ = m.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, topic)
	})
	return outcome
}

func (m markWorld) levels(outcome int64) string {
	m.T.Helper()
	var out string
	if err := m.Pool.QueryRow(context.Background(), `SELECT COALESCE(string_agg(level, ',' ORDER BY id), '') FROM competency_evidence
		WHERE learner_id = $1 AND competency_id = $2 AND source_kind = 'assignment' AND source_id = $3 AND superseded_at IS NULL`,
		m.learners[0], outcome, m.subs[0]).Scan(&out); err != nil {
		m.T.Fatal(err)
	}
	return out
}

func TestOnlyALevelTheTeacherSetsSpeaksForAnOutcome(t *testing.T) {
	m := newMarkWorld(t)
	outcome := m.outcomes()
	scores := map[string]int{"c1": 12, "c2": 8}

	// Full marks alone say nothing about the outcome.
	if code, out := m.mark(m.subs[0], map[string]any{"score": 20, "rubric_scores": scores}); code != http.StatusOK || m.levels(outcome) != "" {
		t.Fatalf("a mark with no level = %d %v, evidence %q", code, out, m.levels(outcome))
	}
	for name, levels := range map[string]map[string]string{
		"a criterion that assesses no outcome": {"c2": "developing"},
		"a criterion the rubric does not have": {"c9": "developing"},
		"a level Maple does not have":          {"c1": "excellent"},
	} {
		if code, _ := m.mark(m.subs[0], map[string]any{"score": 20, "rubric_scores": scores, "levels": levels}); code != http.StatusBadRequest {
			t.Errorf("%s = %d, want 400", name, code)
		}
	}
	if code, out := m.mark(m.subs[0], map[string]any{"score": 20, "rubric_scores": scores, "levels": map[string]string{"c1": "demonstrating"}}); code != http.StatusOK || m.levels(outcome) != "demonstrating" {
		t.Fatalf("a level the teacher set = %d %v, evidence %q", code, out, m.levels(outcome))
	}

	// A correction replaces the evidence, which stands at the time it was first recorded; the earlier one is kept.
	m.mark(m.subs[0], map[string]any{"score": 18, "rubric_scores": map[string]int{"c1": 10, "c2": 8}, "levels": map[string]string{"c1": "developing"}, "reason": "Question 3."})
	if got := m.levels(outcome); got != "developing" {
		t.Errorf("after the correction the evidence is %q", got)
	}
	if n := m.id(`SELECT count(DISTINCT recorded_at) FROM competency_evidence WHERE source_kind = 'assignment' AND source_id = $1`, m.subs[0]); n != 1 {
		t.Errorf("the evidence stands at %d times", n)
	}
	if n := m.id(`SELECT count(*) FROM competency_evidence WHERE source_kind = 'assignment' AND source_id = $1`, m.subs[0]); n != 2 {
		t.Errorf("%d records of evidence, want the correction and the one it replaced", n)
	}
	// A page that says nothing of levels leaves them as the teacher set them; an empty list takes them away.
	m.mark(m.subs[0], map[string]any{"score": 17, "rubric_scores": map[string]int{"c1": 9, "c2": 8}, "reason": "Question 1."})
	if got := m.levels(outcome); got != "developing" {
		t.Errorf("after a mark that says nothing of levels the evidence is %q", got)
	}
	_, page := m.Call(m.teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
	for _, s := range page["submissions"].([]any) {
		if sub := s.(map[string]any); sub["id"] == float64(m.subs[0]) && sub["levels"].(map[string]any)["c1"] != "developing" {
			t.Errorf("the queue's levels = %v", sub["levels"])
		}
	}
	m.mark(m.subs[0], map[string]any{"score": 17, "rubric_scores": map[string]int{"c1": 9, "c2": 8}, "levels": map[string]string{}})
	if got := m.levels(outcome); got != "" {
		t.Errorf("after the level was taken away the evidence is %q", got)
	}
}

// A mark given, corrected or left without a level carries through to the study set for its outcome in the same step.
func TestAMarkSettlesTheStudySetForItsOutcome(t *testing.T) {
	m := newMarkWorld(t)
	outcome := m.outcomes()
	rec := m.id(`INSERT INTO study_recommendations (author_id, idempotency_key, exam, subject, skill, misconception, goal, criterion, purpose, required,
		    resource_kind, resource_ref, resource_title, segment, steps, effort_minutes, fallback, parent_prompt, teacher_note, competency_id, created_at)
		VALUES ($1, 'settle', '', 'Mathematics', 'Fractions', '', 'Add fractions', 'Three right', 'support', true, 'exercise', 'exercise:1', 'Practice', '{}', '[]', 15,
		    '', '', '', $2, (SELECT submitted_at - interval '1 day' FROM assessments_submission WHERE id = $3)) RETURNING id`, m.teacher, outcome, m.subs[0])
	t.Cleanup(func() {
		_, _ = m.Pool.Exec(context.Background(), `DELETE FROM study_recommendations WHERE id = $1`, rec)
	})
	m.id(`INSERT INTO study_recommendation_recipients (recommendation_id, learner_id, state, before_level) VALUES ($1, $2, 'started', 'developing') RETURNING learner_id`, rec, m.learners[0])
	stands := func() string {
		t.Helper()
		var out string
		if err := m.Pool.QueryRow(context.Background(), `SELECT state || ' ' || result FROM study_recommendation_recipients WHERE recommendation_id = $1`, rec).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	for _, c := range []struct {
		name   string
		levels map[string]string
		want   string
	}{
		{"the outcome reached", map[string]string{"c1": "demonstrating"}, "reassessed improved"},
		{"corrected downwards", map[string]string{"c1": "further_practice"}, "reassessed declined"},
		{"its level taken away", map[string]string{}, "started "},
	} {
		if code, out := m.mark(m.subs[0], map[string]any{"score": 18, "rubric_scores": map[string]int{"c1": 10, "c2": 8}, "levels": c.levels, "reason": "Read again."}); code != http.StatusOK {
			t.Fatalf("%s = %d %v", c.name, code, out)
		}
		if got := stands(); got != c.want {
			t.Errorf("%s: the study stands %q, want %q", c.name, got, c.want)
		}
	}
}

func TestADraftsLevelIsNoEvidenceUntilItIsReleased(t *testing.T) {
	m := newMarkWorld(t)
	outcome := m.outcomes()
	body := map[string]any{"score": 20, "rubric_scores": map[string]int{"c1": 12, "c2": 8}, "levels": map[string]string{"c1": "demonstrating"}, "ready": true}
	if code, out := m.Call(m.teacher, http.MethodPut, m.path(m.subs[0], "draft/"), body); code != http.StatusOK || m.levels(outcome) != "" {
		t.Fatalf("a draft = %d %v, evidence %q", code, out, m.levels(outcome))
	}
	m.Call(m.teacher, http.MethodPost, fmt.Sprintf("/api/v1/teacher/grading/assignments/%d/release/", m.work), nil)
	if got := m.levels(outcome); got != "demonstrating" {
		t.Errorf("released evidence = %q", got)
	}
}
