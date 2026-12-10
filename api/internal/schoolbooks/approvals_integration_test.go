package schoolbooks_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Maker-checker (spec part O §63): a school sets an approval threshold; an entry at or above it is posted only once
// someone other than its writer has approved it, an approver may send it back with a reason, and changing an
// approved draft needs approving again. With approvals on, no one approves a bill they raised.
func TestEntriesAboveTheThresholdNeedSomeoneElsesApproval(t *testing.T) {
	s := setup(t)
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_settings WHERE school_id = $1`, s.id)
	})
	deputy := s.Person("teacher", "deputy", s.id)
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"2001", "liability"}, {"5205", "expense"}} {
		if code, res := s.Call(s.head, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET role = 'payable' WHERE school_id = $1 AND code = '2001'`, s.id); err != nil {
		t.Fatal(err)
	}
	entry := func(user int64, amount int64) (int, map[string]any) {
		lines := []any{map[string]any{"account": "5205", "debit_minor": amount, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": amount}}
		return s.Call(user, http.MethodPost, s.path("entries/"), map[string]any{"date": "2026-11-20", "description": "Rent", "lines": lines})
	}
	act := func(user int64, id, step string, body any) (int, map[string]any) {
		return s.Call(user, http.MethodPost, s.path("entries/"+id+"/"+step+"/"), body)
	}

	_, settings := s.Call(s.registrar, http.MethodGet, s.path("settings/"), nil)
	if settings["approval_threshold_minor"] != nil {
		t.Errorf("approvals are off until the school sets a threshold: %v", settings)
	}
	if code, _ := s.Call(s.registrar, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": 1_000_000}); code != http.StatusForbidden {
		t.Errorf("only those who manage policies set the threshold: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": -5}); code != http.StatusBadRequest {
		t.Errorf("a threshold is above zero: %d", code)
	}
	if code, res := s.Call(s.head, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": 1_000_000}); code != http.StatusOK || res["approval_threshold_minor"] != float64(1_000_000) {
		t.Fatalf("the head teacher sets a threshold of UGX 1,000,000: %d %v", code, res)
	}

	_, small := entry(s.registrar, 200_000)
	if code, res := act(s.registrar, strconv.FormatInt(testkit.ID(small), 10), "post", nil); code != http.StatusOK {
		t.Errorf("an entry below the threshold posts as before: %d %v", code, res)
	}

	code, big := entry(s.registrar, 1_500_000)
	if code != http.StatusCreated || big["approval"].(map[string]any)["needed"] != true {
		t.Fatalf("an entry above the threshold says it needs approval: %d %v", code, big)
	}
	id := strconv.FormatInt(testkit.ID(big), 10)
	if code, res := act(s.registrar, id, "post", nil); code != http.StatusConflict {
		t.Errorf("it can't be posted unapproved: %d %v", code, res)
	}
	if code, _ := act(s.registrar, id, "approve", nil); code != http.StatusForbidden {
		t.Errorf("the registrar doesn't approve: %d", code)
	}
	if code, _ := act(s.head, id, "reject", map[string]any{"reason": "no"}); code != http.StatusBadRequest {
		t.Errorf("sending an entry back needs a reason: %d", code)
	}
	code, res := act(s.head, id, "reject", map[string]any{"reason": "Attach the landlord's invoice"})
	if a := res["approval"].(map[string]any); code != http.StatusOK || a["rejection"] != "Attach the landlord's invoice" || a["rejected_by"] == "" {
		t.Fatalf("the head teacher sends it back: %d %v", code, res)
	}
	code, res = act(deputy, id, "approve", nil)
	if a := res["approval"].(map[string]any); code != http.StatusOK || a["approved_by"] == "" || a["rejection"] != "" {
		t.Fatalf("the deputy approves it: %d %v", code, res)
	}
	lines := []any{map[string]any{"account": "5205", "debit_minor": 1_600_000, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 1_600_000}}
	if code, res := s.Call(s.registrar, http.MethodPatch, s.path("entries/"+id+"/"), map[string]any{"date": "2026-11-20", "description": "Rent", "lines": lines}); code != http.StatusOK || res["approval"].(map[string]any)["approved_by"] != "" {
		t.Errorf("changing an approved draft takes its approval away: %d %v", code, res)
	}
	if code, _ := act(s.registrar, id, "post", nil); code != http.StatusConflict {
		t.Errorf("so it needs approving again: %d", code)
	}
	act(deputy, id, "approve", nil)
	if code, res := act(s.registrar, id, "post", nil); code != http.StatusOK || res["status"] != "posted" {
		t.Errorf("once approved, it posts: %d %v", code, res)
	}

	_, own := entry(deputy, 2_000_000)
	if code, res := act(deputy, strconv.FormatInt(testkit.ID(own), 10), "approve", nil); code != http.StatusForbidden {
		t.Errorf("no one approves an entry they wrote: %d %v", code, res)
	}

	_, bill := s.Call(deputy, http.MethodPost, s.path("bills/"), map[string]any{"vendor": "Mukwano Supplies", "description": "Stationery", "account": "5205", "amount_minor": 1_200_000, "date": "2026-11-20", "due": "2026-12-20"})
	billID := strconv.FormatInt(testkit.ID(bill), 10)
	if code, res := s.Call(deputy, http.MethodPost, s.path("bills/"+billID+"/approve/"), nil); code != http.StatusForbidden {
		t.Errorf("no one approves a bill they raised: %d %v", code, res)
	}
	if code, res := s.Call(s.head, http.MethodPost, s.path("bills/"+billID+"/approve/"), nil); code != http.StatusOK {
		t.Errorf("someone else approves it: %d %v", code, res)
	}
}
