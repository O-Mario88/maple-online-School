package family

import (
	"context"
	"net/http"
	"strconv"
	"testing"
)

const frameURL = "/api/v1/family/frame/"

// The parent frame (top bar with the child pills and the parent's name) on every parent page reads this.
func TestParentFrameNamesTheParentAndTheirChildren(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	// The school has approved the parent's link: a learner is in the portal only while that stands.
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d %v", code, body)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_portal_children (parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES ($1, 'daniel', $2, 'Daniel', 'O-Level', 'Maple Online School', 'parent/pp-daniel.png', 'Term 2, 2026', 1)`,
		f.parent, f.student); err != nil {
		t.Fatalf("seed child: %v", err)
	}

	if code, _ := f.w.Call(0, http.MethodGet, frameURL, nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out: want 401, got %d", code)
	}
	code, body := f.w.Call(f.parent, http.MethodGet, frameURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get frame: %d %v", code, body)
	}
	me, _ := body["me"].(map[string]any)
	if me["name"] == "" || me["mode"] == nil {
		t.Errorf("me = %v", me)
	}
	children, _ := body["children"].([]any)
	if len(children) != 1 {
		t.Fatalf("children = %v", body["children"])
	}
	c := children[0].(map[string]any)
	if c["name"] != "Daniel" || c["level"] != "O-Level" || c["avatar"] != "/api/v1/site/assets/parent/pp-daniel.png" {
		t.Errorf("child = %v", c)
	}
}

// photoOf answers a link that names whose photo it is.
type photoOf map[int64]bool

func (p photoOf) File(id string) string { return "/media/" + id }

func (p photoOf) Links(_ context.Context, users []int64) (map[int64]string, error) {
	out := map[int64]string{}
	for _, u := range users {
		if p[u] {
			out[u] = "/photo/" + strconv.FormatInt(u, 10)
		}
	}
	return out, nil
}

// A real family sees its own photos, counts, class and term, or none: never the sample family's (audit finding F-015).
func TestParentFrameInventsNothingForARealFamily(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	if code, res := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, res)
	}
	if _, err := f.w.Pool.Exec(ctx, `UPDATE inbox_notifications SET read_at = now() WHERE user_id = $1`, f.parent); err != nil {
		t.Fatal(err)
	}
	read := func() (map[string]any, map[string]any) {
		t.Helper()
		code, body := f.w.Call(f.parent, http.MethodGet, frameURL, nil)
		children, _ := body["children"].([]any)
		if code != http.StatusOK || len(children) != 1 {
			t.Fatalf("frame: %d %v", code, body)
		}
		return body["me"].(map[string]any), children[0].(map[string]any)
	}

	me, child := read()
	if me["avatar"] != "" || me["notifications"] != float64(0) || me["unread_messages"] != float64(0) {
		t.Errorf("a new parent has no photo, notifications or messages: %v", me)
	}
	if child["avatar"] != "" || child["active_term"] != "" || child["level"] != "Learner" {
		t.Errorf("a child with no photo, term or class: %v", child)
	}

	term := f.w.Term(f.school)
	if _, err := f.w.Pool.Exec(ctx, `UPDATE scheduling_academicterm SET name = 'Term 3 2026', is_active = true WHERE id = $1`, term); err != nil {
		t.Fatal(err)
	}
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool).WithPhotos(photoOf{f.parent: true, f.student: true}))
	me, child = read()
	if me["avatar"] != "/photo/"+strconv.FormatInt(f.parent, 10) || child["avatar"] != "/photo/"+strconv.FormatInt(f.student, 10) {
		t.Errorf("each has their own photo: %v %v", me, child)
	}
	if child["active_term"] != "Term 3, 2026" {
		t.Errorf("the term is the school's active one: %v", child["active_term"])
	}
	code, page := f.w.Call(f.parent, http.MethodGet, academicsURL, nil)
	if code != http.StatusOK || page["term"] != "Term 3, 2026" {
		t.Errorf("Academics opens on the same term: %d %v", code, page["term"])
	}
}
