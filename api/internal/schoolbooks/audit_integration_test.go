package schoolbooks_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The finance audit trail (spec part O §64): every change to the books is kept with who made it, when, and what it
// was before and after; the people allowed to export read it and download it, and no one deletes it.
func TestTheFinanceAuditTrail(t *testing.T) {
	s := setup(t)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = s.Pool.Exec(ctx, `SET maple.ledger_purge = 'on'; DELETE FROM fin_audit WHERE school_id = `+strconv.FormatInt(s.id, 10)+`; RESET maple.ledger_purge`)
		_, _ = s.Pool.Exec(ctx, `DELETE FROM fin_staff WHERE school_id = $1`, s.id)
		_, _ = s.Pool.Exec(ctx, `DELETE FROM fin_settings WHERE school_id = $1`, s.id)
	})
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"5205", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	lines := func(amount int64) []any {
		return []any{map[string]any{"account": "5205", "debit_minor": amount, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": amount}}
	}
	_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": "2026-11-20", "description": "Rent", "lines": lines(1000)})
	id := strconv.FormatInt(testkit.ID(e), 10)
	s.Call(s.bursar, http.MethodPatch, s.path("entries/"+id+"/"), map[string]any{"date": "2026-11-20", "description": "Rent for November", "lines": lines(2000)})
	s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/post/"), nil)
	s.Call(s.head, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": 5_000_000})
	raw := func(path string) (int, string) {
		t.Helper()
		pair, err := s.Tokens.IssuePair(s.head)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodGet, s.path(path), nil)
		req.Header.Set("Authorization", "Bearer "+pair.Access)
		rec := httptest.NewRecorder()
		s.Router.ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}
	if code, body := raw("reports/trial-balance/?format=csv"); code != http.StatusOK {
		t.Fatalf("export the trial balance: %d %s", code, body)
	}

	code, log := s.Call(s.bursar, http.MethodGet, s.path("audit/"), nil)
	if code != http.StatusOK {
		t.Fatalf("the registrar reads the trail: %d %v", code, log)
	}
	events := log["results"].([]any)
	actions := []string{}
	for _, ev := range events {
		actions = append(actions, ev.(map[string]any)["action"].(string))
	}
	got := strings.Join(actions, ",")
	for _, want := range []string{"report_exported", "settings_changed", "entry_posted", "entry_edited", "entry_created", "account_created"} {
		if !strings.Contains(got, want) {
			t.Errorf("the trail keeps %s: %s", want, got)
		}
	}
	if !strings.HasPrefix(got, "report_exported,settings_changed,entry_posted,entry_edited,entry_created") {
		t.Errorf("newest first: %s", got)
	}
	var edit map[string]any
	for _, ev := range events {
		if m := ev.(map[string]any); m["action"] == "entry_edited" {
			edit = m
		}
	}
	if edit == nil || edit["by"] == "" || edit["reference"] != "JE-1001" ||
		edit["before"].(map[string]any)["description"] != "Rent" || edit["after"].(map[string]any)["description"] != "Rent for November" {
		t.Errorf("an edit keeps who made it and the entry before and after: %v", edit)
	}

	_, only := s.Call(s.head, http.MethodGet, s.path("audit/?action=entry_posted"), nil)
	if rows := only["results"].([]any); len(rows) != 1 {
		t.Errorf("the trail filters by action: %v", only)
	}
	if code, body := raw("audit/?format=csv"); code != http.StatusOK || !strings.Contains(body, "entry_posted") || !strings.HasPrefix(body, "When,Who,Action") {
		t.Errorf("the trail downloads as a spreadsheet: %d %s", code, body)
	}

	if _, err := s.Pool.Exec(context.Background(), `DELETE FROM fin_audit WHERE school_id = $1`, s.id); err == nil {
		t.Error("no one deletes the trail")
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_audit SET action = 'x' WHERE school_id = $1`, s.id); err == nil {
		t.Error("no one changes the trail")
	}

	director := s.Person("teacher", "class_teacher", s.id)
	s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(director, 10)+"/"), map[string]any{"profiles": []any{"director"}})
	if code, _ := s.Call(director, http.MethodGet, s.path("audit/"), nil); code != http.StatusOK {
		t.Errorf("the director reads the trail: %d", code)
	}
	if code, _ := s.Call(s.registrar, http.MethodGet, s.path("audit/"), nil); code != http.StatusForbidden {
		t.Errorf("the registrar doesn't: %d", code)
	}
	_, perm := s.Call(s.head, http.MethodGet, s.path("audit/?action=permissions_changed"), nil)
	if rows := perm["results"].([]any); len(rows) != 1 || rows[0].(map[string]any)["after"].(map[string]any)["profiles"].([]any)[0] != "director" {
		t.Errorf("giving a profile is kept: %v", perm)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("audit/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head doesn't read it: %d", code)
	}
}
