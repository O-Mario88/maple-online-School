package account

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestLearnerWorkspaceModulesAndActions(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	learnerID := w.Person("student", "", 0)

	// 1. PUT + GET workspace module
	code, body := w.Call(learnerID, http.MethodPut, pathLearnerWorkspace+"passport/", map[string]any{
		"section": map[string]any{"learner": "Daniel Okello", "id": "MPL-PASS-01"},
	})
	if code != http.StatusOK {
		t.Fatalf("PUT passport workspace = %d: %v", code, body)
	}
	code, body = w.Call(learnerID, http.MethodGet, pathLearnerWorkspace+"passport/", nil)
	if code != http.StatusOK || body["module"] != "passport" {
		t.Fatalf("GET passport workspace = %d: %v", code, body)
	}

	// 2. Action endpoints
	actions := []struct {
		path string
		body map[string]any
	}{
		{pathLearnerWorkspace + "assignment_work/submit/", map[string]any{"assignment_ref": "a1", "response_text": "x = 4"}},
		{pathLearnerWorkspace + "projects/propose/", map[string]any{"title": "Clean Water Filter", "subject": "Chemistry"}},
		{pathLearnerWorkspace + "shorts/save/", map[string]any{"short_ref": "sh1", "title": "Quadratic Formula", "subject": "Mathematics"}},
		{pathLearnerWorkspace + "squads/sq1/messages/", map[string]any{"body": "Let's solve Q3 together!"}},
	}
	for _, a := range actions {
		code, body = w.Call(learnerID, http.MethodPost, a.path, a.body)
		if code != http.StatusCreated {
			t.Fatalf("POST %s = %d: %v", a.path, code, body)
		}
	}

	// 3. Unknown module -> 404
	code, _ = w.Call(learnerID, http.MethodGet, pathLearnerWorkspace+"unknown/", nil)
	if code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", code)
	}
}
