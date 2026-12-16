package books_test

import (
	"context"
	"crypto/rand"
	"net/http"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// pageOf is the Settlements page for a month (YYYY-MM), or every month when month is empty.
func pageOf(t *testing.T, w *testkit.World, admin int64, month string) map[string]any {
	t.Helper()
	path := settlementsPath
	if month != "" {
		path += "?month=" + month
	}
	code, page := w.Call(admin, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("the page for %q: %d %v", month, code, page)
	}
	return page
}

func batchOn(t *testing.T, page map[string]any, ref string) map[string]any {
	t.Helper()
	for _, b := range page["batches"].([]any) {
		if m := b.(map[string]any); m["reference"] == ref {
			return m
		}
	}
	t.Fatalf("%s is not on the page", ref)
	return nil
}

// A day's money is settled provider by provider: MTN MoMo and Airtel Money share the mobile money clearing account
// but deposit separately, so each is its own batch, numbered ST-####, shown in the month it belongs to with the bank
// it reaches, and every step taken on it is kept in the page's history.
func TestEachProvidersMoneyIsItsOwnSettlementBatch(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := treasuryRef(t, w)
	t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			mine := `SELECT id FROM journal_entries WHERE starts_with(idempotency_key, 'prov:' || $1)`
			for _, q := range []string{`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (` + mine + `)`, `DELETE FROM journal_entries WHERE id IN (` + mine + `)`} {
				if _, err := tx.Exec(ctx, q, ref); err != nil {
					return err
				}
			}
			return nil
		})
	})
	forgetBatches(t, w, admin)
	ctx := context.Background()
	n := make([]byte, 2)
	_, _ = rand.Read(n)
	// A day in 2023 no other test posts on.
	day := time.Date(2023, 1, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, int(n[0])+int(n[1])%100)
	post := func(key, provider, clearing string, gross int64) {
		t.Helper()
		if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			p, err := ledger.PolicyAt(ctx, tx, day)
			if err != nil {
				return err
			}
			for _, e := range p.Subscription("prov:"+ref+key, day, ledger.Receipt{Gross: gross, Fee: p.GatewayFee(gross, clearing), Clearing: clearing}) {
				if _, err := ledger.Post(ctx, tx, e.WithProvider(provider)); err != nil {
					return err
				}
			}
			return nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	post("a", "MTN MoMo", ledger.MobileMoneyClearing, 100_000)
	post("b", "MTN MoMo", ledger.MobileMoneyClearing, 60_000)
	post("c", "Airtel Money", ledger.MobileMoneyClearing, 40_000)
	post("d", "Stripe", ledger.CardClearing, 80_000)

	if code, out := w.Call(admin, http.MethodPost, settlementsPath+"sync/", nil); code != http.StatusOK {
		t.Fatalf("sync: %d %v", code, out)
	}
	mtn, airtel, stripe := batchOf(t, w, "prov:"+ref+"a"), batchOf(t, w, "prov:"+ref+"c"), batchOf(t, w, "prov:"+ref+"d")
	if mtn != batchOf(t, w, "prov:"+ref+"b") || mtn == airtel || airtel == stripe {
		t.Fatalf("one batch per provider: %s %s %s", mtn, airtel, stripe)
	}
	numbered := regexp.MustCompile(`^ST-\d{4,}$`)
	for _, r := range []string{mtn, airtel, stripe} {
		if !numbered.MatchString(r) {
			t.Errorf("batch reference %q is not ST-####", r)
		}
	}

	month := day.Format("2006-01")
	page := pageOf(t, w, admin, month)
	if page["month"] != month {
		t.Errorf("the page's month: %v", page["month"])
	}
	found := false
	for _, m := range page["months"].([]any) {
		found = found || m == month
	}
	if !found {
		t.Errorf("%s is not among the months: %v", month, page["months"])
	}
	for _, b := range page["batches"].([]any) {
		if d := b.(map[string]any)["day"].(string); d[:7] != month {
			t.Errorf("a batch from %s on %s's page", d, month)
		}
	}
	m := batchOn(t, page, mtn)
	if m["provider"] != "MTN MoMo" || m["transactions"] != float64(2) || m["gross"] != float64(160_000) || m["bank_account"] != "1000 · Operating" {
		t.Errorf("the MTN MoMo batch: %v", m)
	}
	if s := batchOn(t, page, stripe); s["provider"] != "Stripe" {
		t.Errorf("the Stripe batch: %v", s)
	}
	if code, _ := w.Call(admin, http.MethodGet, settlementsPath+"?month=2023-13", nil); code != http.StatusBadRequest {
		t.Errorf("a month that doesn't exist: %d", code)
	}

	act := func(batch, path string, body map[string]any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, settlementsPath+batch+"/"+path, body)
	}
	expected := int64(m["expected"].(float64))
	if code, out := act(mtn, "match/", map[string]any{"deposit_ugx": expected - 250}); code != http.StatusOK {
		t.Fatalf("match: %d %v", code, out)
	}
	if code, out := act(mtn, "escalate/", map[string]any{"note": "Asked MTN about the missing 250"}); code != http.StatusOK {
		t.Fatalf("escalate: %d %v", code, out)
	}
	if code, _ := act(mtn, "escalate/", map[string]any{"note": "Again"}); code != http.StatusConflict {
		t.Errorf("escalating twice: %d", code)
	}
	if code, out := act(mtn, "resolve/", map[string]any{"note": "MTN confirmed an additional processing fee for this batch."}); code != http.StatusOK {
		t.Fatalf("resolve: %d %v", code, out)
	}
	m = batchOn(t, pageOf(t, w, admin, month), mtn)
	if m["escalation_note"] != "Asked MTN about the missing 250" || m["escalated_at"] == nil || m["resolved_at"] == nil || m["matched_at"] == nil {
		t.Errorf("the batch's steps: %v", m)
	}
	kinds := map[string]bool{}
	for _, h := range pageOf(t, w, admin, month)["history"].([]any) {
		e := h.(map[string]any)
		if e["reference"] == mtn {
			kinds[e["kind"].(string)] = true
		}
	}
	for _, k := range []string{"created", "matched", "escalated", "resolved"} {
		if !kinds[k] {
			t.Errorf("the history has no %q step for %s: %v", k, mtn, kinds)
		}
	}
}
