package books_test

import (
	"context"
	"crypto/rand"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const revenuePath = "/api/v1/command/revenue/"

// Platform Revenue, Escrow & Commission Ledger: a month's settlement batches split into what is held for teachers
// (escrow) and what is Maple's, with the month's totals, last month's for the tiles' change, what the page brought
// forward (BYOS money Maple takes nothing on) and twelve months of history for the charts. A batch is Settling until
// its deposit is matched, a Mismatch while a difference waits for an explanation, and Settled after.
func TestTheRevenuePageSplitsEachBatchIntoEscrowAndMaplesShare(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := treasuryRef(t, w)
	forgetBatches(t, w, admin)
	ctx := context.Background()
	// A month in 2023 no other test posts in.
	n := make([]byte, 1)
	_, _ = rand.Read(n)
	day := time.Date(2023, time.Month(1+int(n[0])%12), 10, 0, 0, 0, 0, time.UTC)
	month := day.Format("2006-01")
	previous := day.AddDate(0, -1, 0).Format("2006-01")
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			mine := `SELECT id FROM journal_entries WHERE starts_with(idempotency_key, 'rev:' || $1)`
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (`+mine+`)`, ref)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE id IN (`+mine+`)`, ref)
			_, _ = tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'revenue' AND period IN ($1, $2)`, month, previous)
			return nil
		})
	})
	// A marketplace day on MTN MoMo: 1,000,000 paid, 30,000 in fees, 700,000 held for teachers, the rest Maple's.
	receipt := ledger.Entry{Key: "rev:" + ref + ":momo", Stream: ledger.AddonTutoring, Date: day, Description: "Marketplace payments",
		Lines: []ledger.Line{
			{Account: ledger.MobileMoneyClearing, Debit: 970_000}, {Account: ledger.GatewayFees, Debit: 30_000},
			{Account: ledger.TutoringEscrow, Credit: 700_000}, {Account: ledger.TutoringCommission, Credit: 300_000},
		}}
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.Post(ctx, tx, receipt.WithProvider("MTN MoMo"))
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES
			('revenue', 'byos_gross', $1, 60000000), ('revenue', 'byos_transactions', $1, 616), ('revenue', 'gross', $2, 500000)`, month, previous)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if code, out := w.Call(admin, http.MethodPost, settlementsPath+"sync/", nil); code != http.StatusOK {
		t.Fatalf("sync: %d %v", code, out)
	}
	batch := batchOf(t, w, "rev:"+ref+":momo")

	page := func() (map[string]any, map[string]any) {
		code, out := w.Call(admin, http.MethodGet, revenuePath+"?month="+month, nil)
		if code != http.StatusOK {
			t.Fatalf("the page: %d %v", code, out)
		}
		for _, b := range out["batches"].([]any) {
			if m := b.(map[string]any); m["reference"] == batch {
				return out, m
			}
		}
		t.Fatalf("%s is not on the page: %v", batch, out["batches"])
		return nil, nil
	}
	out, b := page()
	if b["provider"] != "MTN MoMo" || b["day"] != day.Format(time.DateOnly) || b["gross"] != float64(1_000_000) || b["fees"] != float64(30_000) ||
		b["escrow"] != float64(700_000) || b["maple"] != float64(270_000) || b["status"] != "Settling" {
		t.Fatalf("the batch: %v", b)
	}
	totals := out["totals"].(map[string]any)
	if totals["gross"].(float64) < 1_000_000 || totals["escrow"].(float64) < 700_000 || totals["byos_gross"] != float64(60_000_000) || totals["byos_transactions"] != float64(616) {
		t.Errorf("the month's totals: %v", totals)
	}
	if prev := out["previous"].(map[string]any); prev["gross"].(float64) < 500_000 {
		t.Errorf("last month's totals carry what was brought forward: %v", prev)
	}
	history := out["history"].([]any)
	if len(history) != 12 {
		t.Fatalf("twelve months of history: %d", len(history))
	}
	last := history[11].(map[string]any)
	if last["month"] != month || last["escrow"].(float64) < 700_000 || last["byos"] != float64(60_000_000) {
		t.Errorf("the month in the history: %v", last)
	}
	if out["month"] != month {
		t.Errorf("the month shown: %v", out["month"])
	}

	// Matched 1,000 short: a mismatch until it is explained.
	if code, o := w.Call(admin, http.MethodPost, settlementsPath+batch+"/match/", map[string]any{"deposit_ugx": 969_000}); code != http.StatusOK {
		t.Fatalf("match: %d %v", code, o)
	}
	if _, b = page(); b["status"] != "Mismatch" {
		t.Errorf("a difference waiting: %v", b["status"])
	}
	if code, o := w.Call(admin, http.MethodPost, settlementsPath+batch+"/resolve/", map[string]any{"note": "MTN fee at source"}); code != http.StatusOK {
		t.Fatalf("resolve: %d %v", code, o)
	}
	if _, b = page(); b["status"] != "Settled" {
		t.Errorf("an explained difference: %v", b["status"])
	}
	if code, _ := w.Call(admin, http.MethodGet, revenuePath+"?month=2023-13", nil); code != http.StatusBadRequest {
		t.Errorf("a month that doesn't exist: %d", code)
	}
	learner := w.Person("student", "", 0)
	if code, _ := w.Call(learner, http.MethodGet, revenuePath, nil); code != http.StatusForbidden {
		t.Errorf("a learner reading Maple's revenue: %d", code)
	}
}
