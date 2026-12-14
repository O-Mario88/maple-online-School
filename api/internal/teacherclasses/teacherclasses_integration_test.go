package teacherclasses

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherClassSpacesCRUD(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	teacher := w.Person("teacher", "", 0)
	student := w.Person("student", "", 0)

	// 1. Student gets 403 Forbidden.
	code, _ := w.Call(student, http.MethodGet, "/api/v1/teacher/class-spaces/", nil)
	if code != http.StatusForbidden {
		t.Fatalf("student GET = %d, want 403", code)
	}

	// 2. Empty GET works for independent teacher.
	code, raw := w.Call(teacher, http.MethodGet, "/api/v1/teacher/class-spaces/", nil)
	if code != http.StatusOK {
		t.Fatalf("empty GET = %d %v", code, raw)
	}

	// 3. Create an active class space.
	code, created := w.Call(teacher, http.MethodPost, "/api/v1/teacher/class-spaces/", map[string]any{
		"title":       "S4 Physics Lab",
		"grade_level": "O-Level",
		"subject":     "Physics",
		"term_title":  "Term 3 (2026)",
		"capacity":    45,
		"join_method": "whatsapp",
		"status":      "active",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST space = %d %v", code, created)
	}
	id := int64(created["id"].(float64))
	origCode := created["join_code"].(string)
	if len(origCode) != 7 {
		t.Fatalf("unexpected join_code %q", origCode)
	}

	// 4. Patch: archive and regenerate join code.
	code, updated := w.Call(teacher, http.MethodPatch, "/api/v1/teacher/class-spaces/"+strconv.FormatInt(id, 10)+"/", map[string]any{
		"status":          "archived",
		"capacity":        60,
		"regenerate_code": true,
	})
	if code != http.StatusOK {
		t.Fatalf("PATCH space = %d %v", code, updated)
	}
	if updated["status"] != "archived" || int(updated["capacity"].(float64)) != 60 {
		t.Fatalf("unexpected PATCH body %v", updated)
	}

	// 5. List reflects archived count.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/class-spaces/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET after patch = %d", code)
	}
	b, _ := json.Marshal(raw)
	var listResp SpacesResponse
	if err := json.Unmarshal(b, &listResp); err != nil {
		t.Fatal(err)
	}
	if listResp.Counts.Archived != 1 || len(listResp.Spaces) != 1 {
		t.Fatalf("unexpected counts/spaces: %+v", listResp)
	}

	// A class's picture is served from the site's assets, where the seeder stores it.
	if _, err := w.Pool.Exec(context.Background(), `UPDATE teacher_class_spaces SET thumb_key = 'teacher-classes/maths.jpg' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	_, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/class-spaces/", nil)
	b, _ = json.Marshal(raw)
	var withPicture SpacesResponse
	if err := json.Unmarshal(b, &withPicture); err != nil {
		t.Fatal(err)
	}
	if got, want := withPicture.Spaces[0].ThumbURL, site.AssetPrefix+"teacher-classes/maths.jpg"; got != want {
		t.Fatalf("thumb_url = %q, want %q", got, want)
	}

	// 6. Delete space.
	code, _ = w.Call(teacher, http.MethodDelete, "/api/v1/teacher/class-spaces/"+strconv.FormatInt(id, 10)+"/", nil)
	if code != http.StatusNoContent {
		t.Fatalf("DELETE space = %d, want 204", code)
	}
}
