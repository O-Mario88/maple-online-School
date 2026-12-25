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
