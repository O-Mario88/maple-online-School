package teachergrading

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

func newReturnWorld(t *testing.T) markWorld {
	m := newMarkWorld(t)
	r := chi.NewRouter()
	NewHandler(m.Pool, m.Auth.RequireUser).Mount(r)
	assignmentwork.NewHandler(m.Pool, m.Auth.RequireUser).Mount(r)
	m.Router = r
	return m
}

func (m markWorld) workPath(rest string) string {
	return fmt.Sprintf("/api/v1/learner/assignments/%d/%s", m.work, rest)
}

func (m markWorld) giveBack(sub int64, note string, by time.Time) (int, map[string]any) {
	m.T.Helper()
	return m.Call(m.teacher, http.MethodPost, m.path(sub, "return/"), map[string]any{"note": note, "hand_in_by": by.UTC().Format(time.RFC3339)})
}

func (m markWorld) paper(sub int64) map[string]any {
	m.T.Helper()
	_, page := m.Call(m.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/grading/?assignment=%d", m.work), nil)
	list, _ := page["submissions"].([]any)
	for _, one := range list {
		if p := one.(map[string]any); p["id"] == float64(sub) {
			return p
		}
	}
	m.T.Fatalf("hand-in %d is not on the page: %v", sub, page)
	return nil
}

// Audit A27 (J06a): work could not be returned for correction with a note.
func TestReturnedWorkIsDoneAgainAndTheFirstAnswerIsKept(t *testing.T) {
	m := newReturnWorld(t)
	learner, sub, by := m.learners[0], m.subs[0], time.Now().Add(48*time.Hour)

	if code, _ := m.giveBack(sub, "  ", by); code != http.StatusBadRequest {
		t.Errorf("returned with nothing to change: %d", code)
	}
	if code, _ := m.giveBack(sub, "Show the cost price.", time.Now().Add(-time.Hour)); code != http.StatusBadRequest {
		t.Errorf("returned for a time that has passed: %d", code)
	}
	if code, _ := m.Call(m.other, http.MethodPost, m.path(sub, "return/"), map[string]any{"note": "x", "hand_in_by": by.Format(time.RFC3339)}); code != http.StatusNotFound {
		t.Errorf("another teacher returned the work: %d", code)
	}
	// The marking page reads through the list, so work that never went back has an empty one, never null.
	if list, ok := m.paper(sub)["returns"].([]any); !ok || len(list) != 0 {
		t.Errorf("returns before the first = %v, want an empty list", m.paper(sub)["returns"])
	}
	if code, out := m.giveBack(sub, "Show the cost price.", by); code != http.StatusNoContent {
		t.Fatalf("return: %d %v", code, out)
	}
	if code, out := m.giveBack(sub, "Again.", by); code != http.StatusConflict || out["code"] != "returned" {
		t.Errorf("returned twice: %d %v", code, out)
	}
	if n := m.id(`SELECT count(*) FROM grading_graderecord WHERE submission_id = $1`, sub); n != 0 {
		t.Error("returning gave a mark")
	}
	if n := m.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND body LIKE '%Show the cost price.%'`, learner); n != 1 {
		t.Errorf("the learner was told %d times", n)
	}
	if p := m.paper(sub); p["status"] != "returned" {
		t.Errorf("the teacher's page says %v", p["status"])
	}
	if code, out := m.mark(sub, map[string]any{"score": 5, "feedback": "x"}); code != http.StatusConflict {
		t.Errorf("work with the learner was marked: %d %v", code, out)
	}

	code, work := m.Call(learner, http.MethodGet, m.workPath("work/"), nil)
	back, _ := work["returned"].(map[string]any)
	if code != http.StatusOK || work["editable"] != true || work["closed"] != false || back["note"] != "Show the cost price." {
		t.Fatalf("the learner's page: %d %v", code, work)
	}
	if code, out := m.Call(learner, http.MethodPost, m.workPath("submit/"), map[string]any{"solution": "Cost 400, sold 500, so 25%."}); code != http.StatusCreated {
		t.Fatalf("hand in again: %d %v", code, out)
	}
	p := m.paper(sub)
	returns, _ := p["returns"].([]any)
	if p["status"] != "needs_review" || len(returns) != 1 || !strings.Contains(fmt.Sprint(p["answer_text"]), "25%") {
		t.Fatalf("the new answer: %v", p)
	}
	if first := returns[0].(map[string]any); first["answer_text"] != "x" || first["came_back_at"] == nil {
		t.Errorf("the first answer: %v", first)
	}
}

// The same work sent back untouched must not look handed in while the teacher still waits for changes.
func TestReturnedWorkSentBackUnchangedIsRefused(t *testing.T) {
	m := newReturnWorld(t)
	learner := m.learners[2]
	body := map[string]any{"solution": "Cost 400, sold 500."}
	if code, out := m.Call(learner, http.MethodPost, m.workPath("submit/"), body); code != http.StatusCreated {
		t.Fatalf("hand in: %d %v", code, out)
	}
	sub := m.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`, m.work, learner)
	if code, out := m.giveBack(sub, "Give the percentage.", time.Now().Add(time.Hour)); code != http.StatusNoContent {
		t.Fatalf("return: %d %v", code, out)
	}
	if code, out := m.Call(learner, http.MethodPost, m.workPath("submit/"), body); code != http.StatusConflict || out["code"] != "unchanged" {
		t.Errorf("the same work again: %d %v", code, out)
	}
}

