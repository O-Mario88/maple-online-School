package teacherhome

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherWorkspaceModulesAndActions(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	teacherID := w.Person("teacher", "", 0)

	// 1. PUT + GET workspace module
	code, body := w.Call(teacherID, http.MethodPut, workspacePrefix+"attendance/", map[string]any{
		"section": map[string]any{"session": "S3 Maths", "rows": []any{}},
	})
	if code != http.StatusOK {
		t.Fatalf("PUT attendance workspace = %d: %v", code, body)
	}

	code, body = w.Call(teacherID, http.MethodGet, workspacePrefix+"attendance/", nil)
	if code != http.StatusOK || body["module"] != "attendance" {
		t.Fatalf("GET attendance workspace = %d: %v", code, body)
	}

	// 2. Action endpoints
	actions := []struct {
		path string
		body map[string]any
	}{
		{workspacePrefix + "attendance/save/", map[string]any{"session_label": "S3 Maths", "learner_name": "Daniel Okello", "status": "Present Engaged", "engagement": "High"}},
		{workspacePrefix + "course/publish/", map[string]any{"title": "S3 Quadratics Mastery", "subject_label": "Mathematics", "level_label": "Senior 3"}},
		{workspacePrefix + "host/event/", map[string]any{"session_title": "S3 Live Algebra", "event_kind": "poll", "payload": map[string]any{"question": "Ready?"}}},
		{workspacePrefix + "library/items/", map[string]any{"title": "Fractions Worksheet", "subject_label": "Mathematics", "kind": "Worksheet", "visibility": "Public"}},
		{workspacePrefix + "verification/submit/", map[string]any{"document_type": "Teaching Certificate", "file_label": "ntc-cert.pdf"}},
		{workspacePrefix + "shorts/publish/", map[string]any{"clip_ref": "c1", "title": "Elimination Trick", "subject_label": "Mathematics"}},
	}
	for _, a := range actions {
		code, body = w.Call(teacherID, http.MethodPost, a.path, a.body)
		if code != http.StatusCreated {
			t.Fatalf("POST %s = %d: %v", a.path, code, body)
		}
	}

	// 3. Unknown module -> 404
	code, _ = w.Call(teacherID, http.MethodGet, workspacePrefix+"nope/", nil)
	if code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown module, got %d", code)
	}
}
