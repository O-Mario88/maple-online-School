package books_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The external audit firm reads one fiscal year's books, read-only, once two admins have granted it (the audit and
// tax spec, Tier 3): a balanced trial balance and the general ledger as CSV, every read logged; an admin can't be
// the auditor, and a revoked or other year's grant reads nothing.
func TestTheExternalAuditorReadsOneYearOnceTwoAdminsGrantIt(t *testing.T) {
	w := world(t)
	maker, checker, auditor := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("parent", "", 0)
	start := time.Date(1100+rand.IntN(800), time.July, 1, 0, 0, 0, 0, time.UTC)
	fy := ledger.FiscalYear(start)
	sale := "auditor-test-sale:" + fy
	ctx := context.Background()
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> ''`,
				`DELETE FROM external_auditor_reads WHERE grant_id IN (SELECT id FROM external_auditor_grants WHERE proposed_by IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')) AND $1 <> ''`,
				`DELETE FROM external_auditor_grants WHERE proposed_by IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test') AND $1 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`,
				`DELETE FROM journal_entries WHERE idempotency_key = $1`,
			} {
				if _, err := tx.Exec(ctx, q, sale); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("cleaning up: %v", err)
		}
	})
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.Post(ctx, tx, ledger.Entry{Key: sale, Stream: ledger.B2CMarketplace, Date: start.AddDate(0, 2, 0),
			Lines: []ledger.Line{{Account: ledger.OperatingBank, Debit: 1_000_000}, {Account: ledger.B2CRevenue, Credit: 1_000_000}}})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	email := func(id int64) string {
		var e string
		if err := w.Pool.QueryRow(ctx, `SELECT email FROM accounts_user WHERE id = $1`, id).Scan(&e); err != nil {
			t.Fatal(err)
		}
		return e
	}
	grant := func(who int64) map[string]any {
		return map[string]any{"email": email(who), "firm": "Test & Co, Certified Public Accountants", "fiscal_year": fy,
			"expires_on": time.Now().AddDate(0, 3, 0).Format(time.DateOnly)}
	}
	read := func(path string) int {
		code, _ := w.Call(auditor, http.MethodGet, "/api/v1/audit/"+fy+"/"+path, nil)
		return code
	}
	if code, got := w.Call(maker, http.MethodPost, yearEndPath+"auditors/", grant(checker)); code != http.StatusConflict || got["code"] != "not_independent" {
		t.Errorf("an admin as the auditor: %d %v", code, got)
	}
	code, got := w.Call(maker, http.MethodPost, yearEndPath+"auditors/", grant(auditor))
	if code != http.StatusCreated || got["status"] != "Proposed" {
		t.Fatalf("proposing the grant: %d %v", code, got)
	}
	if read("trial-balance/") != http.StatusForbidden {
		t.Error("the auditor read before the grant was approved")
	}
	path := fmt.Sprintf("%sauditors/%v/", yearEndPath, got["id"])
	if code, own := w.Call(maker, http.MethodPost, path+"approve/", nil); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("approving your own grant: %d %v", code, own)
	}
	if code, got := w.Call(checker, http.MethodPost, path+"approve/", nil); code != http.StatusOK || got["status"] != "Active" {
		t.Fatalf("approving the grant: %d %v", code, got)
	}
	code, tb := w.Call(auditor, http.MethodGet, "/api/v1/audit/"+fy+"/trial-balance/", nil)
	if code != http.StatusOK || tb["debits"] != tb["credits"] || tb["debits"] == float64(0) {
		t.Fatalf("the trial balance: %d %v", code, tb)
	}
	code, body := w.Raw(auditor, httptest.NewRequest(http.MethodGet, "/api/v1/audit/"+fy+"/ledger.csv", nil))
	if code != http.StatusOK || !strings.Contains(body, sale) || !strings.HasPrefix(body, "entry_date,") {
		t.Errorf("the general ledger: %d %.200s", code, body)
	}
	other := ledger.FiscalYear(start.AddDate(1, 0, 0))
	if code, _ := w.Call(auditor, http.MethodGet, "/api/v1/audit/"+other+"/trial-balance/", nil); code != http.StatusForbidden {
		t.Errorf("another year: %d", code)
	}
	if code, _ := w.Call(auditor, http.MethodGet, yearEndPath+"?fy="+fy, nil); code != http.StatusForbidden {
		t.Errorf("the auditor reached Maple Command: %d", code)
	}
	var reads int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM external_auditor_reads r JOIN external_auditor_grants g ON g.id = r.grant_id
		WHERE g.user_id = $1`, auditor).Scan(&reads); err != nil || reads != 2 {
		t.Errorf("reads logged: %d %v", reads, err)
	}
	if code, got := w.Call(maker, http.MethodPost, path+"revoke/", nil); code != http.StatusOK || got["status"] != "Revoked" {
		t.Errorf("revoking: %d %v", code, got)
	}
	if read("trial-balance/") != http.StatusForbidden {
		t.Error("the auditor read after the grant was revoked")
	}
}
