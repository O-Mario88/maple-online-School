package books_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Maple's admins record URA's tax holiday letter for a fiscal year and a second admin verifies it (the audit and tax
// spec, section 3 Tier 2; Edwin, 13 Dec 2026); the year's corporate tax then shows 0% under that reference.
func TestATaxHolidayIsRecordedAndVerifiedByTwoAdmins(t *testing.T) {
	w := world(t)
	recorder, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	fy := "FY2398-99" // a year no other test books into
	t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			_, err := tx.Exec(ctx, `DELETE FROM cit_tax_holidays WHERE fiscal_year = $1`, fy)
			return err
		})
	})
	path := "/api/v1/command/corporate-tax/holiday/"
	letter := map[string]any{"fiscal_year": fy, "reference": "URA/DT/2398/0001", "letter_uri": "file://archive/ura-holiday.pdf",
		"letter_sha256": strings.Repeat("d", 64)}
	if code, out := w.Call(recorder, http.MethodPost, path, map[string]any{"fiscal_year": fy}); code != http.StatusBadRequest {
		t.Errorf("a letter without its evidence: %d %v", code, out)
	}
	if code, out := w.Call(recorder, http.MethodPost, path, letter); code != http.StatusCreated {
		t.Fatalf("recording the letter: %d %v", code, out)
	}
	if code, out := w.Call(recorder, http.MethodPost, path, letter); code != http.StatusConflict {
		t.Errorf("recording it twice: %d %v", code, out)
	}
	if code, out := w.Call(recorder, http.MethodPost, path+"verify/", map[string]any{"fiscal_year": fy}); code != http.StatusConflict || out["code"] != "own_request" {
		t.Errorf("verifying your own letter: %d %v", code, out)
	}
	code, out := w.Call(checker, http.MethodPost, path+"verify/", map[string]any{"fiscal_year": fy})
	if code != http.StatusOK {
		t.Fatalf("verifying: %d %v", code, out)
	}
	code, out = w.Call(checker, http.MethodGet, "/api/v1/command/corporate-tax/?fy="+fy, nil)
	p, _ := out["provision"].(map[string]any)
	h, _ := out["holiday"].(map[string]any)
	if code != http.StatusOK || p["rate_bp"] != float64(0) || p["tax_holiday"] != "URA/DT/2398/0001" || h == nil || h["verified_by"] == nil {
		t.Errorf("the year under its holiday: %d %v", code, out)
	}
	if ledger.CorporateTaxRateBP != 3000 {
		t.Errorf("other years stay at 30%%: %d", ledger.CorporateTaxRateBP)
	}
	if code, out := w.Call(w.Person("teacher", "", 0), http.MethodPost, path, letter); code != http.StatusForbidden {
		t.Errorf("a teacher records a tax holiday: %d %v", code, out)
	}
}
