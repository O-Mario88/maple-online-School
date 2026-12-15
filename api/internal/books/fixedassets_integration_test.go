package books_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const fixedAssetsPath = "/api/v1/command/fixed-assets/"

// Equipment enters the register from a paid bill: one admin proposes it with its tax class and book life, another
// approves, which moves the bill's cost from its expense account to 1600 (Edwin, 12 Dec 2026 18:34Z; the audit and
// tax spec, section 6.3).
func TestEquipmentIsRegisteredFromAPaidBillByTwoAdmins(t *testing.T) {
	w := world(t)
	recorder, approver := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	unpaid := fmt.Sprint(record(t, w, recorder, bill(300_000, false))["ref"])
	ref := fmt.Sprint(record(t, w, recorder, bill(400_000, false))["ref"])
	for _, step := range []string{"approve/", "pay/"} {
		if code, got := w.Call(approver, http.MethodPost, expensesPath+ref+"/"+step, map[string]any{"method": "Bank Transfer"}); code != http.StatusOK {
			t.Fatalf("%s: %d %v", step, code, got)
		}
	}
	asset := func(ref string, class int) map[string]any {
		return map[string]any{"expense_ref": ref, "description": "Two laptops for the studio", "tax_class": class,
			"book_life_months": 36, "in_use_on": "2026-12-01"}
	}
	for _, c := range []struct {
		body map[string]any
		code int
		err  string
	}{
		{asset(ref, 4), http.StatusBadRequest, "invalid"},
		{asset(unpaid, 1), http.StatusConflict, "bill_unpaid"},
		{asset("EXP-0000-0000", 1), http.StatusNotFound, "not_found"},
	} {
		if code, got := w.Call(recorder, http.MethodPost, fixedAssetsPath, c.body); code != c.code || got["code"] != c.err {
			t.Errorf("%v: %d %v", c.body, code, got)
		}
	}
	code, got := w.Call(recorder, http.MethodPost, fixedAssetsPath, asset(ref, 1))
	if code != http.StatusCreated || got["status"] != "Proposed" || got["cost_ugx"] != float64(400_000) {
		t.Fatalf("proposing: %d %v", code, got)
	}
	if code, again := w.Call(approver, http.MethodPost, fixedAssetsPath, asset(ref, 1)); code != http.StatusConflict || again["code"] != "registered" {
		t.Errorf("registering a bill twice: %d %v", code, again)
	}
	path := fmt.Sprintf("%s%v/", fixedAssetsPath, got["id"])
	if code, own := w.Call(recorder, http.MethodPost, path+"approve/", nil); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("approving your own proposal: %d %v", code, own)
	}
	code, got = w.Call(approver, http.MethodPost, path+"approve/", nil)
	if code != http.StatusOK || got["status"] != "Active" || got["approved_by"] == nil {
		t.Fatalf("approving: %d %v", code, got)
	}
	if code, again := w.Call(approver, http.MethodPost, path+"reject/", map[string]any{"reason": "late"}); code != http.StatusConflict || again["code"] != "decided" {
		t.Errorf("rejecting an approved asset: %d %v", code, again)
	}
	if lines := entryAmounts(t, w, fmt.Sprint(got["entry_key"])); lines[ledger.FixedAssets] != 400_000 || lines[ledger.CloudInfraExpense] != -400_000 {
		t.Errorf("capitalised Dr 1600, Cr 5400: %v", lines)
	}
	code, page := w.Call(approver, http.MethodGet, fixedAssetsPath, nil)
	if code != http.StatusOK || page["pools"] == nil || page["totals"] == nil {
		t.Fatalf("the register: %d %v", code, page)
	}
	found := false
	for _, a := range page["assets"].([]any) {
		found = found || a.(map[string]any)["expense_ref"] == ref
	}
	if !found {
		t.Errorf("the register leaves out %s", ref)
	}
}

// Equipment sold or scrapped leaves the register once a second admin approves its disposal: depreciated to its
// month of disposal, its cost and depreciation off the books, the proceeds banked and the difference a gain or loss.
func TestEquipmentIsDisposedOfByTwoAdmins(t *testing.T) {
	w := world(t)
	recorder, approver := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	ref := fmt.Sprint(record(t, w, recorder, bill(400_000, false))["ref"])
	for _, step := range []string{"approve/", "pay/"} {
		if code, got := w.Call(approver, http.MethodPost, expensesPath+ref+"/"+step, map[string]any{"method": "Bank Transfer"}); code != http.StatusOK {
			t.Fatalf("%s: %d %v", step, code, got)
		}
	}
	today := time.Now().In(time.FixedZone("EAT", 3*60*60)).Format(time.DateOnly)
	_, asset := w.Call(recorder, http.MethodPost, fixedAssetsPath, map[string]any{"expense_ref": ref, "description": "Studio camera",
		"tax_class": 3, "book_life_months": 36, "in_use_on": today})
	path := fmt.Sprintf("%s%v/", fixedAssetsPath, asset["id"])
	if code, got := w.Call(approver, http.MethodPost, path+"approve/", nil); code != http.StatusOK {
		t.Fatalf("approving: %d %v", code, got)
	}
	sale := map[string]any{"disposed_on": today, "proceeds_ugx": 300_000, "reason": "Sold to a staff member"}
	for _, bad := range []map[string]any{
		{"disposed_on": "2001-01-01", "proceeds_ugx": 300_000, "reason": "Before it was bought"},
		{"disposed_on": today, "proceeds_ugx": -1, "reason": "Negative"},
		{"disposed_on": today, "proceeds_ugx": 0, "reason": ""},
	} {
		if code, got := w.Call(recorder, http.MethodPost, path+"disposals/", bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, got)
		}
	}
	code, got := w.Call(recorder, http.MethodPost, path+"disposals/", sale)
	disposal, _ := got["disposal"].(map[string]any)
	if code != http.StatusCreated || disposal["status"] != "Proposed" || got["status"] != "Active" {
		t.Fatalf("proposing the sale: %d %v", code, got)
	}
	if code, again := w.Call(approver, http.MethodPost, path+"disposals/", sale); code != http.StatusConflict || again["code"] != "disposal_open" {
		t.Errorf("a second disposal: %d %v", code, again)
	}
	decide := fmt.Sprintf("%sdisposals/%v/", fixedAssetsPath, disposal["id"])
	if code, own := w.Call(recorder, http.MethodPost, decide+"approve/", nil); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("approving your own disposal: %d %v", code, own)
	}
	code, got = w.Call(approver, http.MethodPost, decide+"approve/", nil)
	if code != http.StatusOK || got["status"] != "Disposed" || got["book_value_ugx"] != float64(0) {
		t.Fatalf("approving the sale: %d %v", code, got)
	}
	depreciated := ledger.DepreciatedUGX(400_000, 36, 1)
	lines := entryAmounts(t, w, fmt.Sprintf("asset:dispose:%v", asset["id"]))
	if lines[ledger.AccumulatedDepreciation] != depreciated || lines[ledger.OperatingBank] != 300_000 || lines[ledger.FixedAssets] != -400_000 ||
		lines[ledger.DisposalGainLoss] != 100_000-depreciated {
		t.Errorf("the disposal entry: %v", lines)
	}
	if code, again := w.Call(approver, http.MethodPost, decide+"reject/", map[string]any{"reason": "late"}); code != http.StatusConflict || again["code"] != "decided" {
		t.Errorf("rejecting an approved disposal: %d %v", code, again)
	}
}
