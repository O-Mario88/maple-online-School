package books_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"sync/atomic"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const payrollPath = "/api/v1/command/payroll/"

// testPeriods are months far in the future, so a test's runs never meet Maple's own.
const testPeriodsFrom = "2090-01-01"

// staffRefs numbers the staff tests add, so no two of a run share a reference. It starts anywhere, clear of a row an
// interrupted run left behind.
var staffRefs = func() *atomic.Int64 {
	n := new(atomic.Int64)
	n.Store(rand.Int64N(1000))
	return n
}()

// staffer adds one of Maple's staff for the test and removes them, and the test's runs, when it ends.
func staffer(t *testing.T, w *testkit.World, name, employment string, gross int64) string {
	t.Helper()
	ref := fmt.Sprintf("MPL-%04d", 9000+staffRefs.Add(1)%1000)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_staff (ref, name, department, employment, gross_ugx) VALUES ($1, $2, 'Finance', $3, $4)`,
		ref, name, employment, gross); err != nil {
		t.Fatalf("add %s: %v", name, err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_payroll_runs WHERE period >= $1`, testPeriodsFrom)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_staff WHERE ref = $1`, ref)
	})
	return ref
}

func payroll(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, payrollPath, nil)
	if code != http.StatusOK {
		t.Fatalf("payroll: %d %v", code, page)
	}
	return page
}

func person(t *testing.T, page map[string]any, ref string) map[string]any {
	t.Helper()
	for _, x := range page["staff"].([]any) {
		if p := x.(map[string]any); p["ref"] == ref {
			return p
		}
	}
	t.Fatalf("%s is not on the payroll", ref)
	return nil
}

func run(t *testing.T, page map[string]any, period string) map[string]any {
	t.Helper()
	for _, x := range page["runs"].([]any) {
		if r := x.(map[string]any); r["period"] == period {
			return r
		}
	}
	t.Fatalf("no run for %s", period)
	return nil
}

func TestOnlyMapleAdminsSeeOrChangeMaplesPayroll(t *testing.T) {
	w := world(t)
	ref := staffer(t, w, "Test Payee", "permanent", 1_000_000)
	for _, role := range []string{"student", "teacher", "parent"} {
		someone := w.Person(role, "", 0)
		if code, _ := w.Call(someone, http.MethodGet, payrollPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s reads Maple's payroll: %d", role, code)
		}
		body := map[string]any{"gross_ugx": 2_000_000, "effective_on": "2090-01-01", "reason": "Raise"}
		if code, _ := w.Call(someone, http.MethodPost, payrollPath+"staff/"+ref+"/salary/", body); code != http.StatusForbidden {
			t.Errorf("a %s changes a salary: %d", role, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, payrollPath, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}

func TestPayslipsFollowUgandasRules(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	permanent := staffer(t, w, "Test Permanent", "permanent", 12_500_000)
	contract := staffer(t, w, "Test Contract", "contract", 7_500_000)
	page := payroll(t, w, admin)

	// PAYE: 25,000 + 30% above 410,000, and 10% more above 10,000,000; NSSF 5% + 10%; benefits 8%.
	want := map[string]float64{"gross": 12_500_000, "paye": 3_902_000, "nssf_employee": 625_000, "wht": 0, "deductions": 4_527_000,
		"net": 7_973_000, "nssf_employer": 1_250_000, "benefits": 1_000_000, "cost": 14_750_000}
	slip := person(t, page, permanent)["payslip"].(map[string]any)
	for k, v := range want {
		if slip[k] != v {
			t.Errorf("permanent %s: %v, want %v", k, slip[k], v)
		}
	}
	// A contract pays 6% withholding tax and no PAYE, NSSF or benefits.
	slip = person(t, page, contract)["payslip"].(map[string]any)
	if slip["wht"] != 450_000.0 || slip["paye"] != 0.0 || slip["net"] != 7_050_000.0 || slip["cost"] != 7_500_000.0 {
		t.Errorf("contract payslip: %v", slip)
	}
}

func TestASalaryChangeIsKeptAndABigRiseNeedsApproval(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	ref := staffer(t, w, "Test Raise", "permanent", 10_000_000)
	path := payrollPath + "staff/" + ref + "/salary/"

	if code, got := w.Call(admin, http.MethodPost, path, map[string]any{"gross_ugx": 11_000_000, "effective_on": "2090-02-01", "reason": ""}); code != http.StatusBadRequest {
		t.Errorf("no reason: %d %v", code, got)
	}
	big := map[string]any{"gross_ugx": 12_500_000, "effective_on": "2090-02-01", "reason": "Promotion to Lead Engineer"}
	if code, got := w.Call(admin, http.MethodPost, path, big); code != http.StatusConflict || got["code"] != "needs_approval" {
		t.Errorf("a 25%% rise without approval: %d %v", code, got)
	}
	big["approved_by"] = "Esther Achieng (CEO)"
	if code, got := w.Call(admin, http.MethodPost, path, big); code != http.StatusOK {
		t.Fatalf("an approved rise: %d %v", code, got)
	}
	p := person(t, payroll(t, w, admin), ref)
	history := p["history"].([]any)
	last := history[len(history)-1].(map[string]any)
	if p["gross_ugx"] != 12_500_000.0 || last["reason"] != "Promotion to Lead Engineer" || last["approved_by"] != "Esther Achieng (CEO)" || last["effective_on"] != "2090-02-01" {
		t.Errorf("the change and its history: %v", p)
	}
}

func TestARunIsSubmittedThenApprovedByTwoOthersThenPaid(t *testing.T) {
	w := world(t)
	preparer, first, second := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("admin", "", 0)
	ref := staffer(t, w, "Test Run", "permanent", 5_000_000)
	act := func(who int64, period, step string, body any) (int, map[string]any) {
		return w.Call(who, http.MethodPost, payrollPath+"runs/"+period+"/"+step+"/", body)
	}

	if code, got := w.Call(preparer, http.MethodPost, payrollPath+"runs/", map[string]any{"period": "2090-03"}); code != http.StatusCreated || got["status"] != "draft" {
		t.Fatalf("a draft run: %d %v", code, got)
	}
	if code, _ := w.Call(preparer, http.MethodPost, payrollPath+"runs/", map[string]any{"period": "2090-03"}); code != http.StatusConflict {
		t.Errorf("a second run for the month: %d", code)
	}
	if code, got := act(first, "2090-03", "approve", nil); code != http.StatusConflict || got["code"] != "not_submitted" {
		t.Errorf("approving a draft: %d %v", code, got)
	}
	if code, got := act(preparer, "2090-03", "submit", map[string]any{"variance_reviewed": false}); code != http.StatusOK || got["status"] != "pending" {
		t.Fatalf("submitting: %d %v", code, got)
	}
	if code, got := act(preparer, "2090-03", "approve", nil); code != http.StatusConflict || got["code"] != "own_run" {
		t.Errorf("the preparer approves: %d %v", code, got)
	}
	if code, got := act(first, "2090-03", "approve", nil); code != http.StatusOK || got["status"] != "pending" {
		t.Errorf("one approval: %d %v", code, got)
	}
	if code, got := act(first, "2090-03", "approve", nil); code != http.StatusConflict || got["code"] != "already_approved" {
		t.Errorf("the same approver twice: %d %v", code, got)
	}
	if code, _ := act(first, "2090-03", "pay", nil); code != http.StatusConflict {
		t.Errorf("paying before two approvals: %d", code)
	}
	if code, got := act(second, "2090-03", "approve", nil); code != http.StatusOK || got["status"] != "approved" || len(got["approvals"].([]any)) != 2 {
		t.Errorf("two approvals: %d %v", code, got)
	}
	if code, got := act(second, "2090-03", "pay", nil); code != http.StatusOK || got["status"] != "paid" {
		t.Errorf("paying: %d %v", code, got)
	}

	// The paid run keeps the pay it was submitted with, and a change above 10% since then must be reviewed.
	w.Call(preparer, http.MethodPost, payrollPath+"staff/"+ref+"/salary/", map[string]any{"gross_ugx": 5_750_000, "effective_on": "2090-04-01", "reason": "Annual review"})
	page := payroll(t, w, preparer)
	if r := run(t, page, "2090-03"); r["totals"].(map[string]any)["gross"].(float64) < 5_000_000 || r["prepared_by"] == "" {
		t.Errorf("the paid run: %v", r)
	}
	if p := person(t, page, ref); p["previous_gross_ugx"] != 5_000_000.0 || p["change_pct"] != 15.0 {
		t.Errorf("the change on the last run: %v", p)
	}
	w.Call(preparer, http.MethodPost, payrollPath+"runs/", map[string]any{"period": "2090-04"})
	if code, got := act(preparer, "2090-04", "submit", map[string]any{"variance_reviewed": false}); code != http.StatusConflict || got["code"] != "variance_not_reviewed" {
		t.Errorf("submitting without reviewing the change: %d %v", code, got)
	}
	if code, _ := act(preparer, "2090-04", "submit", map[string]any{"variance_reviewed": true}); code != http.StatusOK {
		t.Errorf("submitting after review: %d", code)
	}
}
