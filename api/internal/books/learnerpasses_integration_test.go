package books_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	passPath      = "/api/v1/access/pass/"
	autoRenewPath = "/api/v1/access/auto-renew/"
)

// savedNumber gives a learner a saved MTN number to pay with and answers its id.
func savedNumber(t *testing.T, w *testkit.World, learner int64) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO payment_methods (holder_id, kind, phone, is_primary)
		VALUES ($1, 'mtn', '+256772000111', true) RETURNING id`, learner).Scan(&id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_pass_orders WHERE learner_id = $1`, learner)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, learner)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM payment_methods WHERE holder_id = $1`, learner)
	})
	joined(t, w, learner, -60)
	return id
}

// joined moves the day a learner joined, which is when their free month started.
func joined(t *testing.T, w *testkit.World, learner int64, days int) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), `UPDATE accounts_user SET date_joined = now() + make_interval(days => $2) WHERE id = $1`, learner, days); err != nil {
		t.Fatal(err)
	}
}

type learnerPass struct {
	plan, billing, renews, next string
	cancelled                   bool
}

func passOf(t *testing.T, w *testkit.World, learner int64) learnerPass {
	t.Helper()
	var p learnerPass
	if err := w.Pool.QueryRow(t.Context(), `SELECT COALESCE(plan_id, ''), billing, COALESCE(paid_until::text, ''),
		COALESCE(next_plan_id || ':' || next_billing, ''), cancelled_on IS NOT NULL
		FROM access_subscriptions WHERE payer = 'learner' AND user_id = $1`, learner).Scan(&p.plan, &p.billing, &p.renews, &p.next, &p.cancelled); err != nil {
		t.Fatal(err)
	}
	return p
}

func orderRef(t *testing.T, w *testkit.World, learner int64) (string, int64) {
	t.Helper()
	var ref string
	var amount int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_reference, amount_ugx FROM access_pass_orders
		WHERE learner_id = $1 AND status = 'pending' ORDER BY id DESC LIMIT 1`, learner).Scan(&ref, &amount); err != nil {
		t.Fatal(err)
	}
	return ref, amount
}

