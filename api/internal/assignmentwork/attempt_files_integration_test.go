package assignmentwork

import (
	"fmt"
	"net/http"
	"testing"
)

// Acceptance audit A31: the files of an earlier attempt open for the learner and the teacher who set the work, and for
// nobody else.
func TestTheFilesOfAnEarlierAttemptOpenForItsPeopleOnly(t *testing.T) {
	r := newRoom(t, `{"allow_resubmit":true}`)
	if code, body := r.send(r.learner, "scan", "first.jpg", "", jpegOf(t, picture(60, 90))); code != http.StatusCreated {
		t.Fatalf("scan = %d %s", code, body)
	}
	key := ""
	for k := range files(r.work()) {
		key = k
	}
	for _, answer := range []string{"My first go", "My second go"} {
		if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": answer}); code != http.StatusCreated {
			t.Fatalf("hand in %q = %d %v", answer, code, body)
		}
	}
	submission := r.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`, r.assessment, r.learner)
	mine := func(n int) string { return fmt.Sprintf("%s/attempts/%d/files/%s", r.path, n, key) }
	theirs := func(n int) string {
		return fmt.Sprintf("%s%d/attempts/%d/files/%s", pathSubmissions, submission, n, key)
	}
	colleague := r.Person("teacher", "", 0)
	for _, c := range []struct {
		who  string
		user int64
		path string
		want int
	}{
		{"the learner", r.learner, mine(1), http.StatusOK},
		{"their teacher", r.teacher, theirs(1), http.StatusOK},
		{"another learner", r.outsider, mine(1), http.StatusNotFound},
		{"another learner by the hand-in", r.outsider, theirs(1), http.StatusNotFound},
		{"another teacher", colleague, theirs(1), http.StatusNotFound},
		{"an attempt that wasn't made", r.learner, mine(9), http.StatusNotFound},
		{"attempt nought", r.teacher, theirs(0), http.StatusNotFound},
	} {
		if rec := r.open(c.user, c.path); rec.Code != c.want {
			t.Errorf("%s: %d %s, want %d", c.who, rec.Code, rec.Body.String()[:min(120, rec.Body.Len())], c.want)
		}
	}
}
