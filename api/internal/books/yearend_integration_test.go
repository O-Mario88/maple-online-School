package books_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const yearEndPath = "/api/v1/command/year-end/"

// A year-end adjustment (the audit and tax spec, Tier 3; phase 27k) is proposed by one admin and approved by another:
// it posts dated the year's last day, never to the bank, and the year's corporate tax is trued up to it.
func TestYearEndAdjustmentsNeedTwoAdminsAndTrueUpTheTax(t *testing.T) {
	w := world(t)
	maker, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	start := time.Date(1100+rand.IntN(800), time.July, 1, 0, 0, 0, 0, time.UTC)
	fy := ledger.FiscalYear(start)
	ctx := context.Background()
	sale := "yearend-test-sale:" + fy
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			keys := `SELECT id FROM journal_entries WHERE idempotency_key = $1 OR source_id = $2 AND source_type IN
				('year_end_adjustment', 'audit_adjustment', 'corporate_tax_provision', 'deferred_tax')`
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> $2`,
				`DELETE FROM year_end_adjustments WHERE proposed_by IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test') AND $1 <> $2`,
				`DELETE FROM journal_lines WHERE entry_id IN (` + keys + `)`,
				`DELETE FROM journal_entries WHERE id IN (` + keys + `)`,
				`DELETE FROM tax_asset_pools WHERE fiscal_year = $2 AND $1 <> ''`,
			} {
				if _, err := tx.Exec(ctx, q, sale, fy); err != nil {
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
		_, err := ledger.Post(ctx, tx, ledger.Entry{Key: sale, Stream: ledger.B2CMarketplace, Date: start.AddDate(0, 8, 0),
			Lines: []ledger.Line{{Account: ledger.OperatingBank, Debit: 1_000_000}, {Account: ledger.B2CRevenue, Credit: 1_000_000}}})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	accrual := func(fy string, lines ...map[string]any) map[string]any {
		return map[string]any{"fiscal_year": fy, "kind": "CLOSING", "description": "June's cloud bill, invoiced in July", "lines": lines}
	}
	dr := func(account string, n int) map[string]any { return map[string]any{"account": account, "debit_ugx": n} }
	cr := func(account string, n int) map[string]any { return map[string]any{"account": account, "credit_ugx": n} }
	for _, c := range []struct {
		body map[string]any
		code int
		err  string
	}{
		{accrual(fy, dr(ledger.CloudInfraExpense, 250_000), cr(ledger.AccruedExpenses, 200_000)), http.StatusBadRequest, "invalid"},
		{accrual(fy, dr(ledger.CloudInfraExpense, 250_000), cr(ledger.OperatingBank, 250_000)), http.StatusBadRequest, "invalid"},
		{accrual(fy, dr("9999", 250_000), cr(ledger.AccruedExpenses, 250_000)), http.StatusBadRequest, "invalid"},
		{accrual(ledger.FiscalYear(time.Now()), dr(ledger.CloudInfraExpense, 250_000), cr(ledger.AccruedExpenses, 250_000)), http.StatusConflict, "year_open"},
	} {
		if code, got := w.Call(maker, http.MethodPost, yearEndPath+"adjustments/", c.body); code != c.code || got["code"] != c.err {
			t.Errorf("%v: %d %v", c.body["lines"], code, got)
		}
	}
	code, got := w.Call(maker, http.MethodPost, yearEndPath+"adjustments/", accrual(fy, dr(ledger.CloudInfraExpense, 250_000), cr(ledger.AccruedExpenses, 250_000)))
	if code != http.StatusCreated || got["status"] != "Proposed" {
		t.Fatalf("proposing: %d %v", code, got)
	}
	path := fmt.Sprintf("%sadjustments/%v/", yearEndPath, got["id"])
	if code, own := w.Call(maker, http.MethodPost, path+"approve/", nil); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("approving your own adjustment: %d %v", code, own)
	}
	code, got = w.Call(checker, http.MethodPost, path+"approve/", nil)
	if code != http.StatusOK || got["status"] != "Approved" || got["entry_key"] == nil {
		t.Fatalf("approving: %d %v", code, got)
	}
	if lines := entryAmounts(t, w, fmt.Sprint(got["entry_key"])); lines[ledger.CloudInfraExpense] != 250_000 || lines[ledger.AccruedExpenses] != -250_000 {
		t.Errorf("the adjustment: %v", lines)
	}
	// 1,000,000 revenue − 250,000 accrued = 750,000 at 30%, none provided before.
	if lines := entryAmounts(t, w, fmt.Sprintf("cit:trueup:%s:adj%v", fy, got["id"])); lines[ledger.CurrentTaxExpense] != 225_000 || lines[ledger.CorporateTaxPayable] != -225_000 {
		t.Errorf("the corporate tax true-up: %v", lines)
	}
	code, page := w.Call(checker, http.MethodGet, yearEndPath+"?fy="+fy, nil)
	adjustments, _ := page["adjustments"].([]any)
	if code != http.StatusOK || page["status"] != "OPEN" || page["ended"] != true || len(adjustments) != 1 {
		t.Errorf("the year's close: %d %v", code, page)
	}
}
