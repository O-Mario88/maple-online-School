package family

import (
	"context"
	"net/http"
	"testing"
)

const frameURL = "/api/v1/family/frame/"

// The parent frame (top bar with the child pills and the parent's name) on every parent page reads this.
func TestParentFrameNamesTheParentAndTheirChildren(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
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
