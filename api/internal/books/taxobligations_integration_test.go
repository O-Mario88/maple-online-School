package books_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const obligationsPath = "/api/v1/command/tax-obligations/"

// A tax obligation (the tax alerts spec, sections 1 and 2) is made 90 days ahead with its deadline moved off weekends
// and holidays, reads its liability and payment from the ledger, takes the filing with its receipt only for the
// liability's amount, and is closed only when a second admin verifies it.
func TestATaxObligationIsPaidFiledAndVerifiedByTwoAdmins(t *testing.T) {
	y := 3000 + rand.IntN(900)
	today := time.Date(y, time.December, 10, 0, 0, 0, 0, time.UTC)
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithArchive(archive.Local{Dir: t.TempDir()}),
		books.WithClock(func() time.Time { return today.Add(9 * time.Hour) })).Mount(r)
	w.Router = r
	maker, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	fy := ledger.FiscalYear(today)
	holiday := time.Date(y+1, time.February, 15, 0, 0, 0, 0, time.UTC)
	ctx := context.Background()
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1::date < $2::date`,
				`DELETE FROM tax_alert_logs WHERE obligation_id IN (SELECT id FROM tax_obligations WHERE statutory_due BETWEEN $1 AND $2)`,
				`DELETE FROM tax_obligations WHERE statutory_due BETWEEN $1 AND $2`,
				`DELETE FROM public_holidays WHERE day BETWEEN $1 AND $2`,
				`DELETE FROM compliance_role_members WHERE added_by IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test') AND $1::date < $2::date`,
				`DELETE FROM cit_provisional_audits WHERE day BETWEEN $1::date - 400 AND $2`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE source_type = 'corporate_tax_payment' AND entry_date BETWEEN $1::date - 400 AND $2)`,
				`DELETE FROM journal_entries WHERE source_type = 'corporate_tax_payment' AND entry_date BETWEEN $1::date - 400 AND $2`,
			} {
				if _, err := tx.Exec(ctx, q, today, today.AddDate(0, 0, ledger.ObligationHorizonDays)); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("cleaning up: %v", err)
		}
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO cit_provisional_audits (fiscal_year, stage, day, months_actual, tax_ytd_ugx, projection_ugx,
		estimate_ugx, first_instalment_ugx) VALUES ($1, 'M6', $2, 5, 250000, 600000, 600000, 300000)`, fy, today.AddDate(0, 0, -9)); err != nil {
		t.Fatal(err)
	}
	if code, got := w.Call(maker, http.MethodPost, "/api/v1/command/public-holidays/", map[string]any{"day": holiday.Format(time.DateOnly), "name": "Idd (test)"}); code != http.StatusCreated {
		t.Fatalf("adding a gazetted holiday: %d %v", code, got)
	}
	if code, got := w.Call(maker, http.MethodPost, "/api/v1/command/corporate-tax/instalments/", map[string]any{"fiscal_year": fy, "instalment": 1,
		"prn": "PRN-TEST-1", "paid_on": today.AddDate(0, 0, -1).Format(time.DateOnly), "amount_ugx": 300_000}); code != http.StatusCreated && code != http.StatusOK {
		t.Fatalf("paying the first instalment: %d %v", code, got)
	}

	code, page := w.Call(maker, http.MethodGet, obligationsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the obligations: %d %v", code, page)
	}
	find := func(page map[string]any, kind, period string) map[string]any {
		list, _ := page["obligations"].([]any)
		for _, o := range list {
			if m := o.(map[string]any); m["obligation_type"] == kind && m["period"] == period {
				return m
			}
		}
		return nil
	}
	m6 := find(page, ledger.ObligationCITM6, fy)
	due := ledger.EffectiveDue(time.Date(y, time.December, 31, 0, 0, 0, 0, time.UTC), nil)
	if m6 == nil || m6["liability_ugx"] != float64(300_000) || m6["status"] != "PAID_UNFILED" || m6["effective_due"] != due.Format(time.DateOnly) ||
		m6["days_remaining"] != float64(due.Sub(today).Hours()/24) || m6["ura_prn"] != "PRN-TEST-1" {
		t.Fatalf("the month 6 instalment: %v", m6)
	}
	feb := find(page, ledger.ObligationWHT, fmt.Sprintf("%d-01", y+1))
	want := ledger.EffectiveDue(holiday, map[time.Time]string{holiday: "Idd (test)"})
	if feb == nil || feb["effective_due"] != want.Format(time.DateOnly) {
		t.Errorf("January's WHT, due on a gazetted holiday: %v (want %s)", feb, want.Format(time.DateOnly))
	}

	path := fmt.Sprintf("%s%v/", obligationsPath, m6["id"])
	receipt := []byte("%PDF-1.7 URA acknowledgement " + fy)
	if code, got := fileReturn(w, maker, path, "DT-2001", 250_000, receipt); code != http.StatusConflict || got["code"] != "amount_mismatch" {
		t.Errorf("filing for another amount: %d %v", code, got)
	}
	code, got := fileReturn(w, maker, path, "DT-2001", 300_000, receipt)
	if code != http.StatusOK || got["status"] != "AWAITING_VERIFICATION" || got["receipt_sha256"] != sum(receipt) {
		t.Fatalf("filing: %d %v", code, got)
	}
	if code, own := w.Call(maker, http.MethodPost, path+"verify/", nil); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("verifying your own filing: %d %v", code, own)
	}
	if code, got := w.Call(checker, http.MethodPost, path+"verify/", nil); code != http.StatusOK || got["status"] != ledger.StatusVerified {
		t.Fatalf("verifying: %d %v", code, got)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE tax_obligations SET liability_ugx = 1 WHERE id = $1`, m6["id"]); err == nil {
		t.Error("a verified obligation changed")
	}

	code, role := w.Call(maker, http.MethodPost, "/api/v1/command/compliance-roles/", map[string]any{"email": emailOf(t, w, checker), "role": ledger.RoleCFO})
	if code != http.StatusCreated || role["role"] != ledger.RoleCFO {
		t.Fatalf("giving a role: %d %v", code, role)
	}
	if code, again := w.Call(maker, http.MethodPost, "/api/v1/command/compliance-roles/", map[string]any{"email": emailOf(t, w, checker), "role": ledger.RoleCFO}); code != http.StatusConflict {
		t.Errorf("the same role twice: %d %v", code, again)
	}
	if code, ended := w.Call(maker, http.MethodPost, fmt.Sprintf("/api/v1/command/compliance-roles/%v/end/", role["id"]), nil); code != http.StatusOK || ended["active"] != false {
		t.Errorf("ending a role: %d %v", code, ended)
	}
}

func emailOf(t *testing.T, w *testkit.World, id int64) string {
	t.Helper()
	var e string
	if err := w.Pool.QueryRow(t.Context(), `SELECT email FROM accounts_user WHERE id = $1`, id).Scan(&e); err != nil {
		t.Fatal(err)
	}
	return e
}

// fileReturn records a filed return with its receipt as the form's "file".
func fileReturn(w *testkit.World, user int64, path, reference string, amount int64, receipt []byte) (int, map[string]any) {
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	_ = form.WriteField("filing_reference", reference)
	_ = form.WriteField("filed_amount_ugx", fmt.Sprint(amount))
	part, _ := form.CreateFormFile("file", "acknowledgement.pdf")
	_, _ = part.Write(receipt)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, path+"filing/", &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, body := w.Raw(user, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(body), &out)
	return code, out
}
