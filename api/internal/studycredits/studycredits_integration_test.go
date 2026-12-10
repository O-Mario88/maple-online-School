package studycredits_test

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/studycredits"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const walletPath = "/api/v1/study-credits/"

func world(t *testing.T) (*testkit.World, *studycredits.Handler) {
	t.Helper()
	w := testkit.New(t)
	providers := map[string]finance.Provider{"mtn_momo": finance.Sandbox{}, "airtel_money": finance.Sandbox{}, "card": finance.Sandbox{}}
	h := studycredits.NewHandler(w.Pool, w.Auth.RequireUser, providers)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	w.Router = r
	return w, h
}

// holder is a parent whose top-ups, wallet and ledger entries are removed after the test.
func holder(t *testing.T, w *testkit.World) int64 {
	t.Helper()
	return holderAs(t, w, "parent")
}

// holderAs is someone in role whose Study Credits are removed after the test.
func holderAs(t *testing.T, w *testkit.World, role string) int64 {
	t.Helper()
	id := w.Person(role, "", 0)
	t.Cleanup(func() {
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
				return err
			}
			for _, q := range []string{
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key IN
					(SELECT 'studycredits:topup:' || id FROM study_credit_topups WHERE holder_id = $1))`,
				`DELETE FROM journal_entries WHERE idempotency_key IN (SELECT 'studycredits:topup:' || id FROM study_credit_topups WHERE holder_id = $1)`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key IN
					(SELECT 'studycredits:refund:' || id FROM study_credit_refunds WHERE holder_id = $1))`,
				`DELETE FROM journal_entries WHERE idempotency_key IN (SELECT 'studycredits:refund:' || id FROM study_credit_refunds WHERE holder_id = $1)`,
				`DELETE FROM study_credit_refunds WHERE holder_id = $1`,
				`DELETE FROM study_credit_topups WHERE holder_id = $1`,
				`DELETE FROM wallet_topups WHERE holder_id = $1`,
				`DELETE FROM wallet_accounts WHERE holder_id = $1`,
			} {
				if _, err := tx.Exec(ctx, q, id); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("remove the parent's Study Credits: %v", err)
		}
	})
	return id
}

func topUp(w *testkit.World, who int64, amount int64, method, phone string) (int, map[string]any) {
	return w.Call(who, http.MethodPost, walletPath+"topups/", map[string]any{"amount_ugx": amount, "method": method, "phone": phone})
}

func reference(t *testing.T, w *testkit.World, out map[string]any) string {
	t.Helper()
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_reference FROM study_credit_topups WHERE id = $1`, int64(out["id"].(float64))).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	return ref
}

func balance(t *testing.T, w *testkit.World, who int64) map[string]any {
	t.Helper()
	code, out := w.Call(who, http.MethodGet, walletPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the wallet: %d %v", code, out)
	}
	return out
}

func TestAParentBuysStudyCreditsByMobileMoneyAndTheyArriveWhenTheProviderConfirms(t *testing.T) {
	w, h := world(t)
	parent := holder(t, w)
	code, out := topUp(w, parent, 100_000, "mtn_momo", "+256772000111")
	if code != http.StatusAccepted || out["status"] != "pending" {
		t.Fatalf("the top-up: %d %v", code, out)
	}
	if got := balance(t, w, parent); got["balance_ugx"] != 0.0 || got["pending_ugx"] != 100_000.0 {
		t.Errorf("before the provider confirms: %v", got)
	}
	ref := reference(t, w, out)
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 99_000, "UGX", ""); !errors.Is(err, finance.ErrMismatch) {
		t.Errorf("a different amount is refused: %v", err)
	}
	for range 2 {
		if err := h.Confirm(t.Context(), "sandbox", ref, true, 100_000, "UGX", ""); err != nil {
			t.Fatal(err)
		}
	}
	got := balance(t, w, parent)
	if got["balance_ugx"] != 100_000.0 || got["pending_ugx"] != 0.0 {
		t.Errorf("after the provider confirms twice: %v", got)
	}
	var owed int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint FROM journal_lines l
		JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_code = '2005' AND e.idempotency_key = 'studycredits:topup:' || $1::bigint`,
		int64(out["id"].(float64))).Scan(&owed); err != nil || owed != 100_000 {
		t.Errorf("Maple owes the parent 100,000 in 2005: %d %v", owed, err)
	}
	if err := h.Confirm(t.Context(), "sandbox", "sbx_not_ours", true, 1, "UGX", ""); !errors.Is(err, finance.ErrNotFound) {
		t.Errorf("another payment's reference: %v", err)
	}
}

