package books_test

import (
	"context"
	"crypto/rand"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const settlementsPath = "/api/v1/command/settlements/"

// forgetBatches removes the settlement batches an admin made in a test, and what matching them posted.
func forgetBatches(t *testing.T, w *testkit.World, admin int64) {
	t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			keys := `SELECT e.id FROM journal_entries e JOIN maple_settlement_batches b ON starts_with(e.idempotency_key, 'settlement-batch:' || b.reference || ':') WHERE b.created_by = $1`
			_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (`+keys+`)`, admin)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE id IN (`+keys+`)`, admin)
			_, _ = tx.Exec(ctx, `DELETE FROM maple_settlement_batches WHERE created_by = $1`, admin)
			return nil
		})
	})
}

func batchOf(t *testing.T, w *testkit.World, key string) string {
	t.Helper()
	var ref string
	if err := w.Pool.QueryRow(context.Background(), `SELECT b.reference FROM maple_settlement_batches b
		JOIN maple_settlement_batch_entries be ON be.batch_id = b.id JOIN journal_entries e ON e.id = be.entry_id
		WHERE e.idempotency_key = $1`, key).Scan(&ref); err != nil {
		t.Fatalf("the batch holding %s: %v", key, err)
	}
	return ref
}

func balanceOn(t *testing.T, w *testkit.World, account, keyPrefix string) int64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND starts_with(e.idempotency_key, $2)`, account, keyPrefix).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// Settlement Reconciliation: a day's Mobile Money receipts become one batch with their gross, fees and what the
// provider should deposit; the admin matches the bank deposit, the shortfall is explained and booked as a gateway
// fee, and the clearing account is left empty for that day.
func TestMaplesAdminsReconcileADaysProviderSettlement(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := treasuryRef(t, w)
	// The day's receipts go when the test ends (after its batches, which hold them), so a later run on the same day
	// starts empty.
	t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			mine := `SELECT id FROM journal_entries WHERE starts_with(idempotency_key, 'momo:' || $1) OR starts_with(idempotency_key, 'card:' || $1)`
			for _, q := range []string{`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (` + mine + `)`, `DELETE FROM journal_entries WHERE id IN (` + mine + `)`} {
				if _, err := tx.Exec(ctx, q, ref); err != nil {
					t.Errorf("removing the day's receipts: %v", err)
					return err
				}
			}
			return nil
		})
	})
	forgetBatches(t, w, admin)
	ctx := context.Background()
	// A day in 2024 no other test posts on, so the day's batches hold only this test's receipts.
	n := make([]byte, 2)
	_, _ = rand.Read(n)
	day := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, int(n[0])+int(n[1])%110)
	var fee int64
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		p, err := ledger.PolicyAt(ctx, tx, day)
		if err != nil {
			return err
		}
		fee = p.GatewayFee(100_000, ledger.MobileMoneyClearing)
		for _, k := range []string{"a", "b"} {
			for _, e := range p.Subscription("momo:"+ref+k, day, ledger.Receipt{Gross: 100_000, Fee: fee, Clearing: ledger.MobileMoneyClearing}) {
				if _, err := ledger.Post(ctx, tx, e); err != nil {
					return err
				}
			}
		}
		cardFee := p.GatewayFee(50_000, ledger.CardClearing)
		for _, e := range p.Subscription("card:"+ref, day, ledger.Receipt{Gross: 50_000, Fee: cardFee, Clearing: ledger.CardClearing}) {
			if _, err := ledger.Post(ctx, tx, e); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}

	if code, out := w.Call(admin, http.MethodPost, settlementsPath+"sync/", nil); code != http.StatusOK {
		t.Fatalf("sync: %d %v", code, out)
	}
	momo, card := batchOf(t, w, "momo:"+ref+"a"), batchOf(t, w, "card:"+ref)
	if momo != batchOf(t, w, "momo:"+ref+"b") || momo == card {
		t.Fatalf("a day's receipts on one rail share a batch: %s, %s", momo, card)
	}
	if code, out := w.Call(admin, http.MethodPost, settlementsPath+"sync/", nil); code != http.StatusOK || out["created"] != float64(0) {
		t.Errorf("a second sync made more batches: %d %v", code, out)
	}

	find := func() map[string]any {
		code, page := w.Call(admin, http.MethodGet, settlementsPath, nil)
		if code != http.StatusOK {
			t.Fatalf("the page: %d %v", code, page)
		}
		for _, b := range page["batches"].([]any) {
			if m := b.(map[string]any); m["reference"] == momo {
				return m
			}
		}
		t.Fatalf("%s is not on the page", momo)
		return nil
	}
	b := find()
	expected := 200_000 - 2*fee
	if b["provider"] != "Mobile Money" || b["transactions"] != float64(2) || b["gross"] != float64(200_000) ||
		b["fees"] != float64(2*fee) || b["refunds"] != float64(0) || b["deposit"] != nil {
		t.Fatalf("the batch: %v", b)
	}

	act := func(path string, body map[string]any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, settlementsPath+momo+"/"+path, body)
	}
	if code, out := act("resolve/", map[string]any{"note": "Fee"}); code != http.StatusBadRequest {
		t.Errorf("resolving before a deposit is matched: %d %v", code, out)
	}
	if code, out := act("match/", map[string]any{"deposit_ugx": expected - 500}); code != http.StatusOK {
		t.Fatalf("match: %d %v", code, out)
	}
	if code, _ := act("match/", map[string]any{"deposit_ugx": expected}); code != http.StatusConflict {
		t.Errorf("matching twice: %d", code)
	}
	prefix := "settlement-batch:" + momo + ":"
	if got := balanceOn(t, w, ledger.OperatingBank, prefix); got != expected-500 {
		t.Errorf("the deposit reached 1000: %d", got)
	}
	if code, _ := act("resolve/", map[string]any{"note": "  "}); code != http.StatusBadRequest {
		t.Errorf("resolving without saying why: %d", code)
	}
	if code, out := act("resolve/", map[string]any{"note": "MTN late fee deducted at source"}); code != http.StatusOK {
		t.Fatalf("resolve: %d %v", code, out)
	}
	if got := balanceOn(t, w, ledger.GatewayFees, prefix); got != 500 {
		t.Errorf("the shortfall booked as a gateway fee: %d", got)
	}
	if got := balanceOn(t, w, ledger.MobileMoneyClearing, prefix) + 2*(100_000-fee); got != 0 {
		t.Errorf("the day's Mobile Money clearing is left with %d", got)
	}
	b = find()
	if b["deposit"] != float64(expected-500) || b["resolved"] != true || b["note"] != "MTN late fee deducted at source" {
		t.Errorf("the reconciled batch: %v", b)
	}
	if code, out := act("escalate/", nil); code != http.StatusOK {
		t.Errorf("escalate: %d %v", code, out)
	}
	// A deposit above what the card batch expected: the excess waits in 2190 Unidentified Receipts, and explaining
	// it posts nothing more.
	cardPrefix := "settlement-batch:" + card + ":"
	var cardExpected int64
	if err := w.Pool.QueryRow(ctx, `SELECT gross_ugx - fees_ugx - refunds_ugx FROM maple_settlement_batches WHERE reference = $1`, card).Scan(&cardExpected); err != nil {
		t.Fatal(err)
	}
	if code, out := w.Call(admin, http.MethodPost, settlementsPath+card+"/match/", map[string]any{"deposit_ugx": cardExpected + 1_000}); code != http.StatusOK {
		t.Fatalf("match the card batch: %d %v", code, out)
	}
	if got := balanceOn(t, w, ledger.UnidentifiedReceipts, cardPrefix); got != -1_000 {
		t.Errorf("the excess held in 2190: %d", got)
	}
	if code, out := w.Call(admin, http.MethodPost, settlementsPath+card+"/resolve/", map[string]any{"note": "Two days' deposits together"}); code != http.StatusOK {
		t.Errorf("resolve the excess: %d %v", code, out)
	}
	if got := balanceOn(t, w, ledger.GatewayFees, cardPrefix); got != 0 {
		t.Errorf("an excess booked a fee: %d", got)
	}
	if code, _ := w.Call(admin, http.MethodPost, settlementsPath+"MM-19990101-001/match/", map[string]any{"deposit_ugx": 1}); code != http.StatusNotFound {
		t.Errorf("an unknown batch: %d", code)
	}
}
