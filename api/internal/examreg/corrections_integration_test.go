package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

// The learner's My applications page (mockup 11): each application with its documents and the dates that matter, what
// the school asked to correct and by when, and a notice that opens the page. Sending it again clears the date.
func TestALearnerSeesWhatTheSchoolAskedToCorrectAndByWhen(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	app := id(s.draft(t, s.learner)["id"])
	appURL := fmt.Sprintf("%s%d/", appsURL, app)
	s.choose(t, s.learner, app)
	if code, body := s.upload(t, s.learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, body)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, res)
	}

	due := time.Now().AddDate(0, 0, 10).UTC().Truncate(time.Second)
	for name, bad := range map[string]time.Time{"past": time.Now().Add(-time.Hour), "after registration closes": time.Now().AddDate(0, 0, 90)} {
		if code, res := s.act(s.registrar, s.centre, app, "return", map[string]any{"note": "Correct it", "correction_due": bad}); code != http.StatusBadRequest {
			t.Errorf("a correction date %s is refused: %d %v", name, code, res)
		}
	}
	if code, res := s.act(s.registrar, s.centre, app, "review", map[string]any{"correction_due": due}); code != http.StatusBadRequest {
		t.Errorf("only a correction has a date: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, app, "return", map[string]any{"note": "The slip is blurred.", "correction_due": due}); code != http.StatusOK {
		t.Fatalf("return: %d %v", code, res)
	}

	code, res := s.w.Call(s.learner, http.MethodGet, appsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("my applications: %d %v", code, res)
	}
	mine := res["results"].([]any)[0].(map[string]any)
	if docs, _ := mine["documents"].([]any); len(docs) != 1 {
		t.Errorf("the list has each application's documents: %v", mine["documents"])
	}
	if missing, ok := mine["missing_documents"].([]any); !ok || len(missing) != 0 {
		t.Errorf("nothing is missing, as an empty list: %v", mine["missing_documents"])
	}
	if got, err := time.Parse(time.RFC3339, fmt.Sprint(mine["correction_due_at"])); err != nil || !got.Equal(due) {
		t.Errorf("when the school needs the correction: %v (want %v)", mine["correction_due_at"], due)
	}
	req := mine["requirement"].(map[string]any)
	if req["registration_closes_on"] != time.Now().AddDate(0, 0, 60).Format(time.DateOnly) || req["exams_start_on"] != fmt.Sprintf("%d-05-10", s.year) {
		t.Errorf("the last day of registration, late window included, and the first paper: %v", req)
	}

	var link string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 1`, s.learner).Scan(&link); err != nil {
		t.Fatalf("the notice: %v", err)
	}
	if link != fmt.Sprintf("/learn/applications?application=%d", app) {
		t.Errorf("the notice opens the application: %q", link)
	}

	code, res = s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared)
	if code != http.StatusOK || res["correction_due_at"] != nil || res["status"] != "submitted" {
		t.Errorf("sent again, there is nothing left to correct: %d %v", code, res)
	}
	code, sent := s.w.Call(s.registrar, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/", s.centre), nil)
	if code != http.StatusOK || len(sent["results"].([]any)[0].(map[string]any)["documents"].([]any)) != 1 {
		t.Errorf("the school's list has the documents too: %d %v", code, sent)
	}
}
