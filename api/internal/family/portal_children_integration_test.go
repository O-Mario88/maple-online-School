package family

import (
	"context"
	"net/http"
	"testing"
)

// Every child the parent is linked to is listed, whatever they are called: a child named like the old sample
// placeholder used to be left out whenever the parent had another child.
func TestEveryLinkedChildIsListedWhateverTheirName(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d %v", code, body)
	}

	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_portal_children (parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES ($1, 'daniel', NULL, 'Daniel', 'Senior 3', 'Maple Online School', '', 'Term 2, 2026', 1)`, f.parent); err != nil {
		t.Fatalf("add a stored child: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `UPDATE accounts_user SET full_name = 'Mary N.' WHERE id = $1`, f.student); err != nil {
		t.Fatalf("name the learner: %v", err)
	}

	code, body := f.w.Call(f.parent, http.MethodGet, settingsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get settings: %d %v", code, body)
	}
	names := []string{}
	for _, c := range body["children"].([]any) {
		names = append(names, c.(map[string]any)["name"].(string))
	}
	if len(names) != 2 || names[1] != "Mary N." {
		t.Fatalf("want Daniel and Mary N., got %v", names)
	}
}
