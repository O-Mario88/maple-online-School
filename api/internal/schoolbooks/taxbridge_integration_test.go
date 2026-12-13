package schoolbooks_test

import (
	"context"
	"net/http"
	"testing"
	"time"
)

// post writes one journal for the test school, dated on day, moving amount from credit to debit.
func post(t *testing.T, s booksSchool, day time.Time, debit, credit string, amount int64) {
	t.Helper()
	_, err := s.Pool.Exec(context.Background(), `WITH j AS (INSERT INTO fin_journals (school_id, kind, reference, memo, created_at)
			VALUES ($1, 'adjustment', 'TEST', 'test', $2) RETURNING id)
		INSERT INTO fin_entries (journal_id, account_id, currency, debit_minor, credit_minor)
		SELECT j.id, a.id, 'UGX', CASE WHEN a.code = $3 THEN $5::bigint ELSE 0 END, CASE WHEN a.code = $4 THEN $5::bigint ELSE 0 END
		FROM j, fin_accounts a WHERE a.school_id = $1 AND a.code IN ($3, $4)`, s.id, day, debit, credit, amount)
	if err != nil {
		t.Fatal(err)
	}
}

// A taxable school's book-to-tax bridge (the school payroll spec, section 4, Tier 2): the year's surplus from its
// books, plus the expenses tax doesn't allow (accounts the Bursar marks as add-backs: depreciation, drawings,
// penalties), less wear and tear on its pools at the dated class rates, is its chargeable income; a company pays 30%,
// half provisionally by month 6 and the balance by month 12. A school exempt by URA's ruling owes no income tax.
func TestASchoolsBookToTaxBridge(t *testing.T) {
	s := setup(t)
	verifiedProfile(t, s)
	for _, a := range []struct{ code, kind string }{{"4100", "income"}, {"5200", "expense"}, {"5800", "expense"}, {"5900", "expense"}, {"1000", "asset"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	in := time.Date(2026, time.September, 10, 9, 0, 0, 0, time.UTC)
	post(t, s, in, "1000", "4100", 200_000_000)
	post(t, s, in, "5200", "1000", 120_000_000)
	post(t, s, in, "5800", "1000", 10_000_000)
	post(t, s, in, "5900", "1000", 2_000_000)
	post(t, s, time.Date(2026, time.March, 1, 9, 0, 0, 0, time.UTC), "1000", "4100", 50_000_000) // the year before

	_, chart := s.Call(s.bursar, http.MethodGet, s.path("accounts/"), nil)
	ids := map[string]float64{}
	for _, a := range chart["accounts"].([]any) {
		m := a.(map[string]any)
		ids[m["code"].(string)] = m["id"].(float64)
	}
	treat := func(code, treatment string) (int, map[string]any) {
		return s.Call(s.bursar, http.MethodPut, s.path("tax/treatments/"), map[string]any{"account_id": ids[code], "treatment": treatment})
	}
	if code, got := treat("5800", "SOMETHING"); code != http.StatusBadRequest {
		t.Errorf("an unknown treatment: %d %v", code, got)
	}
	if code, got := treat("4100", "ADD_BACK"); code != http.StatusBadRequest {
		t.Errorf("adding back income: %d %v", code, got)
	}
	for _, c := range []string{"5800", "5900"} {
		if code, got := treat(c, "ADD_BACK"); code != http.StatusOK {
			t.Fatalf("mark %s: %d %v", c, code, got)
		}
	}
	pools := map[string]any{"fy": 2027, "pools": []map[string]any{
		{"class": 1, "opening_wdv_ugx": 20_000_000, "additions_ugx": 5_000_000},
		{"class": 3, "opening_wdv_ugx": 15_000_000, "additions_ugx": 0},
	}}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax/allowances/"), map[string]any{"fy": 2027, "pools": []map[string]any{{"class": 9, "opening_wdv_ugx": 1}}}); code != http.StatusBadRequest {
		t.Errorf("a class that doesn't exist: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax/allowances/"), pools); code != http.StatusOK {
		t.Fatalf("the wear and tear pools: %d %v", code, got)
	}

	code, b := s.Call(s.head, http.MethodGet, s.path("tax/bridge/?fy=2027"), nil)
	want := map[string]float64{"surplus_ugx": 68_000_000, "add_backs_ugx": 12_000_000, "wear_and_tear_ugx": 13_000_000,
		"chargeable_income_ugx": 67_000_000, "tax_ugx": 20_100_000}
	if code != http.StatusOK {
		t.Fatalf("the bridge: %d %v", code, b)
	}
	for k, v := range want {
		if b[k] != v {
			t.Errorf("%s: %v, want %v", k, b[k], v)
		}
	}
	inst := b["instalments"].([]any)
	if len(inst) != 2 || inst[0].(map[string]any)["due"] != "2026-12-31" || inst[0].(map[string]any)["amount_ugx"] != float64(10_050_000) ||
		inst[1].(map[string]any)["due"] != "2027-06-30" {
		t.Errorf("the instalments: %v", inst)
	}

	exempt := map[string]any{"legal_form": "EXEMPT_ORGANISATION", "tin": "1000123456", "nssf_employer_code": "NS-0042",
		"exemption_ruling_ref": "URA/EX/2026/0042", "exemption_expires_on": "2028-06-30"}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), exempt); code != http.StatusOK {
		t.Fatalf("an exempt profile: %d %v", code, got)
	}
	if code, got := s.Call(s.head, http.MethodPost, s.path("tax-profile/verify/"), nil); code != http.StatusOK {
		t.Fatalf("verify: %d %v", code, got)
	}
	if code, b := s.Call(s.head, http.MethodGet, s.path("tax/bridge/?fy=2027"), nil); code != http.StatusOK || b["tax_ugx"] != float64(0) || b["exempt"] != true {
		t.Errorf("an exempt school: %d %v", code, b)
	}
}
