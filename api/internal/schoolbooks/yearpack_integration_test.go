package schoolbooks_test

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

// The school's year-end pack for its ICPAU audit firm (the school payroll spec, section 4, Tier 3): the trial balance
// at 30 June, the 12-month PAYE and NSSF reconciliation to every PRN and NSSF receipt, the wear and tear pools and the
// book-to-tax bridge, with a manifest of each file's SHA-256.
func TestTheSchoolsYearEndPack(t *testing.T) {
	s := setup(t)
	runPath, _ := approvedNovember(t, s)
	if code, got := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", map[string]any{"ura_prn": "2260000123456", "nssf_receipt": "NSSF-R-778"}); code != http.StatusOK {
		t.Fatalf("remit: %d %v", code, got)
	}
	req, _ := http.NewRequest(http.MethodGet, s.path("tax/year-pack.zip?fy=2027"), nil)
	if code, _ := s.Raw(s.teacher, req); code != http.StatusForbidden {
		t.Errorf("a subject teacher: %d", code)
	}
	req, _ = http.NewRequest(http.MethodGet, s.path("tax/year-pack.zip?fy=2027"), nil)
	code, body := s.Raw(s.head, req)
	if code != http.StatusOK {
		t.Fatalf("the pack: %d %s", code, body)
	}
	zr, err := zip.NewReader(bytes.NewReader([]byte(body)), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{}
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(rc)
		rc.Close()
		files[f.Name] = string(data)
	}
	var manifest struct {
		Files map[string]string `json:"files"`
	}
	if err := json.Unmarshal([]byte(files["manifest.json"]), &manifest); err != nil {
		t.Fatalf("the manifest: %v", err)
	}
	for _, name := range []string{"trial_balance.csv", "paye_nssf_reconciliation.csv", "wear_and_tear.csv", "tax_bridge.json"} {
		sum := sha256.Sum256([]byte(files[name]))
		if manifest.Files[name] != hex.EncodeToString(sum[:]) {
			t.Errorf("%s isn't in the manifest as it is", name)
		}
	}
	if rec := files["paye_nssf_reconciliation.csv"]; !strings.Contains(rec, "2026-11,143250,58500,117000,0,2260000123456,NSSF-R-778,REMITTED") {
		t.Errorf("the reconciliation: %s", rec)
	}
	if tb := files["trial_balance.csv"]; !strings.Contains(tb, "5200,5200,expense,1170000,0") || !strings.Contains(tb, "1008,1008,asset,0,0") {
		t.Errorf("the trial balance: %s", tb)
	}
	if !strings.Contains(files["tax_bridge.json"], `"surplus_ugx":-1287000`) {
		t.Errorf("the bridge: %s", files["tax_bridge.json"])
	}
}
