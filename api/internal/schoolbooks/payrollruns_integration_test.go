package schoolbooks_test

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// verifiedProfile records the school's tax profile as the Bursar and verifies it as the Head Teacher.
func verifiedProfile(t *testing.T, s booksSchool) {
	t.Helper()
	profile := map[string]any{"legal_form": "COMPANY", "tin": "1000123456", "nssf_employer_code": "NS-0042"}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), profile); code != http.StatusOK {
		t.Fatalf("record the profile: %d %v", code, got)
	}
	if code, got := s.Call(s.head, http.MethodPost, s.path("tax-profile/verify/"), nil); code != http.StatusOK {
		t.Fatalf("verify the profile: %d %v", code, got)
	}
}

// payrollChart adds the accounts payroll posts to (the spec's 5200, 5210, 2150, 2320, 2330, 1008 and the operating
// bank 1000) and marks each with its payroll role.
func payrollChart(t *testing.T, s booksSchool, bank int64) {
	t.Helper()
	for _, a := range []struct {
		code, kind, role string
		opening          int64
	}{
		{"5200", "expense", "salaries_expense", 0}, {"5210", "expense", "employer_nssf_expense", 0},
		{"2150", "liability", "net_salaries_payable", 0}, {"2320", "liability", "paye_payable", 0},
		{"2330", "liability", "nssf_payable", 0}, {"1008", "asset", "statutory_reserve", 0}, {"1000", "asset", "bank", bank},
	} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main", "opening_minor": a.opening}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
		if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET role = $3 WHERE school_id = $1 AND code = $2`, s.id, a.code, a.role); err != nil {
			t.Fatal(err)
		}
	}
}

// Payroll pays staff only their net (the school payroll spec, section 2): the Bursar prepares the month's run from
// the staff register, someone else approves it once every employee has an NSSF number (and a TIN when PAYE is due)
// and the operating bank covers it, and approval posts the accrual and the payday split together, ring-fencing PAYE
// and both shares of NSSF in the statutory reserve. The run is then fixed, and its disbursement file carries net pay.
func TestPayrollPaysNetAndRingFencesTheStatutoryMoney(t *testing.T) {
	s := setup(t)
	verifiedProfile(t, s)
	payrollChart(t, s, 1_000_000)

	support := map[string]any{"full_name": "Grace Atim", "national_id": "CF900112345XYZ", "nssf_number": "NS100200300", "residency": "RESIDENT",
		"base_salary_ugx": 320_000, "payout_channel": "MOBILE_MONEY", "payout_account": "256772000111"}
	teacher := map[string]any{"full_name": "Peter Okello", "national_id": "CM850112345ABC", "tin": "1012345678", "residency": "RESIDENT",
		"base_salary_ugx": 850_000, "payout_channel": "BANK", "payout_account": "Stanbic 9030012345678"}
	if code, got := s.Call(s.teacher, http.MethodPost, s.path("payroll/employees/"), support); code != http.StatusForbidden {
		t.Errorf("a subject teacher adding staff: %d %v", code, got)
	}
	code, emp := s.Call(s.bursar, http.MethodPost, s.path("payroll/employees/"), support)
	if code != http.StatusCreated {
		t.Fatalf("add the support staff: %d %v", code, emp)
	}
	code, emp = s.Call(s.bursar, http.MethodPost, s.path("payroll/employees/"), teacher)
	if code != http.StatusCreated {
		t.Fatalf("add the teacher: %d %v", code, emp)
	}
	teacherPath := s.path("payroll/employees/" + strconv.FormatInt(testkit.ID(emp), 10) + "/")
	if code, got := s.Call(s.bursar, http.MethodPost, s.path("payroll/employees/"), support); code != http.StatusConflict || got["code"] != "duplicate" {
		t.Errorf("the same national ID twice: %d %v", code, got)
	}

	code, run := s.Call(s.bursar, http.MethodPost, s.path("payroll/runs/"), map[string]any{"month": "2026-11"})
	if code != http.StatusCreated || run["status"] != "DRAFT" || run["gross_ugx"] != float64(1_170_000) || run["paye_ugx"] != float64(143_250) ||
		run["net_ugx"] != float64(968_250) || run["statutory_ugx"] != float64(318_750) || len(run["lines"].([]any)) != 2 {
		t.Fatalf("prepare November: %d %v", code, run)
	}
	runPath := s.path("payroll/runs/" + strconv.FormatInt(testkit.ID(run), 10) + "/")
	if code, got := s.Call(s.bursar, http.MethodPost, s.path("payroll/runs/"), map[string]any{"month": "2026-11"}); code != http.StatusConflict {
		t.Errorf("a second November run: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodPost, runPath+"approve/", nil); code != http.StatusForbidden {
		t.Errorf("the Bursar approving the run they prepared: %d %v", code, got)
	}
	if code, got := s.Call(s.head, http.MethodPost, runPath+"approve/", nil); code != http.StatusConflict || got["code"] != "missing_nssf" ||
		!strings.Contains(got["detail"].(string), "Peter Okello") {
		t.Errorf("a teacher with no NSSF number: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodPatch, teacherPath, map[string]any{"nssf_number": "NS100200301"}); code != http.StatusOK {
		t.Fatalf("add the NSSF number: %d %v", code, got)
	}
	if code, got := s.Call(s.head, http.MethodPost, runPath+"approve/", nil); code != http.StatusConflict || got["code"] != "insufficient_funds" {
		t.Errorf("a bank that can't cover net pay and the ring-fence: %d %v", code, got)
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET opening_minor = 5000000 WHERE school_id = $1 AND code = '1000'`, s.id); err != nil {
		t.Fatal(err)
	}
	code, run = s.Call(s.head, http.MethodPost, runPath+"approve/", nil)
	if code != http.StatusOK || run["status"] != "APPROVED" {
		t.Fatalf("approve: %d %v", code, run)
	}
	if code, got := s.Call(s.head, http.MethodPost, runPath+"approve/", nil); code != http.StatusConflict {
		t.Errorf("approving twice: %d %v", code, got)
	}

	_, chart := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	balances := map[string]float64{}
	for _, a := range chart["accounts"].([]any) {
		m := a.(map[string]any)
		balances[m["code"].(string)] = m["balance_minor"].(float64)
	}
	for acct, want := range map[string]float64{"5200": 1_170_000, "5210": 117_000, "2150": 0, "2320": 143_250, "2330": 175_500, "1008": 318_750, "1000": 5_000_000 - 1_287_000} {
		if balances[acct] != want {
			t.Errorf("account %s: %v, want %v", acct, balances[acct], want)
		}
	}

	if _, err := s.Pool.Exec(context.Background(), `UPDATE payroll_lines SET net_ugx = gross_ugx WHERE run_id = $1`, testkit.ID(run)); err == nil {
		t.Error("an approved run's lines changed")
	}
	req, _ := http.NewRequest(http.MethodGet, runPath+"disbursement.csv", nil)
	status, body := s.Raw(s.bursar, req)
	if status != http.StatusOK || !strings.Contains(body, "Grace Atim,MOBILE_MONEY,256772000111,304000") ||
		!strings.Contains(body, "Peter Okello,BANK,Stanbic 9030012345678,664250") || strings.Contains(body, "850000") {
		t.Errorf("the disbursement file: %d %s", status, body)
	}
}