// A learner buys their own pass on the Billing page: the provider collects the cycle's price (a Termly Pass is 4
// months at 10% off), and once it confirms, the pass is theirs until the cycle ends, in Maple's payments and books.
func TestALearnerBuysTheirOwnPassThroughTheirSavedNumber(t *testing.T) {
	w, h, _ := payWorld(t)
	plan := testPlan(t, w, "learner", 50_000)
	learner := w.Person("student", "", 0)
	method := savedNumber(t, w, learner)

	code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": "Termly", "method_id": method})
	if code != http.StatusAccepted || out["status"] != "pending" || out["amount_ugx"] != 180_000.0 {
		t.Fatalf("buy a Termly Pass: %d %v", code, out)
	}
	ref, amount := orderRef(t, w, learner)
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 1000, "UGX", ""); err == nil {
		t.Error("a confirmation for another amount settles nothing")
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	today := eatToday()
	got := passOf(t, w, learner)
	if got.plan != plan || got.billing != "Termly" || got.renews != today.AddDate(0, 4, 0).Format(time.DateOnly) {
		t.Errorf("the pass after paying: %+v", got)
	}
	var payments, booked int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT
		(SELECT count(*) FROM maple_payments p JOIN access_subscriptions s ON s.id = p.subscription_id
		 WHERE s.user_id = $1 AND p.status = 'Successful' AND p.amount_ugx = 180000),
		(SELECT count(*) FROM journal_entries WHERE idempotency_key = 'subscription:sandbox:' || $2::text)`,
		learner, ref).Scan(&payments, &booked); err != nil {
		t.Fatal(err)
	}
	if payments != 1 || booked != 1 {
		t.Errorf("Maple's payments and books hold the pass once: payments %d, journal entries %d", payments, booked)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Errorf("a repeated confirmation changes nothing: %v", err)
	}

	// The learner is told once that it went through, and told when a payment doesn't (audit A61).
	if n := w.Notes(learner, "plan_paid"); n != 1 {
		t.Errorf("told %d times that the plan is paid, want once", n)
	}
	if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": "Monthly", "method_id": method}); code != http.StatusAccepted {
		t.Fatalf("pay again: %d %v", code, out)
	}
	ref, _ = orderRef(t, w, learner)
	if err := h.Confirm(t.Context(), "sandbox", ref, false, 0, "UGX", "INSUFFICIENT_FUNDS 256772"); err != nil {
		t.Fatal(err)
	}
	if n := w.Notes(learner, "plan_not_paid"); n != 1 {
		t.Errorf("told %d times that the payment failed, want once", n)
	}

	// Another learner's number can't pay; a school's plan isn't a learner's to buy.
	other := w.Person("student", "", 0)
	if code, out := w.Call(other, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": "Monthly", "method_id": method}); code != http.StatusNotFound {
		t.Errorf("someone else's number: %d %v", code, out)
	}
	school := testPlan(t, w, "school", 400_000)
	if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": school, "billing": "Monthly", "method_id": method}); code != http.StatusBadRequest {
		t.Errorf("a school's plan: %d %v", code, out)
	}
}

// Paying before the free month is over costs nobody the free days left: the paid days start when it ends, and until then
// everything stays open.
func TestAPassPaidInTheFreeMonthStartsWhenItEnds(t *testing.T) {
	w, h, _ := payWorld(t)
	plan := testPlan(t, w, "learner", 60_000)
	for billing, c := range map[string]struct {
		months int
		price  int64
	}{"Monthly": {1, 60_000}, "Termly": {4, 216_000}, "Annual": {12, 576_000}} {
		learner := w.Person("student", "", 0)
		method := savedNumber(t, w, learner)
		joined(t, w, learner, -5)
		sub, err := access.NewPostgresStore(w.Pool).PersonSubscription(t.Context(), "learner", learner)
		if err != nil {
			t.Fatal(err)
		}
		if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": billing, "method_id": method}); code != http.StatusAccepted {
			t.Fatalf("%s: buy in the free month: %d %v", billing, code, out)
		}
		ref, amount := orderRef(t, w, learner)
		if amount != c.price {
			t.Errorf("%s: asked for %d, want %d", billing, amount, c.price)
		}
		if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
			t.Fatal(err)
		}
		want := access.TrialEnd(sub.TrialStart).AddDate(0, c.months, 0).Format(time.DateOnly)
		if got := passOf(t, w, learner).renews; got != want {
			t.Errorf("%s: paid until %s, want %s: the free days, then the time paid for", billing, got, want)
		}
		var trial time.Time
		if err := w.Pool.QueryRow(t.Context(), `SELECT trial_start FROM access_subscriptions WHERE user_id = $1`, learner).Scan(&trial); err != nil {
			t.Fatal(err)
		}
		if !trial.Equal(sub.TrialStart) {
			t.Errorf("%s: the free month now starts %s, want the day they joined, %s", billing, trial.Format(time.DateOnly), sub.TrialStart.Format(time.DateOnly))
		}
	}
}

// An upgrade while a pass is paid starts after the days already paid for; a cheaper pass waits for the renewal date
// and charges nothing today.
func TestALearnersUpgradeFollowsTheirPaidDaysAndADowngradeWaitsForRenewal(t *testing.T) {
	w, h, _ := payWorld(t)
	basic := testPlan(t, w, "learner", 30_000)
	pro := testPlan(t, w, "learner", 60_000)
	learner := w.Person("student", "", 0)
	method := savedNumber(t, w, learner)
	today := eatToday()

	if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": basic, "billing": "Monthly", "method_id": method}); code != http.StatusAccepted {
		t.Fatalf("buy Basic: %d %v", code, out)
	}
	ref, amount := orderRef(t, w, learner)
	if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": pro, "billing": "Monthly", "method_id": method}); code != http.StatusAccepted || out["amount_ugx"] != 60_000.0 {
		t.Fatalf("upgrade to Pro: %d %v", code, out)
	}
	ref, amount = orderRef(t, w, learner)
	if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	if got := passOf(t, w, learner); got.plan != pro || got.renews != today.AddDate(0, 2, 0).Format(time.DateOnly) {
		t.Errorf("Pro follows the month of Basic already paid: %+v", got)
	}

	code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": basic, "billing": "Monthly", "method_id": method})
	if code != http.StatusOK || out["status"] != "scheduled" || out["starts_on"] != today.AddDate(0, 2, 0).Format(time.DateOnly) {
		t.Fatalf("downgrade to Basic: %d %v", code, out)
	}
	if got := passOf(t, w, learner); got.plan != pro || got.next != basic+":Monthly" {
		t.Errorf("Pro stays until renewal, then Basic: %+v", got)
	}

	// When the renewal comes round, it is Basic that renews, at Basic's price.
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `UPDATE access_subscriptions SET paid_until = $2, renews_on = $2, failed_attempts = 1
		WHERE payer = 'learner' AND user_id = $1 RETURNING id`, learner, today.AddDate(0, 0, -1)).Scan(&id); err != nil {
		t.Fatal(err)
	}
	renewalCredits(t, w, learner, id, 30_000)
	admin := w.Person("admin", "", 0)
	code, out = onSubscription(w, admin, map[string]any{"id": float64(id)}, "retry", nil)
	if code != http.StatusOK || out["outcome"] != "paid_with_credits" || out["amount_ugx"] != 30_000.0 {
		t.Fatalf("the renewal: %d %v", code, out)
	}
	if got := passOf(t, w, learner); got.plan != basic || got.next != "" {
		t.Errorf("Basic after the renewal: %+v", got)
	}
}

// Auto-renew off keeps the pass until its paid days end; on again, it renews as before.
func TestALearnerTurnsAutoRenewOffAndOn(t *testing.T) {
	w, h, _ := payWorld(t)
	plan := testPlan(t, w, "learner", 40_000)
	learner := w.Person("student", "", 0)
	method := savedNumber(t, w, learner)
	if code, out := w.Call(learner, http.MethodPost, autoRenewPath, map[string]any{"on": false}); code != http.StatusNotFound {
		t.Errorf("no pass to renew: %d %v", code, out)
	}
	if code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": "Monthly", "method_id": method}); code != http.StatusAccepted {
		t.Fatalf("buy: %d %v", code, out)
	}
	ref, amount := orderRef(t, w, learner)
	if err := h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	if code, out := w.Call(learner, http.MethodPost, autoRenewPath, map[string]any{"on": false}); code != http.StatusOK || out["auto_renew"] != false {
		t.Fatalf("turn off: %d %v", code, out)
	}
	if got := passOf(t, w, learner); !got.cancelled || got.plan != plan {
		t.Errorf("off keeps the pass: %+v", got)
	}
	if code, out := w.Call(learner, http.MethodPost, autoRenewPath, map[string]any{"on": true}); code != http.StatusOK || out["auto_renew"] != true {
		t.Fatalf("turn on: %d %v", code, out)
	}
	if got := passOf(t, w, learner); got.cancelled {
		t.Errorf("on again: %+v", got)
	}
}

// The number that pays can be anybody's, typed at the moment of paying (the owner's rule of 2 January 2027): a learner
// needs no saved number, the provider asks the number typed, and nothing is saved that the learner didn't ask to save.
func TestALearnersPassIsPaidFromAnyNumberTyped(t *testing.T) {
	w, _, _ := payWorld(t)
	plan := testPlan(t, w, "learner", 50_000)
	learner := w.Person("student", "", 0)
	joined(t, w, learner, -60)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_pass_orders WHERE learner_id = $1`, learner)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, learner)
	})

	for _, c := range []struct{ typed, phone, method string }{
		{"0772 000 222", "+256772000222", "mtn_momo"},
		{"+256 701 000 333", "+256701000333", "airtel_money"},
	} {
		code, out := w.Call(learner, http.MethodPost, passPath, map[string]any{"plan": plan, "billing": "Monthly", "phone": c.typed})
		if code != http.StatusAccepted || out["status"] != "pending" {
			t.Fatalf("pay from %s: %d %v", c.typed, code, out)
		}
		var phone, method string
		if err := w.Pool.QueryRow(t.Context(), `SELECT phone, method FROM access_pass_orders WHERE learner_id = $1 ORDER BY id DESC LIMIT 1`,
			learner).Scan(&phone, &method); err != nil {
			t.Fatal(err)
		}
		if phone != c.phone || method != c.method {
			t.Errorf("typed %s: asked %s by %s", c.typed, phone, method)
		}
	}
	var saved int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM payment_methods WHERE holder_id = $1`, learner).Scan(&saved); err != nil {
		t.Fatal(err)
	}
	if saved != 0 {
		t.Errorf("paying saved %d numbers, want none", saved)
	}

	for name, body := range map[string]map[string]any{
		"a number no network has": {"plan": plan, "billing": "Monthly", "phone": "0312 000 222"},
		"too few digits":          {"plan": plan, "billing": "Monthly", "phone": "0772 00"},
		"no number at all":        {"plan": plan, "billing": "Monthly"},
	} {
		if code, out := w.Call(learner, http.MethodPost, passPath, body); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
}
