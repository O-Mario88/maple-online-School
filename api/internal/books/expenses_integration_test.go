package books_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const expensesPath = "/api/v1/command/expenses/"

func world(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	books.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// cleanUp removes the bills these admins recorded when the test ends.
func cleanUp(t *testing.T, w *testkit.World, admins ...int64) {
	t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			assets := `SELECT a.id FROM fixed_assets a JOIN maple_expense_steps s ON s.expense_id = a.expense_id WHERE s.action = 'recorded' AND s.by_user_id = ANY($1)`
			refs := `SELECT x.ref FROM maple_expenses x JOIN maple_expense_steps s ON s.expense_id = x.id
				WHERE s.action = 'recorded' AND s.by_user_id = ANY($1)`
			mine := `SELECT 'expense:' || x.ref FROM maple_expenses x JOIN maple_expense_steps s ON s.expense_id = x.id
				WHERE s.action = 'recorded' AND s.by_user_id = ANY($1)`
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1::bigint[] IS NOT NULL`,
				`DELETE FROM asset_disposals WHERE asset_id IN (` + assets + `)`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT e.id FROM journal_entries e, (` + assets + `) a
					WHERE e.source_type = 'asset_disposal' AND e.source_id = a.id::text OR starts_with(e.idempotency_key, 'depr:asset:' || a.id || ':'))`,
				`DELETE FROM journal_entries e USING (` + assets + `) a
					WHERE e.source_type = 'asset_disposal' AND e.source_id = a.id::text OR starts_with(e.idempotency_key, 'depr:asset:' || a.id || ':')`,
				`DELETE FROM fixed_assets WHERE expense_id IN (SELECT expense_id FROM maple_expense_steps WHERE action = 'recorded' AND by_user_id = ANY($1))`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE source_type = 'asset_capitalisation' AND source_id IN (` + refs + `))`,
				`DELETE FROM journal_entries WHERE source_type = 'asset_capitalisation' AND source_id IN (` + refs + `)`,
				`DELETE FROM wht_ledgers WHERE entry_key IN (` + mine + `)`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key IN (` + mine + `))`,
				`DELETE FROM journal_entries WHERE idempotency_key IN (` + mine + `)`,
				`DELETE FROM maple_expenses WHERE id IN (SELECT expense_id FROM maple_expense_steps WHERE action = 'recorded' AND by_user_id = ANY($1))`,
			} {
				if _, err := tx.Exec(ctx, q, admins); err != nil {
					return err
				}
			}
			return nil
		})
	})
}

func record(t *testing.T, w *testkit.World, admin int64, body map[string]any) map[string]any {
	t.Helper()
	code, got := w.Call(admin, http.MethodPost, expensesPath, body)
	if code != http.StatusCreated {
		t.Fatalf("record %v: %d %v", body, code, got)
	}
	return got
}

func find(t *testing.T, w *testkit.World, admin int64, ref string) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, expensesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	for _, x := range page["expenses"].([]any) {
		if e := x.(map[string]any); e["ref"] == ref {
			return e
		}
	}
	t.Fatalf("%s is not listed", ref)
	return nil
}

func bill(amount int, receipt bool) map[string]any {
	return map[string]any{
		"description": "Cloud hosting", "category": "Cloud & Infra", "vendor": "Test Cloud Ltd", "cost_centre": "Technology",
		"amount_ugx": amount, "due_on": time.Now().AddDate(0, 0, 3).Format(time.DateOnly), "receipt": receipt,
	}
}

