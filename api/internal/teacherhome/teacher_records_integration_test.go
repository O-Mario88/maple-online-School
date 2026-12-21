package teacherhome

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherRelationalRecordsAndIsolation(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := context.Background()
	teacherA := w.Person("teacher", "", 0)
	teacherB := w.Person("teacher", "", 0)
	// The short below keeps its fixed slug after its teacher is removed, so a later run would find it taken.
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_shorts WHERE slug = 'clip-elim-1'`)
	})

	// Seed real relational host session, studio course, and short for teacherA.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO teacher_host_sessions (teacher_user_id, session_slug, course_title, topic_title, students_count)
		VALUES ($1, 'quadratics-live', 'O-Level Mathematics', 'Quadratic Equations', 28)`, teacherA); err != nil {
		t.Fatalf("seed host session: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO teacher_studio_courses (teacher_user_id, slug, title, status, subject_label)
		VALUES ($1, 'o-level-maths', 'O-Level Mathematics', 'Draft', 'Mathematics')`, teacherA); err != nil {
		t.Fatalf("seed studio course: %v", err)
	}

	// 1. Host: teacherA sees session and can post chat/events; teacherB sees session=null (never teacherA's session).
	code, body := w.Call(teacherA, http.MethodGet, pathTeacherHost, nil)
	if code != http.StatusOK || body["session"] == nil {
		t.Fatalf("GET host A = %d: %v", code, body)
	}
	// Never the sample teacher's photo or count (audit finding F-015).
	if me := body["me"].(map[string]any); me["avatar"] != "" || me["notifications"] != float64(0) {
		t.Errorf("a teacher with no photo or notifications: %v", me)
	}
	code, _ = w.Call(teacherA, http.MethodPost, pathTeacherHost+"events/", map[string]any{
		"session_title": "Quadratic Equations",
		"event_kind":    "pulse_quiz_launched",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST host event A = %d", code)
	}
	code, _ = w.Call(teacherA, http.MethodPost, pathTeacherHost+"chat/", map[string]any{
		"session_slug": "quadratics-live",
		"body":         "Great job class!",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST host chat A = %d", code)
	}
	code, body = w.Call(teacherB, http.MethodGet, pathTeacherHost, nil)
	if code != http.StatusOK || body["session"] != nil {
		t.Fatalf("teacher B must see nil host session, got %d: %v", code, body)
	}

	// 2. Studio: teacherA sees course and creates draft; teacherB sees course=null.
	code, body = w.Call(teacherA, http.MethodGet, pathTeacherStudio, nil)
	if code != http.StatusOK || body["course"] == nil {
		t.Fatalf("GET studio A = %d: %v", code, body)
	}
	code, body = w.Call(teacherA, http.MethodPost, pathTeacherStudio+"drafts/", map[string]any{
		"title":   "S3 Physics Motion",
		"subject": "Physics",
		"board":   "Uganda NCDC",
	})
	if code != http.StatusCreated || body["title"] != "S3 Physics Motion" {
		t.Fatalf("POST studio draft A = %d: %v", code, body)
	}
	code, body = w.Call(teacherB, http.MethodGet, pathTeacherStudio, nil)
	if code != http.StatusOK || body["course"] != nil {
		t.Fatalf("teacher B must see nil studio course, got %d: %v", code, body)
	}

	// 3. Shorts: teacherA publishes a short; teacherB sees 0 clips and cannot overwrite teacherA's clip.
	code, body = w.Call(teacherA, http.MethodPost, pathTeacherShorts, map[string]any{
		"clip_ref":     "clip-elim-1",
		"title":        "The elimination trick",
		"source_label": "S3 Algebra Recording",
		"moment_label": "14:20 – 15:18",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST short A = %d: %v", code, body)
	}
	code, body = w.Call(teacherA, http.MethodGet, pathTeacherShorts, nil)
	if code != http.StatusOK || len(body["clips"].([]any)) != 1 {
		t.Fatalf("expected 1 short for teacher A, got %d: %v", code, body)
	}
	code, _ = w.Call(teacherB, http.MethodPost, pathTeacherShorts, map[string]any{
		"clip_ref": "clip-elim-1",
		"title":    "Hijacked title",
	})
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 when teacher B tries to overwrite teacher A's short, got %d", code)
	}
	code, body = w.Call(teacherB, http.MethodGet, pathTeacherShorts, nil)
	if code != http.StatusOK || len(body["clips"].([]any)) != 0 {
		t.Fatalf("teacher B must see 0 shorts, got %d: %v", code, body)
	}
}

// The live host, the AI subject studio and the Shorts creator are teachers' tools: a learner or a parent
// gets 403 from every one of them, reading or writing, and nothing is saved.
func TestTeacherToolsRefuseLearnersAndParents(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	calls := []struct {
		method, path string
		body         map[string]any
	}{
		{http.MethodGet, pathTeacherHost, nil},
		{http.MethodPost, pathTeacherHost + "events/", map[string]any{"kind": "hand"}},
		{http.MethodPost, pathTeacherHost + "chat/", map[string]any{"body": "hello"}},
		{http.MethodGet, pathTeacherStudio, nil},
		{http.MethodPost, pathTeacherStudio + "drafts/", map[string]any{"title": "S3 Physics Motion", "subject": "Physics", "board": "Uganda NCDC"}},
		{http.MethodGet, pathTeacherShorts, nil},
		{http.MethodPost, pathTeacherShorts, map[string]any{"clip_ref": "clip-1", "title": "Fractions"}},
	}
	for _, role := range []string{"student", "parent"} {
		person := w.Person(role, "", 0)
		for _, c := range calls {
			if code, body := w.Call(person, c.method, c.path, c.body); code != http.StatusForbidden {
				t.Errorf("%s %s %s = %d %v, want 403", role, c.method, c.path, code, body)
			}
		}
		var drafts int
		if err := w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM teacher_studio_courses WHERE teacher_user_id = $1`, person).Scan(&drafts); err != nil {
			t.Fatal(err)
		}
		if drafts != 0 {
			t.Errorf("%s saved %d studio drafts", role, drafts)
		}
	}
}