func TestADeclinedTopUpAddsNothing(t *testing.T) {
	w, h := world(t)
	parent := holder(t, w)
	_, out := topUp(w, parent, 50_000, "airtel_money", "+256752000111")
	if err := h.Confirm(t.Context(), "sandbox", reference(t, w, out), false, 50_000, "UGX", "insufficient funds"); err != nil {
		t.Fatal(err)
	}
	got := balance(t, w, parent)
	if got["balance_ugx"] != 0.0 || got["pending_ugx"] != 0.0 {
		t.Errorf("after a decline: %v", got)
	}
	tops := got["topups"].([]any)
	if len(tops) != 1 || tops[0].(map[string]any)["status"] != "failed" || tops[0].(map[string]any)["failure_reason"] != "insufficient funds" {
		t.Errorf("the declined top-up is listed: %v", tops)
	}
}

func TestTopUpsStayInsideTheWalletCapsCountingThoseStillWaiting(t *testing.T) {
	w, _ := world(t)
	parent := holder(t, w)
	if code, out := topUp(w, parent, 300_000, "card", ""); code != http.StatusAccepted {
		t.Fatalf("a card top-up: %d %v", code, out)
	}
	if code, out := topUp(w, parent, 250_000, "card", ""); code != http.StatusBadRequest {
		t.Errorf("past UGX 500,000 with one waiting: %d %v", code, out)
	}
	if code, out := topUp(w, parent, 200_000, "card", ""); code != http.StatusAccepted {
		t.Errorf("up to UGX 500,000: %d %v", code, out)
	}
}

func TestParentsAndLearnersBuyStudyCreditsWithGoodDetails(t *testing.T) {
	w, _ := world(t)
	parent := holder(t, w)
	for _, bad := range []struct {
		amount        int64
		method, phone string
	}{
		{0, "mtn_momo", "+256772000111"},
		{100_000, "cash", ""},
		{100_000, "mtn_momo", "not a number"},
		{500_001, "card", ""},
	} {
		if code, out := topUp(w, parent, bad.amount, bad.method, bad.phone); code != http.StatusBadRequest {
			t.Errorf("%v: want 400, got %d %v", bad, code, out)
		}
	}
	for _, role := range []string{"teacher", "admin"} {
		someone := w.Person(role, "", 0)
		if code, _ := topUp(w, someone, 10_000, "card", ""); code != http.StatusForbidden {
			t.Errorf("a %s buying Study Credits: %d", role, code)
		}
	}
	learner := holderAs(t, w, "student")
	if code, out := topUp(w, learner, 10_000, "card", ""); code != http.StatusAccepted {
		t.Errorf("a learner buying Study Credits: %d %v", code, out)
	}
}

// Flow 7: unspent credits go back to the rail that paid for them, once the top-up has been held 7 days.
func TestUnspentStudyCreditsGoBackToThePayingRailAfterTheHold(t *testing.T) {
	w, h := world(t)
	parent := holder(t, w)
	_, out := topUp(w, parent, 100_000, "mtn_momo", "+256772000111")
	if err := h.Confirm(t.Context(), "sandbox", reference(t, w, out), true, 100_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	refund := func(amount int64) (int, map[string]any) {
		return w.Call(parent, http.MethodPost, walletPath+"refunds/", map[string]any{"amount_ugx": amount})
	}
	if code, got := refund(60_000); code != http.StatusBadRequest || got["code"] != "held" {
		t.Errorf("a top-up is held for 7 days: %d %v", code, got)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE study_credit_topups SET settled_at = now() - interval '8 days' WHERE holder_id = $1`, parent); err != nil {
		t.Fatal(err)
	}
	if code, got := refund(0); code != http.StatusBadRequest {
		t.Errorf("nothing to refund: %d %v", code, got)
	}
	if code, got := refund(60_000); code != http.StatusOK || got["refunded_ugx"] != 60_000.0 {
		t.Fatalf("the refund: %d %v", code, got)
	}
	if code, got := refund(50_000); code != http.StatusBadRequest {
		t.Errorf("more than is left: %d %v", code, got)
	}
	if got := balance(t, w, parent); got["balance_ugx"] != 40_000.0 {
		t.Errorf("40,000 is left: %v", got)
	}
	var rail string
	var owed int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT r.provider_reference,
		(SELECT COALESCE(sum(l.debit_minor), 0)::bigint FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		 WHERE l.account_code = '2005' AND e.idempotency_key = 'studycredits:refund:' || r.id)
		FROM study_credit_refunds r WHERE r.holder_id = $1`, parent).Scan(&rail, &owed); err != nil || !strings.HasPrefix(rail, "sbx_rf_") || owed != 60_000 {
		t.Errorf("one refund through the provider, posted to 2005: %q %d %v", rail, owed, err)
	}
}