func TestOnlyMapleAdminsSeeOrRecordMaplesExpenses(t *testing.T) {
	w := world(t)
	for _, role := range []string{"student", "teacher", "parent"} {
		someone := w.Person(role, "", 0)
		if code, _ := w.Call(someone, http.MethodGet, expensesPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s reads Maple's expenses: %d", role, code)
		}
		if code, _ := w.Call(someone, http.MethodPost, expensesPath, bill(1000, false)); code != http.StatusForbidden {
			t.Errorf("a %s records an expense: %d", role, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, expensesPath, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}

func TestAnAdminRecordsAnExpenseThatNeedsAReceiptFromHalfAMillion(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanUp(t, w, admin)

	if code, got := w.Call(admin, http.MethodPost, expensesPath, bill(500_000, false)); code != http.StatusBadRequest {
		t.Errorf("UGX 500,000 with no receipt: %d %v", code, got)
	}
	for _, bad := range []map[string]any{
		{"vendor": ""}, {"cost_centre": ""}, {"amount_ugx": 0}, {"category": "Snacks"}, {"due_on": "soon"},
	} {
		body := bill(1000, false)
		for k, v := range bad {
			body[k] = v
		}
		if code, _ := w.Call(admin, http.MethodPost, expensesPath, body); code != http.StatusBadRequest {
			t.Errorf("%v: want 400, got %d", bad, code)
		}
	}

	small := record(t, w, admin, bill(499_000, false))
	ref := fmt.Sprint(small["ref"])
	if small["status"] != "pending" || small["approvals_needed"] != float64(1) || small["amount_ugx"] != float64(499_000) {
		t.Errorf("a small bill waits for one approval: %v", small)
	}
	if want := fmt.Sprintf("EXP-%d-", kampalaNow().Year()); len(ref) < len(want) || ref[:len(want)] != want {
		t.Errorf("the bill gets this year's number: %s", ref)
	}
	steps := small["steps"].([]any)
	if len(steps) != 1 || steps[0].(map[string]any)["action"] != "recorded" || steps[0].(map[string]any)["by"] == "" {
		t.Errorf("the trail starts with who recorded it: %v", steps)
	}
	next := record(t, w, admin, bill(2000, false))
	if next["ref"] == ref {
		t.Errorf("each bill gets its own number: %v", next["ref"])
	}

	code, page := w.Call(admin, http.MethodGet, expensesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	payable := page["payable"].(map[string]any)
	if payable["total"].(float64) < 501_000 || payable["due_week"].(float64) < 501_000 {
		t.Errorf("both bills are owed this week: %v", payable)
	}
}

func TestABigBillNeedsTwoOtherAdminsBeforeItIsPaid(t *testing.T) {
	w := world(t)
	recorder, first, second := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	big := record(t, w, recorder, bill(48_000_000, true))
	ref := fmt.Sprint(big["ref"])
	path := expensesPath + ref + "/"
	if big["approvals_needed"] != float64(2) {
		t.Fatalf("a bill above UGX 10,000,000 needs two approvers: %v", big)
	}

	if code, got := w.Call(recorder, http.MethodPost, path+"pay/", nil); code != http.StatusConflict || got["code"] != "not_approved" {
		t.Errorf("paying an unapproved bill: %d %v", code, got)
	}
	if code, got := w.Call(recorder, http.MethodPost, path+"approve/", nil); code != http.StatusConflict || got["code"] != "own_expense" {
		t.Errorf("approving your own bill: %d %v", code, got)
	}
	if code, got := w.Call(first, http.MethodPost, path+"approve/", nil); code != http.StatusOK || got["status"] != "pending" || got["approvals"] != float64(1) {
		t.Errorf("the first of two approvals: %d %v", code, got)
	}
	if code, got := w.Call(first, http.MethodPost, path+"approve/", nil); code != http.StatusConflict || got["code"] != "already_approved" {
		t.Errorf("approving twice: %d %v", code, got)
	}
	if code, got := w.Call(second, http.MethodPost, path+"approve/", nil); code != http.StatusOK || got["status"] != "approved" {
		t.Errorf("the second approval: %d %v", code, got)
	}
	if code, got := w.Call(second, http.MethodPost, path+"approve/", nil); code != http.StatusConflict || got["code"] != "not_pending" {
		t.Errorf("approving an approved bill: %d %v", code, got)
	}
	if code, got := w.Call(first, http.MethodPost, path+"pay/", nil); code != http.StatusOK || got["status"] != "paid" {
		t.Errorf("paying the approved bill: %d %v", code, got)
	}
	if code, got := w.Call(first, http.MethodPost, path+"reject/", map[string]any{"reason": "Too late"}); code != http.StatusConflict || got["code"] != "already_paid" {
		t.Errorf("rejecting a paid bill: %d %v", code, got)
	}

	e := find(t, w, recorder, ref)
	actions := []string{}
	for _, s := range e["steps"].([]any) {
		actions = append(actions, fmt.Sprint(s.(map[string]any)["action"]))
	}
	if fmt.Sprint(actions) != "[recorded approved approved paid]" {
		t.Errorf("the trail from recording to payment: %v", actions)
	}
	if code, _ := w.Call(first, http.MethodPost, expensesPath+"EXP-1999-0001/approve/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown bill: %d", code)
	}
}

func TestARejectedBillGivesItsReasonAndLeavesWhatIsOwed(t *testing.T) {
	w := world(t)
	recorder, other := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	ref := fmt.Sprint(record(t, w, recorder, bill(3000, false))["ref"])
	path := expensesPath + ref + "/reject/"
	if code, _ := w.Call(other, http.MethodPost, path, map[string]any{"reason": "  "}); code != http.StatusBadRequest {
		t.Errorf("rejecting with no reason: %d", code)
	}
	code, got := w.Call(other, http.MethodPost, path, map[string]any{"reason": "Duplicate invoice"})
	if code != http.StatusOK || got["status"] != "rejected" {
		t.Fatalf("reject: %d %v", code, got)
	}
	steps := got["steps"].([]any)
	if last := steps[len(steps)-1].(map[string]any); last["action"] != "rejected" || last["note"] != "Duplicate invoice" {
		t.Errorf("the reason stays on the trail: %v", last)
	}
}

func TestAPaymentKeepsHowTheBillWasPaid(t *testing.T) {
	w := world(t)
	recorder, approver := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	small := record(t, w, recorder, bill(400_000, false))
	path := expensesPath + fmt.Sprint(small["ref"]) + "/"
	if code, got := w.Call(approver, http.MethodPost, path+"approve/", nil); code != http.StatusOK || got["status"] != "approved" {
		t.Fatalf("approving: %d %v", code, got)
	}
	if code, got := w.Call(approver, http.MethodPost, path+"pay/", map[string]any{"method": "By pigeon"}); code != http.StatusBadRequest {
		t.Errorf("an unknown way to pay: %d %v", code, got)
	}
	code, got := w.Call(approver, http.MethodPost, path+"pay/", map[string]any{"method": "Mobile Money"})
	if code != http.StatusOK || got["status"] != "paid" {
		t.Fatalf("paying by Mobile Money: %d %v", code, got)
	}
	steps := got["steps"].([]any)
	if last := steps[len(steps)-1].(map[string]any); last["action"] != "paid" || last["note"] != "Mobile Money" {
		t.Errorf("the payment's step keeps how it was paid: %v", last)
	}
	// The payment reaches Maple's books (phase 27j: profit before tax counts Maple's running costs).
	got2 := entryAmounts(t, w, "expense:"+fmt.Sprint(small["ref"]))
	if got2[ledger.CloudInfraExpense] != 400_000 || got2[ledger.OperatingBank] != -400_000 || len(got2) != 2 {
		t.Errorf("a paid bill is Dr its category's expense, Cr 1000: %v", got2)
	}
}

// Each bill keeps its tax evidence and a treatment a second admin confirms (Edwin, 12 Dec 2026 18:34Z; the audit
// and tax spec, section 6): a payment above UGX 5,000,000 to a supplier without a TIN, an EFRIS-bound supplier's
// bill without its FDN, or a non-deductible treatment is left out of the tax deduction.
func TestABillKeepsItsTaxEvidenceAndTreatment(t *testing.T) {
	w := world(t)
	recorder, reviewer := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	ref := fmt.Sprint(record(t, w, recorder, bill(6_000_000, true))["ref"])
	taxOf := func(e map[string]any) map[string]any { x, _ := e["tax"].(map[string]any); return x }
	_, got := w.Call(recorder, http.MethodGet, expensesPath+ref+"/tax/", nil)
	if tax := taxOf(got); tax["treatment"] != "deductible" || tax["deductible"] != false || tax["reason"] != "no_tin" {
		t.Errorf("UGX 6,000,000 to a supplier without a TIN: %v", tax)
	}
	review := func(who int64, body map[string]any) (int, map[string]any) {
		return w.Call(who, http.MethodPost, expensesPath+ref+"/tax/", body)
	}
	if code, out := review(recorder, map[string]any{"treatment": "deductible", "supplier_tin": "1000123456"}); code != http.StatusConflict || out["code"] != "own_expense" {
		t.Errorf("reviewing your own bill: %d %v", code, out)
	}
	for _, bad := range []map[string]any{{"treatment": "magic"}, {"treatment": "deductible", "supplier_tin": "123"}, {"treatment": "deductible", "efris_fdn": "!"}} {
		if code, out := review(reviewer, bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, out)
		}
	}
	steps := []struct {
		body   map[string]any
		ok     bool
		reason string
	}{
		{map[string]any{"treatment": "deductible", "supplier_tin": "1000123456"}, true, ""},
		{map[string]any{"treatment": "deductible", "supplier_tin": "1000123456", "efris_bound": true}, false, "no_efris"},
		{map[string]any{"treatment": "deductible", "supplier_tin": "1000123456", "efris_bound": true, "efris_fdn": "325000012345"}, true, ""},
		{map[string]any{"treatment": "fines_penalties", "supplier_tin": "1000123456", "efris_bound": true, "efris_fdn": "325000012345", "note": "URA late filing penalty"}, false, "fines_penalties"},
	}
	for _, s := range steps {
		code, out := review(reviewer, s.body)
		tax := taxOf(out)
		if code != http.StatusOK || tax["deductible"] != s.ok || (tax["reason"] != s.reason && !(s.reason == "" && tax["reason"] == nil)) || tax["reviewed_by"] == nil {
			t.Errorf("%v: %d %v", s.body, code, tax)
		}
	}
}
