package schoolbooks_test

import (
	"net/http"
	"testing"
)

// A school is its own employer and taxpayer (the school payroll spec, section 1): the Bursar records its tax profile,
// the Head Teacher verifies it, and only then does payroll work out pay, by the effective-dated PAYE bands, NSSF rates
// and Local Service Tax scale (section 2's worked case).
func TestASchoolsTaxProfileIsVerifiedBeforePayrollWorksOutPay(t *testing.T) {
	s := setup(t)
	profile := map[string]any{"legal_form": "COMPANY", "tin": "1000123456", "nssf_employer_code": "NS-0042", "lst_month": 0}
	preview := s.path("payroll/preview/?gross_ugx=1500000&month=2026-08&residency=RESIDENT")

	if code, got := s.Call(s.bursar, http.MethodGet, preview, nil); code != http.StatusConflict || got["code"] != "profile_unverified" {
		t.Errorf("payroll before a tax profile: %d %v", code, got)
	}
	exempt := map[string]any{"legal_form": "EXEMPT_ORGANISATION", "tin": "1000123456", "nssf_employer_code": "NS-0042"}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), exempt); code != http.StatusBadRequest {
		t.Errorf("an exemption without URA's ruling: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), map[string]any{"legal_form": "COMPANY", "tin": "123", "nssf_employer_code": "NS-0042"}); code != http.StatusBadRequest {
		t.Errorf("a TIN that isn't 10 digits: %d %v", code, got)
	}
	code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), profile)
	if code != http.StatusOK || got["verified"] != false || got["tin"] != "1000123456" {
		t.Fatalf("recording the profile: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodPost, s.path("tax-profile/verify/"), nil); code != http.StatusForbidden {
		t.Errorf("the Bursar verifying: %d %v", code, got)
	}
	if code, got := s.Call(s.outsider, http.MethodGet, s.path("tax-profile/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head: %d %v", code, got)
	}
	if code, got := s.Call(s.head, http.MethodPost, s.path("tax-profile/verify/"), nil); code != http.StatusOK || got["verified"] != true {
		t.Fatalf("the Head Teacher verifying: %d %v", code, got)
	}

	code, line := s.Call(s.bursar, http.MethodGet, preview, nil)
	if code != http.StatusOK || line["lst_ugx"] != float64(25_000) || line["paye_ugx"] != float64(330_750) || line["net_ugx"] != float64(1_069_250) ||
		line["employer_nssf_ugx"] != float64(150_000) {
		t.Errorf("an August bursar: %d %v", code, line)
	}
	if code, line := s.Call(s.bursar, http.MethodGet, s.path("payroll/preview/?gross_ugx=850000&month=2026-11&residency=RESIDENT"), nil); code != http.StatusOK ||
		line["lst_ugx"] != float64(0) || line["paye_ugx"] != float64(143_250) || line["net_ugx"] != float64(664_250) {
		t.Errorf("a November teacher: %d %v", code, line)
	}
	if code, got := s.Call(s.bursar, http.MethodGet, s.path("payroll/preview/?gross_ugx=850000&month=2026-11&residency=NON_RESIDENT"), nil); code != http.StatusConflict || got["code"] != "no_schedule" {
		t.Errorf("a non-resident before the schedule is confirmed: %d %v", code, got)
	}
	if code, got := s.Call(s.bursar, http.MethodGet, s.path("payroll/preview/?gross_ugx=850000&month=2026-05&residency=RESIDENT"), nil); code != http.StatusConflict || got["code"] != "no_schedule" {
		t.Errorf("a month before the seeded bands: %d %v", code, got)
	}

	profile["lst_month"] = 3
	if code, got := s.Call(s.bursar, http.MethodPut, s.path("tax-profile/"), profile); code != http.StatusOK || got["verified"] != false {
		t.Errorf("a changed profile needs verifying again: %d %v", code, got)
	}
}
