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

// TestClassSpacesStayInTheirSchool checks that a teacher who works at two schools and
// teaches on their own sees, changes and creates class spaces only in the workspace
// the X-Maple-School header names.
func TestClassSpacesStayInTheirSchool(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	a := w.School("Spaces A")
	b := w.School("Spaces B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	classA := w.Class(a, teacher)
	classB := w.Class(b, teacher)
	other := w.School("Spaces C")

	const path = "/api/v1/teacher/class-spaces/"
	in := func(school string) map[string]string { return map[string]string{"X-Maple-School": school} }
	sa, sb := strconv.FormatInt(a, 10), strconv.FormatInt(b, 10)
	create := func(school string, body map[string]any) (int, map[string]any) {
		body["title"], body["subject"], body["capacity"] = "Space", "Maths", 30
		return w.CallWithHeaders(teacher, http.MethodPost, path, body, in(school))
	}

	// Creating inside a school needs one of the teacher's classes at that school.
	if code, _ := create(sa, map[string]any{}); code != http.StatusBadRequest {
		t.Fatalf("school create without class = %d, want 400", code)
	}
	if code, _ := create(sa, map[string]any{"class_id": classB}); code != http.StatusBadRequest {
		t.Fatalf("school A create with school B's class = %d, want 400", code)
	}
	if code, _ := create("personal", map[string]any{"class_id": classA}); code != http.StatusBadRequest {
		t.Fatalf("personal create with a school class = %d, want 400", code)
	}
	code, spaceA := create(sa, map[string]any{"class_id": classA})
	if code != http.StatusCreated {
		t.Fatalf("school A create = %d %v", code, spaceA)
	}
	code, spaceB := create(sb, map[string]any{"class_id": classB})
	if code != http.StatusCreated {
		t.Fatalf("school B create = %d %v", code, spaceB)
	}
	code, own := create("personal", map[string]any{})
	if code != http.StatusCreated {
		t.Fatalf("personal create = %d %v", code, own)
	}
	idOf := func(m map[string]any) string { return strconv.FormatInt(int64(m["id"].(float64)), 10) }

	titles := func(headers map[string]string) []float64 {
		t.Helper()
		code, body := w.CallWithHeaders(teacher, http.MethodGet, path, nil, headers)
		if code != http.StatusOK {
			t.Fatalf("list %v = %d %v", headers, code, body)
		}
		var ids []float64
		for _, s := range body["spaces"].([]any) {
			ids = append(ids, s.(map[string]any)["id"].(float64))
		}
		return ids
	}
	if got := titles(nil); len(got) != 3 {
		t.Fatalf("no header lists every workspace, got %v", got)
	}
	if got := titles(in(sa)); len(got) != 1 || got[0] != spaceA["id"] {
		t.Fatalf("school A lists %v, want only %v", got, spaceA["id"])
	}
	if got := titles(in("personal")); len(got) != 1 || got[0] != own["id"] {
		t.Fatalf("personal lists %v, want only %v", got, own["id"])
	}

	// Another school's space can't be changed or deleted from school A.
	if code, _ := w.CallWithHeaders(teacher, http.MethodPatch, path+idOf(spaceB)+"/", map[string]any{"title": "x"}, in(sa)); code != http.StatusNotFound {
		t.Fatalf("PATCH school B space from A = %d, want 404", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodDelete, path+idOf(spaceB)+"/", nil, in(sa)); code != http.StatusNotFound {
		t.Fatalf("DELETE school B space from A = %d, want 404", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodDelete, path+idOf(spaceB)+"/", nil, in(sb)); code != http.StatusNoContent {
		t.Fatalf("DELETE school B space from B = %d, want 204", code)
	}

	// A school the teacher doesn't work at is refused.
	if code, _ := w.CallWithHeaders(teacher, http.MethodGet, path, nil, in(strconv.FormatInt(other, 10))); code != http.StatusForbidden {
		t.Fatalf("other school list = %d, want 403", code)
	}
}

// TestUnsortedClassSpacesFollowTheTeachersSchools checks where a class space tied to no school class
// and not marked personal shows, as Edwin decided: an independent teacher's is personal; a teacher
// at one school has it in that school; a teacher at several schools sees it in every workspace
// until they move it into a school class or their personal teaching.
func TestUnsortedClassSpacesFollowTheTeachersSchools(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()
	const path = "/api/v1/teacher/class-spaces/"

	unsorted := func(teacher int64) string {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, `INSERT INTO teacher_class_spaces (teacher_id, title, join_code)
			VALUES ($1::bigint, 'Unsorted', 'U' || $1::bigint::text || '-' || floor(random() * 1e9)::text) RETURNING id`, teacher).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return strconv.FormatInt(id, 10)
	}
	shows := func(teacher int64, workspace, id string) bool {
		t.Helper()
		code, body := w.CallWithHeaders(teacher, http.MethodGet, path, nil, map[string]string{"X-Maple-School": workspace})
		if code != http.StatusOK {
			t.Fatalf("list in %s = %d %v", workspace, code, body)
		}
		for _, s := range body["spaces"].([]any) {
			if strconv.FormatInt(int64(s.(map[string]any)["id"].(float64)), 10) == id {
				return true
			}
		}
		return false
	}

	// An independent teacher's unsorted space is their personal teaching.
	independent := w.Person("teacher", "", 0)
	if id := unsorted(independent); !shows(independent, "personal", id) {
		t.Error("an independent teacher's unsorted space is personal")
	}

	// A teacher at one school: the school has it, their personal teaching doesn't.
	one := w.School("Unsorted One")
	single := w.Person("teacher", "subject_teacher", one)
	id := unsorted(single)
	if !shows(single, strconv.FormatInt(one, 10), id) || shows(single, "personal", id) {
		t.Error("a one-school teacher's unsorted space belongs to that school only")
	}

	// A teacher at two schools sees it everywhere until they move it.
	a, b := w.School("Unsorted A"), w.School("Unsorted B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	classA := w.Class(a, teacher)
	sa, sb := strconv.FormatInt(a, 10), strconv.FormatInt(b, 10)
	id = unsorted(teacher)
	for _, ws := range []string{sa, sb, "personal"} {
		if !shows(teacher, ws, id) {
			t.Errorf("a two-school teacher's unsorted space shows in %s", ws)
		}
	}
	move := func(ws string, body map[string]any, want int) {
		t.Helper()
		if code, out := w.CallWithHeaders(teacher, http.MethodPatch, path+id+"/", body, map[string]string{"X-Maple-School": ws}); code != want {
			t.Fatalf("move %v from %s = %d %v, want %d", body, ws, code, out, want)
		}
	}
	move(sb, map[string]any{"class_id": classA}, http.StatusBadRequest) // school A's class, from school B
	move(sa, map[string]any{"class_id": classA}, http.StatusOK)
	if !shows(teacher, sa, id) || shows(teacher, sb, id) || shows(teacher, "personal", id) {
		t.Error("moved into school A's class, it shows only in school A")
	}
	move(sa, map[string]any{"personal": true}, http.StatusOK)
	if shows(teacher, sa, id) || shows(teacher, sb, id) || !shows(teacher, "personal", id) {
		t.Error("moved into personal teaching, it shows only there")
	}
	// A space made in the personal workspace stays personal.
	code, own := w.CallWithHeaders(teacher, http.MethodPost, path, map[string]any{"title": "Mine", "subject": "Maths", "capacity": 30},
		map[string]string{"X-Maple-School": "personal"})
	if code != http.StatusCreated {
		t.Fatalf("personal create = %d %v", code, own)
	}
	if mine := strconv.FormatInt(int64(own["id"].(float64)), 10); shows(teacher, sa, mine) {
		t.Error("a space made in personal teaching doesn't show in a school")
	}
}
