package learnerbilling

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type billingWorld struct {
	w                 *testkit.World
	learner, other    int64
	teacher, guardian int64
}

func newBillingWorld(t *testing.T) billingWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser, true).Mount(r)
	w.Router = r
	school := w.School("Billing Test School")
	bw := billingWorld{
		w:        w,
		learner:  w.Person("student", "student", school),
		other:    w.Person("student", "student", school),
		teacher:  w.Person("teacher", "teacher", school),
		guardian: w.Person("parent", "parent", school),
	}
	// Ensure learner access plans exist in the test database.
	ctx := context.Background()
	for i, p := range []struct {
		id, name, blurb string
		monthly         int64
		popular         bool
	}{
		{"basic", "Basic", "Recorded lessons, past papers and digital library.", 60000, false},
		{"pro", "Pro Study Pass", "Live classes, assignments and step-by-step past paper solutions.", 90000, true},
		{"premium", "Premium + Tutoring", "Everything in Pro, plus a private tutor and video explainers.", 150000, false},
	} {
		_, err := w.Pool.Exec(ctx, `
			INSERT INTO access_plans (id, payer, name, short, tier, monthly_minor, currency, blurb, features, popular, position, active)
			VALUES ($1, 'learner', $2, $2, $1, $3, 'UGX', $4, '{}', $5, $6, true)
			ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, monthly_minor = EXCLUDED.monthly_minor, active = true`,
			p.id, p.name, p.monthly, p.blurb, p.popular, i)
		if err != nil {
			t.Fatalf("seed plan %s: %v", p.id, err)
		}
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_billing_purchases WHERE user_id IN ($1, $2)`, bw.learner, bw.other)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_payment_methods WHERE user_id IN ($1, $2)`, bw.learner, bw.other)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_billing_profiles WHERE user_id IN ($1, $2)`, bw.learner, bw.other)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM wallet_entries WHERE user_id IN ($1, $2)`, bw.learner, bw.other)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_payments WHERE recorded_by IN ($1, $2)`, bw.learner, bw.other)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE user_id IN ($1, $2)`, bw.learner, bw.other)
	})
	return bw
}

