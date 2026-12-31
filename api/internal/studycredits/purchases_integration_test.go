package studycredits_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const purchasesPath = "/api/v1/purchases/"

// paidPass puts the learner on a learner plan billed Termly, with one successful card payment for it.
func paidPass(t *testing.T, w *testkit.World, learner int64) string {
	t.Helper()
	ctx := t.Context()
	plan, name := "purchases-test-pro", "Purchases Test Pass"
	if _, err := w.Pool.Exec(ctx, `INSERT INTO access_plans (id, payer, name, tier, monthly_minor) VALUES ($1, 'learner', $2, 'pro', 90000)
		ON CONFLICT (id) DO NOTHING`, plan, name); err != nil {
		t.Fatal(err)
	}
	var sub int64
	err := w.Pool.QueryRow(ctx, `INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier, billing)
		VALUES ('learner', $1, current_date - 40, $2, current_date + 80, 'pro', 'Termly') RETURNING id`, learner, plan).Scan(&sub)
	if err != nil {
		t.Fatal(err)
	}
	_, err = w.Pool.Exec(ctx, `INSERT INTO maple_payments (reference, at, customer, customer_kind, type, provider, method, amount_ugx, status, subscription_id)
		VALUES ('PT-PURCH-' || $1::bigint, now() - interval '3 days', 'Test learner', 'Learner', 'Learner Plan', 'Card', 'card', 324000, 'Successful', $1)`, sub)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{`DELETE FROM maple_payments WHERE subscription_id = $1`, `DELETE FROM access_subscriptions WHERE id = $1`} {
			if _, err := w.Pool.Exec(ctx, q, sub); err != nil {
				t.Errorf("remove the pass: %v", err)
			}
		}
		if _, err := w.Pool.Exec(ctx, `DELETE FROM access_plans WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM access_subscriptions WHERE plan_id = $1)`, plan); err != nil {
			t.Errorf("remove the plan: %v", err)
		}
	})
	return name
}

// spend pays for a Monthly plan with the holder's Study Credits, and removes the ledger entries afterwards.
func spend(t *testing.T, w *testkit.World, holder, amount int64) {
	t.Helper()
	key := "purchases-test:" + time.Now().Format("150405.000000")
	err := pgx.BeginFunc(t.Context(), w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.SpendWallet(t.Context(), tx, ledger.Spend{Key: key, Holder: holder, Date: time.Now(), Product: ledger.ProductMonthly,
			Amount: amount, SourceType: "access_subscription", SourceID: "0"})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key LIKE $1 || '%')`, key); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `DELETE FROM journal_entries WHERE idempotency_key LIKE $1 || '%'`, key)
			return err
		})
		if err != nil {
			t.Errorf("remove the spend: %v", err)
		}
	})
}

// A parent in Kenya pays by M-Pesa in Kenyan shillings (Edwin, 31 December 2026), and the receipt says what they paid.
func TestAPurchaseShowsTheMoneyItWasPaidIn(t *testing.T) {
	w, _ := world(t)
	learner := holderAs(t, w, "student")
	paidPass(t, w, learner)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_payments SET method = 'mpesa', charged_currency = 'KES', charged_minor = 751700
		WHERE subscription_id = (SELECT id FROM access_subscriptions WHERE user_id = $1)`, learner); err != nil {
		t.Fatal(err)
	}
	_, got := w.Call(learner, http.MethodGet, purchasesPath, nil)
	if p := got["purchases"].([]any)[0].(map[string]any); p["currency"] != "KES" || p["amount"] != 7_517.0 || p["amount_ugx"] != 324_000.0 || p["method"] != "M-Pesa" {
		t.Errorf("the purchase = %v, want KES 7,517 by M-Pesa", p)
	}
}

func TestALearnerSeesWhatTheyBoughtNewestFirst(t *testing.T) {
	w, h := world(t)
	learner := holderAs(t, w, "student")
	pass := paidPass(t, w, learner)

	code, out := topUp(w, learner, 50_000, "mtn_momo", "+256772000111")
	if code != http.StatusAccepted {
		t.Fatalf("the top-up: %d %v", code, out)
	}
	if err := h.Confirm(t.Context(), "sandbox", reference(t, w, out), true, 50_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	if _, waiting := topUp(w, learner, 20_000, "airtel_money", "+256701000222"); waiting["status"] != "pending" {
		t.Fatalf("a second top-up waits: %v", waiting)
	}
	spend(t, w, learner, 30_000)

	code, got := w.Call(learner, http.MethodGet, purchasesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the purchases: %d %v", code, got)
	}
	rows := got["purchases"].([]any)
	if len(rows) != 3 {
		t.Fatalf("a pass, a confirmed top-up and a spend, not the waiting top-up: %v", rows)
	}
	want := []struct {
		kind, title, method string
		amount              float64
	}{
		{"pass", "Monthly plan paid with Study Credits", "Study Credits", 30_000},
		{"credits", "Study Credits top-up", "MTN Mobile Money", 50_000},
		{"pass", pass + " (Termly)", "Card", 324_000},
	}
	for i, wt := range want {
		r := rows[i].(map[string]any)
		if r["kind"] != wt.kind || r["title"] != wt.title || r["method"] != wt.method || r["amount_ugx"] != wt.amount || r["amount"] != wt.amount || r["currency"] != "UGX" || r["date"] == "" || r["id"] == "" {
			t.Errorf("purchase %d: want %+v, got %v", i, wt, r)
		}
	}

	parent := holder(t, w)
	if _, theirs := w.Call(parent, http.MethodGet, purchasesPath, nil); len(theirs["purchases"].([]any)) != 0 {
		t.Errorf("another holder sees none of the learner's purchases: %v", theirs)
	}
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, purchasesPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher has no purchases here: %d", code)
	}
}
