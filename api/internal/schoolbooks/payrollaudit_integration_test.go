package schoolbooks_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// findings answers the school payroll audit's findings by code.
func findings(t *testing.T, s booksSchool, asOf string) (map[string]map[string]any, bool) {
	t.Helper()
	code, got := s.Call(s.head, http.MethodGet, s.path("payroll/audit/?as_of="+asOf), nil)
	if code != http.StatusOK {
		t.Fatalf("the payroll audit: %d %v", code, got)
	}
	out := map[string]map[string]any{}
	for _, f := range got["findings"].([]any) {
		m := f.(map[string]any)
		out[m["code"].(string)] = m
	}
	return out, got["blocks_payday"] == true
}

// The school's Tier 1 payroll audit (the school payroll spec, section 4): P1 for staff without an NSSF number, or a
// TIN when PAYE is due, for a statutory reserve short of the PAYE, NSSF and LST not yet remitted, and for a remittance
// past the 15th; P2 for a payout account shared between staff and a pay rise above 20%. A reserve shortfall also
// stops the next payroll being approved.
func TestSchoolPayrollAuditFindsWhatBlocksPayday(t *testing.T) {
	s := setup(t)
	novPath, _ := approvedNovember(t, s)
	if found, blocks := findings(t, s, "2026-12-13"); len(found) != 0 || blocks {
		t.Errorf("a clean November: %v %v", found, blocks)
	}
	if found, blocks := findings(t, s, "2026-12-16"); found["REMITTANCE_OVERDUE"]["severity"] != "P1" || !blocks {
		t.Errorf("November's PAYE and NSSF unpaid after the 15th: %v %v", found, blocks)
	}

	code, staff := s.Call(s.head, http.MethodGet, s.path("payroll/employees/"), nil)
	if code != http.StatusOK {
		t.Fatalf("the register: %d %v", code, staff)
	}
	var peter string
	for _, e := range staff["employees"].([]any) {
		if m := e.(map[string]any); m["full_name"] == "Peter Okello" {
			peter = s.path("payroll/employees/" + strconv.FormatInt(testkit.ID(m), 10) + "/")
		}
	}
	if code, got := s.Call(s.bursar, http.MethodPatch, peter, map[string]any{"base_salary_ugx": 1_100_000}); code != http.StatusOK {
		t.Fatalf("Peter's rise: %d %v", code, got)
	}
	code, dec := s.Call(s.bursar, http.MethodPost, s.path("payroll/runs/"), map[string]any{"month": "2026-12"})
	if code != http.StatusCreated {
		t.Fatalf("prepare December: %d %v", code, dec)
	}
	if code, got := s.Call(s.head, http.MethodPost, s.path("payroll/runs/"+strconv.FormatInt(testkit.ID(dec), 10)+"/approve/"), nil); code != http.StatusOK {
		t.Fatalf("approve December: %d %v", code, got)
	}
	// The audit counts runs approved by its own day, so both are approved before it whenever the test runs.
	if _, err := s.Pool.Exec(context.Background(), `UPDATE payroll_runs SET approved_at = '2026-12-14T09:00:00Z' WHERE school_id = $1`, s.id); err != nil {
		t.Fatal(err)
	}
	if code, got := s.Call(s.bursar, http.MethodPost, novPath+"remittance/", map[string]any{"ura_prn": "2260000123456", "nssf_receipt": "NSSF-R-778"}); code != http.StatusOK {
		t.Fatalf("remit November: %d %v", code, got)
	}

	shadow := map[string]any{"full_name": "Ghost Worker", "national_id": "CM770112345QQQ", "residency": "RESIDENT", "base_salary_ugx": 600_000,
		"payout_channel": "MOBILE_MONEY", "payout_account": "256772000111"}
	code, ghost := s.Call(s.bursar, http.MethodPost, s.path("payroll/employees/"), shadow)
	if code != http.StatusCreated {
		t.Fatalf("add the ghost: %d %v", code, ghost)
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET opening_minor = -100000 WHERE school_id = $1 AND code = '1008'`, s.id); err != nil {
		t.Fatal(err)
	}
	found, blocks := findings(t, s, "2026-12-20")
	for code, want := range map[string]string{"MISSING_NSSF": "P1", "MISSING_TIN": "P1", "RESERVE_SHORTFALL": "P1", "DUPLICATE_PAYOUT": "P2", "PAY_RISE": "P2"} {
		if found[code]["severity"] != want {
			t.Errorf("%s: %v", code, found[code])
		}
	}
	if found["RESERVE_SHORTFALL"]["variance_ugx"] != float64(100_000) || found["REMITTANCE_OVERDUE"] != nil || !blocks {
		t.Errorf("the reserve 100,000 short, November remitted: %v %v", found, blocks)
	}

	if code, got := s.Call(s.bursar, http.MethodPatch, s.path("payroll/employees/"+strconv.FormatInt(testkit.ID(ghost), 10)+"/"), map[string]any{"active": false}); code != http.StatusOK {
		t.Fatalf("take the ghost off: %d %v", code, got)
	}
	code, jan := s.Call(s.bursar, http.MethodPost, s.path("payroll/runs/"), map[string]any{"month": "2027-01"})
	if code != http.StatusCreated {
		t.Fatalf("prepare January: %d %v", code, jan)
	}
	if code, got := s.Call(s.head, http.MethodPost, s.path("payroll/runs/"+strconv.FormatInt(testkit.ID(jan), 10)+"/approve/"), nil); code != http.StatusConflict || got["code"] != "reserve_shortfall" {
		t.Errorf("approving January while the reserve is short: %d %v", code, got)
	}
}