func TestMarkedWorkIsNotReturned(t *testing.T) {
	m := newReturnWorld(t)
	m.mark(m.subs[0], map[string]any{"score": 12, "feedback": "Good."})
	if code, out := m.giveBack(m.subs[0], "Redo it.", time.Now().Add(time.Hour)); code != http.StatusConflict || out["code"] != "marked" {
		t.Errorf("marked work returned: %d %v", code, out)
	}
}

func TestReturnedWorkIsTheLearnersToDoAndNobodyWaitsToMarkIt(t *testing.T) {
	m := newReturnWorld(t)
	learner, sub, by := m.learners[0], m.subs[0], time.Now().Add(48*time.Hour).Truncate(time.Second)
	parent := m.Person("parent", "", 0)
	m.LinkParent(parent, learner, "approved")
	m.Pool.Exec(t.Context(), `UPDATE assessments_assessment SET due_at = now() - interval '2 days', builder_config = '{"allow_late": false}' WHERE id = $1`, m.work)
	if code, out := m.giveBack(sub, "Show the cost price.", by); code != http.StatusNoContent {
		t.Fatalf("return: %d %v", code, out)
	}
	list, err := learnerwork.ForLearner(t.Context(), m.Pool, learner)
	if err != nil || len(list) != 1 || list[0].State != "draft" || list[0].DueAt == nil || !list[0].DueAt.Equal(by) {
		t.Errorf("the learner's list: %+v %v", list, err)
	}
	// The time it was first due has passed, and the time given for the changes is what counts.
	if _, work := m.Call(learner, http.MethodGet, m.workPath("work/"), nil); work["closed"] != false || work["editable"] != true {
		t.Errorf("returned work is closed: %v %v", work["closed"], work["editable"])
	}
	_, page := m.Call(m.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/grading/?assignment=%d", m.work), nil)
	if counts := page["counts"].(map[string]any); counts["to_grade"] != 1.0 || counts["waiting"] != 1.0 || counts["total"] != 2.0 {
		t.Errorf("waiting to be marked: %v", counts)
	}
	// Parents hear that it came back, not what the teacher wrote to the learner.
	if n := m.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND title LIKE '%returned for changes%' AND body NOT LIKE '%cost price%'`, parent); n != 1 {
		t.Errorf("the parent was told %d times", n)
	}
}

func TestTheFilesOfAReturnedAnswerOpenForItsTeacherAlone(t *testing.T) {
	m := newReturnWorld(t)
	learner := m.learners[2]
	if code, out := m.Call(learner, http.MethodPost, m.workPath("submit/"), map[string]any{"solution": "Cost 400, sold 500."}); code != http.StatusCreated {
		t.Fatalf("hand in: %d %v", code, out)
	}
	sub := m.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`, m.work, learner)
	m.giveBack(sub, "Give the percentage.", time.Now().Add(time.Hour))
	first := m.paper(sub)["returns"].([]any)[0].(map[string]any)
	files, _ := first["files"].([]any)
	if len(files) == 0 {
		t.Fatalf("the first answer has no files: %v", first)
	}
	path := files[0].(map[string]any)["path"].(string)
	for name, c := range map[string]struct {
		who  int64
		want int
	}{"its teacher": {m.teacher, http.StatusOK}, "another teacher": {m.other, http.StatusNotFound}, "another learner": {m.learners[0], http.StatusNotFound}} {
		if code, _ := m.Raw(c.who, httptest.NewRequest(http.MethodGet, path, nil)); code != c.want {
			t.Errorf("%s opened the first answer: %d", name, code)
		}
	}
}

func TestWithdrawnWorkCannotBeHandedIn(t *testing.T) {
	m := newReturnWorld(t)
	m.giveBack(m.subs[0], "Show the cost price.", time.Now().Add(time.Hour))
	m.Pool.Exec(t.Context(), `UPDATE assessments_assessment SET is_published = false, withdrawn_at = now() WHERE id = $1`, m.work)
	if code, out := m.Call(m.learners[0], http.MethodPost, m.workPath("submit/"), map[string]any{"solution": "Again."}); code != http.StatusConflict || out["code"] != "withdrawn" {
		t.Errorf("handed in withdrawn work: %d %v", code, out)
	}
	if list, err := learnerwork.ForLearner(t.Context(), m.Pool, m.learners[1]); err != nil || len(list) != 1 {
		t.Errorf("the learner who handed it in lost it: %v %v", list, err)
	}
}
