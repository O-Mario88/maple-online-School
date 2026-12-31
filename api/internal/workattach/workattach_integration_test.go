package workattach_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	assessments = "/api/v1/assessments/assessment/"
	choices     = "/api/v1/assessments/attachments/"
)

type room struct {
	*testkit.World
	school, teacher, learner, class int64
}

func newRoom(t *testing.T) room {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	learning.NewHandler(learning.NewPostgresStore(w.Pool), identity.NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	assignmentwork.NewHandler(w.Pool, w.Auth.RequireUser).WithLibrary(library.FileSigner([]byte("a key for the test"))).Mount(r)
	w.Router = r
	school := w.School("Attach School")
	rm := room{World: w, school: school, teacher: w.Person("teacher", "subject_teacher", school), learner: w.Person("student", "student", school)}
	rm.class = w.Class(school, rm.teacher)
	w.Enrol(rm.class, rm.learner)
	return rm
}

// item is a library item of by's, with a file of the type given when there is one.
func (r room) item(by int64, title, kind, scope, link, mime string) string {
	r.T.Helper()
	ctx := r.T.Context()
	var id string
	err := r.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
			publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
			is_featured, created_at, updated_at, uploaded_by_id, class_level_id, owner_institution_id)
		SELECT gen_random_uuid(), $1, '', $2, 'teacher', '', $3::text, 'published', 'approved', '', $4, '', '', '', 'en', 1, false, now(), now(), $5,
			(SELECT class_level_id FROM classes_class WHERE id = $6), CASE WHEN $3::text = 'institution' THEN $7::bigint END
		RETURNING id::text`, title, kind, scope, link, by, r.class, r.school).Scan(&id)
	if err != nil {
		r.T.Fatal(err)
	}
	r.T.Cleanup(func() {
		ctx := context.Background() // the test's own has ended
		_, _ = r.Pool.Exec(ctx, `DELETE FROM library_files WHERE item_id = $1::uuid`, id)
		_, _ = r.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE id = $1::uuid`, id)
	})
	if mime != "" {
		if _, err := r.Pool.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
			VALUES ($1::uuid, $2, 10, repeat('a', 64), 'test/' || $1, $3, 'Garden notes.docx')`, id, mime, by); err != nil {
			r.T.Fatal(err)
		}
	}
	return id
}

func (r room) set(attachments ...map[string]any) (int, map[string]any) {
	r.T.Helper()
	return r.Call(r.teacher, http.MethodPost, assessments, map[string]any{
		"title": "School garden", "instructions": "Read the notes first.", "max_score": "20", "is_published": true,
		"builder_config": map[string]any{"school_class_ids": []int64{r.class}, "attachments": attachments},
	})
}

const word = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

func TestWhatATeacherAttachesOpensForTheLearner(t *testing.T) {
	r := newRoom(t)
	notes := r.item(r.teacher, "Garden notes", "notes", "private", "", word)
	book := r.item(r.teacher, "Senior 1 Mathematics", "textbook", "global", "", "")
	video := r.item(r.teacher, "Fencing a garden", "video", "private", "https://video.example.com/1", "")

	code, made := r.set(
		map[string]any{"name": "Garden notes", "meta": "Notes", "item": notes},
		map[string]any{"name": "Senior 1 Mathematics", "meta": "Textbook", "item": book},
		map[string]any{"name": "Fencing a garden", "meta": "Video", "item": video},
		map[string]any{"name": "NCDC site", "meta": "Linked resource", "url": "https://ncdc.example.org/"},
	)
	if code != http.StatusCreated {
		t.Fatalf("set the work: %d %v", code, made)
	}
	_, work := r.Call(r.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/assignments/%d/work/", int64(made["id"].(float64))), nil)
	got, _ := work["resources"].([]any)
	want := []struct{ title, action, href, file string }{
		{"Garden notes", "Download", "/api/v1/library/items/" + notes + "/file/?", "Garden notes.docx"},
		{"Senior 1 Mathematics", "Read", "/learn/library/" + book, ""},
		{"Fencing a garden", "Watch", "https://video.example.com/1", ""},
		{"NCDC site", "Open", "https://ncdc.example.org/", ""},
	}
	if len(got) != len(want) {
		t.Fatalf("the learner is given %d things, want %d: %v", len(got), len(want), got)
	}
	for i, w := range want {
		g := got[i].(map[string]any)
		if g["title"] != w.title || g["action"] != w.action || !strings.HasPrefix(g["href"].(string), w.href) || g["file_name"] != w.file {
			t.Errorf("attachment %d = %v, want %+v", i+1, g, w)
		}
	}
}

func TestATeacherAttachesOnlyWhatLearnersMayOpen(t *testing.T) {
	r := newRoom(t)
	other := r.Person("teacher", "subject_teacher", r.school)
	refused := map[string]map[string]any{
		"another teacher's private file": {"name": "Theirs", "item": r.item(other, "Theirs", "notes", "private", "", word)},
		"a teacher's guide":              {"name": "Guide", "item": r.item(r.teacher, "Guide", "teacher_guide", "private", "", word)},
		"an item with nothing in it":     {"name": "Empty", "item": r.item(r.teacher, "Empty", "notes", "private", "", "")},
		"a title alone":                  {"name": "Some book", "meta": "Textbook"},
		"a script":                       {"name": "Link", "url": "javascript:alert(1)"},
		"a library address typed in":     {"name": "Link", "url": "/api/v1/library/items/x/file/"},
		"a made-up item":                 {"name": "Link", "item": "nothing"},
	}
	for name, a := range refused {
		if code, body := r.set(a); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, body)
		}
	}
}

func TestATeacherIsOfferedTheirOwnFilesThenTheClassLevels(t *testing.T) {
	r := newRoom(t)
	other := r.Person("teacher", "subject_teacher", r.school)
	mine := r.item(r.teacher, "My notes", "notes", "private", "", word)
	school := r.item(other, "School worksheet", "worksheet", "institution", "", word)
	theirs := r.item(other, "Their private notes", "notes", "private", "", word)

	_, body := r.Call(r.teacher, http.MethodGet, choices, nil)
	place := map[string]int{}
	list, _ := body["results"].([]any)
	for i, c := range list {
		place[c.(map[string]any)["item"].(string)] = i + 1
	}
	if place[mine] != 1 || place[school] == 0 || place[theirs] != 0 {
		t.Errorf("offered at mine %d, the school's %d, another's private %d: %v", place[mine], place[school], place[theirs], body)
	}
	if code, _ := r.Call(r.learner, http.MethodGet, choices, nil); code != http.StatusForbidden {
		t.Errorf("a learner is offered nothing to attach: %d", code)
	}
}