func TestBillingAuthorizationAndLifecycle(t *testing.T) {
	bw := newBillingWorld(t)

	// 1. Authorization boundaries
	if code, _ := bw.w.Call(0, http.MethodGet, prefix, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET: want 401, got %d", code)
	}
	if code, _ := bw.w.Call(bw.teacher, http.MethodGet, prefix, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	if code, _ := bw.w.Call(bw.guardian, http.MethodGet, prefix, nil); code != http.StatusForbidden {
		t.Fatalf("parent GET: want 403, got %d", code)
	}

	// 2. Initial GET returns plans & sandbox flag
	code, hub := bw.w.Call(bw.learner, http.MethodGet, prefix, nil)
	if code != http.StatusOK {
		t.Fatalf("learner GET: want 200, got %d (%v)", code, hub)
	}
	if sandbox, _ := hub["sandbox"].(bool); !sandbox {
		t.Fatalf("expected sandbox=true, got %v", hub["sandbox"])
	}
	plans, _ := hub["plans"].([]any)
	if len(plans) != 3 {
		t.Fatalf("expected 3 learner plans, got %d", len(plans))
	}

	// 3. Payment methods: validation, duplicate rejection, primary switch, isolation & delete
	if code, _ := bw.w.Call(bw.learner, http.MethodPost, prefix+"methods/", map[string]any{
		"kind": "mtn", "phone": "0701 987 654", // Airtel prefix on MTN -> invalid
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid MTN prefix: want 400, got %d", code)
	}

	code, m1 := bw.w.Call(bw.learner, http.MethodPost, prefix+"methods/", map[string]any{
		"kind": "mtn", "phone": "0772 123 456",
	})
	if code != http.StatusCreated {
		t.Fatalf("add MTN method: want 201, got %d (%v)", code, m1)
	}
	m1Obj := m1["method"].(map[string]any)
	m1ID := m1Obj["id"].(string)
	if m1Obj["sub"] != "+256 772 123 456" || m1Obj["primary"] != true {
		t.Fatalf("unexpected first method: %v", m1Obj)
	}

	// Duplicate number rejected with 409
	if code, _ := bw.w.Call(bw.learner, http.MethodPost, prefix+"methods/", map[string]any{
		"kind": "mtn", "phone": "+256772123456",
	}); code != http.StatusConflict {
		t.Fatalf("duplicate method: want 409, got %d", code)
	}

	// Add Airtel method and switch primary to it
	code, m2 := bw.w.Call(bw.learner, http.MethodPost, prefix+"methods/", map[string]any{
		"kind": "airtel", "phone": "0701 987 654",
	})
	if code != http.StatusCreated {
		t.Fatalf("add Airtel method: want 201, got %d", code)
	}
	m2ID := m2["method"].(map[string]any)["id"].(string)

	// Other learner cannot delete or promote learner's method
	if code, _ := bw.w.Call(bw.other, http.MethodDelete, prefix+"methods/"+m2ID+"/", nil); code != http.StatusNotFound {
		t.Fatalf("cross-learner delete: want 404, got %d", code)
	}

	if code, _ := bw.w.Call(bw.learner, http.MethodPost, prefix+"methods/"+m2ID+"/primary/", nil); code != http.StatusOK {
		t.Fatalf("set primary: want 200, got %d", code)
	}

	// 4. Sandbox credit pack purchase + idempotency
	payHeaders := map[string]string{"Idempotency-Key": "credits-pack-1"}
	code, pay1 := bw.w.CallWithHeaders(bw.learner, http.MethodPost, prefix+"payments/", map[string]any{
		"type":       "credits",
		"pack_index": 1, // 10 credits for 45,000 UGX
		"method_id":  m2ID,
	}, payHeaders)
	if code != http.StatusCreated {
		t.Fatalf("buy credits: want 201, got %d (%v)", code, pay1)
	}
	rec1 := pay1["receipt"].(map[string]any)
	if int64(rec1["amount"].(float64)) != 45000 {
		t.Fatalf("want 45000 UGX, got %v", rec1["amount"])
	}
	credits1 := pay1["hub"].(map[string]any)["credits"].(map[string]any)
	if int(credits1["balance"].(float64)) != 10 {
		t.Fatalf("want credit balance 10, got %v", credits1["balance"])
	}

	// Idempotent replay must NOT double-credit
	code, payReplay := bw.w.CallWithHeaders(bw.learner, http.MethodPost, prefix+"payments/", map[string]any{
		"type":       "credits",
		"pack_index": 1,
		"method_id":  m2ID,
	}, payHeaders)
	if code != http.StatusOK {
		t.Fatalf("idempotent replay: want 200, got %d", code)
	}
	if payReplay["receipt"].(map[string]any)["id"] != rec1["id"] {
		t.Fatalf("expected same receipt id on replay")
	}
	if int(payReplay["hub"].(map[string]any)["credits"].(map[string]any)["balance"].(float64)) != 10 {
		t.Fatalf("replay must not double-credit")
	}

	// 5. Study pass upgrade (term cycle: 150,000 * 3 * 0.9 = 405,000 UGX)
	code, planPay := bw.w.CallWithHeaders(bw.learner, http.MethodPost, prefix+"payments/", map[string]any{
		"type":      "plan",
		"plan":      "premium",
		"cycle":     "term",
		"method_id": m2ID,
	}, map[string]string{"Idempotency-Key": "plan-upgrade-1"})
	if code != http.StatusCreated {
		t.Fatalf("buy plan: want 201, got %d (%v)", code, planPay)
	}
	if int64(planPay["receipt"].(map[string]any)["amount"].(float64)) != 405000 {
		t.Fatalf("want 405000 UGX (term 10%% discount), got %v", planPay["receipt"].(map[string]any)["amount"])
	}
	cur := planPay["hub"].(map[string]any)["current"].(map[string]any)
	if cur["plan"] != "premium" || cur["cycle"] != "term" || cur["auto_renew"] != true {
		t.Fatalf("unexpected current plan after upgrade: %v", cur)
	}

	// 6. Schedule downgrade (premium -> basic) at renewal (no charge today)
	code, sw := bw.w.Call(bw.learner, http.MethodPost, prefix+"plan-switch/", map[string]any{
		"plan":  "basic",
		"cycle": "monthly",
	})
	if code != http.StatusOK {
		t.Fatalf("schedule downgrade: want 200, got %d (%v)", code, sw)
	}
	pending := sw["pending"].(map[string]any)
	if pending["plan"] != "basic" || pending["cycle"] != "monthly" {
		t.Fatalf("unexpected pending downgrade: %v", pending)
	}

	// 7. Toggle preferences (auto_renew=false, auto_topup_on=true)
	code, pref := bw.w.Call(bw.learner, http.MethodPatch, prefix+"preferences/", map[string]any{
		"auto_renew":    false,
		"auto_topup_on": true,
	})
	if code != http.StatusOK {
		t.Fatalf("patch preferences: want 200, got %d (%v)", code, pref)
	}
	if pref["current"].(map[string]any)["auto_renew"] != false {
		t.Fatalf("expected auto_renew=false")
	}
	if pref["credits"].(map[string]any)["auto"].(map[string]any)["on"] != true {
		t.Fatalf("expected auto_topup_on=true")
	}

	// 8. Delete primary method -> promotes remaining method m1 to primary
	code, del := bw.w.Call(bw.learner, http.MethodDelete, prefix+"methods/"+m2ID+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("delete method: want 200, got %d", code)
	}
	remaining := del["methods"].([]any)
	if len(remaining) != 1 || remaining[0].(map[string]any)["id"] != m1ID || remaining[0].(map[string]any)["primary"] != true {
		t.Fatalf("expected m1 promoted to primary, got %v", remaining)
	}
}
