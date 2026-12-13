package schoolbooks_test

import (
	"bytes"
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// approvedNovember prepares November's run for a support worker and a teacher and has the Head Teacher approve it.
func approvedNovember(t *testing.T, s booksSchool) (string, bool) {
	t.Helper()
	verifiedProfile(t, s)
	payrollChart(t, s, 5_000_000)
	for _, e := range []map[string]any{
		{"full_name": "Grace Atim", "national_id": "CF900112345XYZ", "nssf_number": "NS100200300", "residency": "RESIDENT",
			"base_salary_ugx": 320_000, "payout_channel": "MOBILE_MONEY", "payout_account": "256772000111"},
		{"full_name": "Peter Okello", "national_id": "CM850112345ABC", "tin": "1012345678", "nssf_number": "NS100200301", "residency": "RESIDENT",
			"base_salary_ugx": 850_000, "payout_channel": "BANK", "payout_account": "Stanbic 9030012345678"},
	} {
		if code, got := s.Call(s.bursar, http.MethodPost, s.path("payroll/employees/"), e); code != http.StatusCreated {
			t.Fatalf("add %v: %d %v", e["full_name"], code, got)
		}
	}
	code, run := s.Call(s.bursar, http.MethodPost, s.path("payroll/runs/"), map[string]any{"month": "2026-11"})
	if code != http.StatusCreated {
		t.Fatalf("prepare November: %d %v", code, run)
	}
	runPath := s.path("payroll/runs/" + strconv.FormatInt(testkit.ID(run), 10) + "/")
	remit := map[string]any{"ura_prn": "2260000123456", "nssf_receipt": "NSSF-R-778"}
	draftRefused := false
	if code, got := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", remit); code == http.StatusConflict && got["code"] == "not_approved" {
		draftRefused = true
	}
	if code, got := s.Call(s.head, http.MethodPost, runPath+"approve/", nil); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, got)
	}
	return runPath, draftRefused
}

// The month's returns (the school payroll spec, section 2): URA's PAYE return and NSSF's contribution schedule as
// CSV and a payslip for each employee; then, by the 15th, the remittance with URA's PRN and NSSF's receipt clears
// PAYE and NSSF payable against the statutory reserve (journal 3).
func TestPayrollReturnsPayslipsAndRemittance(t *testing.T) {
	s := setup(t)
	runPath, draftRefused := approvedNovember(t, s)
	if !draftRefused {
		t.Error("remitting a run not yet approved")
	}
	get := func(path string) (int, string) {
		req, _ := http.NewRequest(http.MethodGet, path, nil)
		return s.Raw(s.bursar, req)
	}
	if code, body := get(runPath + "paye-return.csv"); code != http.StatusOK ||
		!strings.Contains(body, "employee,national_id,tin,gross_ugx,lst_ugx,chargeable_ugx,paye_ugx") ||
		!strings.Contains(body, "Peter Okello,CM850112345ABC,1012345678,850000,0,850000,143250") ||
		!strings.Contains(body, "Grace Atim,CF900112345XYZ,,320000,0,320000,0") {
		t.Errorf("the PAYE return: %d %s", code, body)
	}
	if code, body := get(runPath + "nssf-schedule.csv"); code != http.StatusOK ||
		!strings.Contains(body, "Grace Atim,NS100200300,320000,16000,32000,48000") ||
		!strings.Contains(body, "Peter Okello,NS100200301,850000,42500,85000,127500") {
		t.Errorf("the NSSF schedule: %d %s", code, body)
	}
	if code, body := get(runPath + "payslips.pdf"); code != http.StatusOK || !strings.HasPrefix(body, "%PDF") ||
		bytes.Count([]byte(body), []byte("/Type /Page ")) != 2 {
		t.Errorf("the payslips: %d, %d pages", code, bytes.Count([]byte(body), []byte("/Type /Page ")))
	}

	if code, got := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", map[string]any{"ura_prn": "", "nssf_receipt": "NSSF-R-778"}); code != http.StatusBadRequest {
		t.Errorf("a remittance without URA's PRN: %d %v", code, got)
	}
	code, run := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", map[string]any{"ura_prn": "2260000123456", "nssf_receipt": "NSSF-R-778"})
	if code != http.StatusOK || run["remittance"] == nil || run["remittance"].(map[string]any)["ura_prn"] != "2260000123456" {
		t.Fatalf("remit: %d %v", code, run)
	}
	if code, got := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", map[string]any{"ura_prn": "2260000123457", "nssf_receipt": "NSSF-R-779"}); code != http.StatusConflict {
		t.Errorf("remitting twice: %d %v", code, got)
	}
	_, chart := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	for _, a := range chart["accounts"].([]any) {
		m := a.(map[string]any)
		switch m["code"] {
		case "2320", "2330", "1008":
			if m["balance_minor"] != float64(0) {
				t.Errorf("account %s after remittance: %v", m["code"], m["balance_minor"])
			}
		}
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE payroll_remittances SET ura_prn = 'x'`); err == nil {
		t.Error("a remittance changed")
	}
}
