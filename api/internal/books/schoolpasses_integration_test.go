package books_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// asking is a school with a head teacher and two learners, whose parents can be asked to pay.
type asking struct {
	t                        *testing.T
	w                        *testkit.World
	h                        *books.Handler
	school, head, amina, joy int64
	plan                     string
	mpesa                    *refunding
}

// refunding is a sandbox provider that keeps what it was last asked to give back.
type refunding struct {
	finance.Sandbox
	minor    int64
	currency string
}

func (r *refunding) Refund(ctx context.Context, ref string, minor int64, currency string) (string, error) {
	r.minor, r.currency = minor, currency
	return r.Sandbox.Refund(ctx, ref, minor, currency)
}

func newAsking(t *testing.T, country string, methods ...string) asking {
	t.Helper()
	w := testkit.New(t)
	providers := map[string]finance.Provider{}
	mpesa := &refunding{}
	for _, m := range methods {
		providers[m] = finance.Sandbox{}
		if m == "mpesa" {
			providers[m] = mpesa
		}
	}
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithPayments(providers))
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	w.Router = r
	a := asking{t: t, w: w, h: h, school: w.School("Hill School"), plan: testPlan(t, w, "learner", 60_000), mpesa: mpesa}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE institutions_institution SET country_code = $2 WHERE id = $1`, a.school, country); err != nil {
		t.Fatal(err)
	}
	a.head = w.Person("institution", "headteacher", a.school)
	a.amina, a.joy = w.Person("student", "student", a.school), w.Person("student", "student", a.school)
	joined(t, w, a.amina, -60)
	joined(t, w, a.joy, -60)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM access_pass_orders WHERE learner_id = ANY($1)`, `DELETE FROM access_subscriptions WHERE user_id = ANY($1)`, `DELETE FROM school_parent_phones WHERE learner_id = ANY($1)`} {
			_, _ = w.Pool.Exec(context.Background(), q, []int64{a.amina, a.joy})
		}
	})
	return a
}

func (a asking) path(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/learner-plans/%s", a.school, rest)
}

func (a asking) phone(who, learner int64, number string) (int, map[string]any) {
	return a.w.Call(who, http.MethodPut, a.path(fmt.Sprintf("phones/%d/", learner)), map[string]any{"phone": number})
}

func (a asking) send(who int64, billing string, learners ...int64) (int, map[string]any) {
	list := []map[string]any{}
	for _, l := range learners {
		list = append(list, map[string]any{"learner_id": l, "plan": a.plan, "billing": billing})
	}
	return a.w.Call(who, http.MethodPost, a.path("requests/"), map[string]any{"agreed": true, "learners": list})
}

func (a asking) of(learner int64) map[string]any {
	a.t.Helper()
	code, body := a.w.Call(a.head, http.MethodGet, a.path(fmt.Sprintf("?learner=%d", learner)), nil)
	list, _ := body["learners"].([]any)
	if code != http.StatusOK || len(list) != 1 {
		a.t.Fatalf("the learner's plan = %d %v", code, body)
	}
	return list[0].(map[string]any)
}

func (a asking) wants(learner int64, status, reason string) map[string]any {
	a.t.Helper()
	l := a.of(learner)
	if l["status"] != status || l["reason"] != reason {
		a.t.Errorf("status = %v (%v), want %s (%s)", l["status"], l["reason"], status, reason)
	}
	return l
}

func TestASchoolAsksAParentWhoPaysFromTheirPhone(t *testing.T) {
	a := newAsking(t, "UG", "mtn_momo", "airtel_money")
	a.wants(a.amina, "no_phone", "")
	if code, body := a.phone(a.head, a.amina, "0414 123 456"); code != http.StatusBadRequest {
		t.Errorf("a landline = %d %v, want 400", code, body)
	}
	if code, body := a.phone(a.head, a.amina, "0772 410 226"); code != http.StatusOK {
		t.Fatalf("add the number = %d %v", code, body)
	}
	if l := a.wants(a.amina, "not_asked", ""); l["phone"] != "+256772410226" || l["network"] != "MTN" || l["can_ask"] != true {
		t.Errorf("the learner with a number: %v", l)
	}
	if code, body := a.send(a.head, "Termly", a.amina); code != http.StatusAccepted {
		t.Fatalf("ask = %d %v", code, body)
	}
	if l := a.wants(a.amina, "waiting", ""); l["amount"] != 216_000.0 || l["can_ask"] != false {
		t.Errorf("while the parent decides: %v", l)
	}
	if code, _ := a.send(a.head, "Termly", a.amina); code != http.StatusConflict {
		t.Errorf("asking twice at once = %d, want 409", code)
	}
	var plans int
	if err := a.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM access_subscriptions WHERE user_id = $1 AND paid_until IS NOT NULL`, a.amina).Scan(&plans); err != nil || plans != 0 {
		t.Fatalf("a plan was opened before anybody paid: %d %v", plans, err)
	}

	parent := a.w.Person("parent", "parent", a.school)
	a.w.LinkParent(parent, a.amina, "approved")
	ref, amount := orderRef(t, a.w, a.amina)
	if err := a.h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	if n := a.w.Notes(parent, "plan_paid"); n != 1 {
		t.Errorf("the parent was told %d times, want once", n)
	}
	until := eatToday().AddDate(0, 4, 0).Format(time.DateOnly)
	if l := a.wants(a.amina, "paid", ""); l["paid_until"] != until || l["can_ask"] != false {
		t.Errorf("once paid: %v, want until %s", l, until)
	}
	if n := a.w.Notes(a.amina, "plan_paid"); n != 1 {
		t.Errorf("the learner was told %d times, want once", n)
	}
	if code, _ := a.send(a.head, "Termly", a.amina); code != http.StatusConflict {
		t.Errorf("asking for a plan already paid = %d, want 409", code)
	}
}

// A sponsor or a relative may pay from their own phone, for more than one learner (Edwin, 2 January 2027).
func TestOneNumberMayPayForSeveralLearners(t *testing.T) {
	a := newAsking(t, "UG", "mtn_momo", "airtel_money")
	for _, l := range []int64{a.amina, a.joy} {
		if code, body := a.phone(a.head, l, "0701 553 904"); code != http.StatusOK {
			t.Fatalf("keep the sponsor's number = %d %v", code, body)
		}
	}
	if code, body := a.send(a.head, "Monthly", a.amina, a.joy); code != http.StatusAccepted {
		t.Fatalf("ask the sponsor for both = %d %v", code, body)
	}
	ref, amount := orderRef(t, a.w, a.joy)
	if err := a.h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	a.wants(a.joy, "paid", "")
	a.wants(a.amina, "waiting", "")
}

func TestAParentWhoDoesNotPayMayBeAskedAgain(t *testing.T) {
	a := newAsking(t, "UG", "mtn_momo", "airtel_money")
	a.phone(a.head, a.amina, "0701 553 904")
	a.send(a.head, "Monthly", a.amina)
	ref, amount := orderRef(t, a.w, a.amina)
	if err := a.h.Confirm(t.Context(), "sandbox", ref, false, amount, "UGX", "Not enough money"); err != nil {
		t.Fatal(err)
	}
	if l := a.wants(a.amina, "not_paid", "Not enough money"); l["can_ask"] != true {
		t.Errorf("after a refusal: %v", l)
	}
	if code, body := a.send(a.head, "Monthly", a.amina); code != http.StatusAccepted {
		t.Fatalf("ask again = %d %v", code, body)
	}
	if _, err := a.w.Pool.Exec(t.Context(), `UPDATE access_pass_orders SET created_at = created_at - interval '11 minutes' WHERE learner_id = $1`, a.amina); err != nil {
		t.Fatal(err)
	}
	a.wants(a.amina, "not_paid", "No answer yet")
	// A parent who enters the PIN late still gets what they paid for.
	ref, amount = orderRef(t, a.w, a.amina)
	if err := a.h.Confirm(t.Context(), "sandbox", ref, true, amount, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	a.wants(a.amina, "paid", "")
}

func TestAKenyanParentIsAskedInKenyanShillingsThroughMPesa(t *testing.T) {
	a := newAsking(t, "KE", "mpesa", "airtel_money")
	sample(t, a.w, `INSERT INTO maple_fx_rates (currency, per_ugx) VALUES ('KES', $1) ON CONFLICT (currency) DO UPDATE SET per_ugx = EXCLUDED.per_ugx`,
		`DELETE FROM maple_fx_rates WHERE currency = 'KES' AND per_ugx = $1`, 0.0348)
	a.phone(a.head, a.amina, "0712 345 678")
	if code, body := a.send(a.head, "Termly", a.amina); code != http.StatusAccepted || body["currency"] != "KES" {
		t.Fatalf("ask = %d %v", code, body)
	}
	// 216,000 Uganda shillings at 0.0348 is KES 7,517, asked for in cents.
	if l := a.wants(a.amina, "waiting", ""); l["network"] != "M-Pesa" || l["amount"] != 7_517.0 {
		t.Errorf("the Kenyan request: %v", l)
	}
	ref, inUGX := orderRef(t, a.w, a.amina)
	if err := a.h.Confirm(t.Context(), "sandbox", ref, true, inUGX, "UGX", ""); err == nil {
		t.Error("a confirmation in Uganda shillings settled a Kenyan request")
	}
	if err := a.h.Confirm(t.Context(), "sandbox", ref, true, 751_700, "KES", ""); err != nil {
		t.Fatal(err)
	}
	a.wants(a.amina, "paid", "")
	var currency, method, provider string
	var minor int64
	if err := a.w.Pool.QueryRow(t.Context(), `SELECT p.charged_currency, p.charged_minor, p.method, p.provider FROM maple_payments p
		JOIN access_subscriptions s ON s.id = p.subscription_id WHERE s.user_id = $1`, a.amina).Scan(&currency, &minor, &method, &provider); err != nil {
		t.Fatal(err)
	}
	if currency != "KES" || minor != 751_700 || method != "mpesa" || provider != "M-Pesa" {
		t.Errorf("Maple's payment = %s %d by %s (%s)", currency, minor, method, provider)
	}
	// A refund gives back shillings of the kind the parent paid.
	maker, checker := a.w.Person("admin", "", 0), a.w.Person("admin", "", 0)
	var payment int64
	if err := a.w.Pool.QueryRow(t.Context(), `SELECT p.id FROM maple_payments p JOIN access_subscriptions s ON s.id = p.subscription_id WHERE s.user_id = $1`, a.amina).Scan(&payment); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM maple_payment_refunds WHERE payment_id = $1`, `DELETE FROM maple_refund_requests WHERE payment_id = $1`} {
			_, _ = a.w.Pool.Exec(context.Background(), q, payment)
		}
	})
	_, out := onPayment(a.w, maker, payment, "refund", map[string]any{"amount_ugx": 108_000, "reason": "Paid twice"})
	if code, done := approveRefund(t, a.w, checker, out, "approve"); code != http.StatusOK {
		t.Fatalf("refund = %d %v", code, done)
	}
	if a.mpesa.currency != "KES" || a.mpesa.minor != 375_850 {
		t.Errorf("the refund sent back %s %d, want KES 375850", a.mpesa.currency, a.mpesa.minor)
	}
	// Once the paid days are over, Maple's own retry leaves the parent to the school instead of charging Uganda shillings.
	var sub int64
	if err := a.w.Pool.QueryRow(t.Context(), `UPDATE access_subscriptions SET paid_until = current_date - 3, renews_on = current_date - 3, failed_attempts = 1 WHERE user_id = $1 RETURNING id`, a.amina).Scan(&sub); err != nil {
		t.Fatal(err)
	}
	if code, body := a.w.Call(maker, http.MethodPost, fmt.Sprintf("/api/v1/command/subscriptions/%d/retry/", sub), nil); code != http.StatusConflict || body["code"] != "school_asks" {
		t.Errorf("Maple's own retry = %d %v, want 409 school_asks", code, body)
	}
}

func TestOnlyTheSchoolAsksAndOnlyForItsOwnLearners(t *testing.T) {
	a := newAsking(t, "UG", "mtn_momo")
	a.phone(a.head, a.amina, "0772 410 226")
	other := a.w.School("Another School")
	outsider := a.w.Person("student", "student", other)
	for who, person := range map[string]int64{
		"another school's head": a.w.Person("institution", "headteacher", other), "a teacher": a.w.Person("teacher", "teacher", a.school), "the learner": a.amina,
	} {
		if code, _ := a.w.Call(person, http.MethodGet, a.path(""), nil); code != http.StatusForbidden {
			t.Errorf("%s reads the plans = %d, want 403", who, code)
		}
		if code, _ := a.send(person, "Monthly", a.amina); code != http.StatusForbidden {
			t.Errorf("%s asks a parent = %d, want 403", who, code)
		}
		if code, _ := a.phone(person, a.amina, "0772 000 000"); code != http.StatusForbidden {
			t.Errorf("%s changes the number = %d, want 403", who, code)
		}
	}
	if code, _ := a.phone(a.head, outsider, "0772 410 227"); code != http.StatusNotFound {
		t.Errorf("a learner of another school = %d, want 404", code)
	}
	// One learner who can't be asked stops the whole press, so nobody is charged by half.
	if code, _ := a.send(a.head, "Monthly", a.amina, a.joy); code != http.StatusConflict {
		t.Errorf("one without a number = %d, want 409", code)
	}
	a.wants(a.amina, "not_asked", "")
	if code, _ := a.send(a.head, "Monthly", a.amina, a.amina); code == http.StatusAccepted {
		t.Error("a learner named twice was asked for")
	}
	if code, body := a.w.Call(a.head, http.MethodPost, a.path("requests/"), map[string]any{"agreed": false,
		"learners": []map[string]any{{"learner_id": a.amina, "plan": a.plan, "billing": "Monthly"}}}); code != http.StatusBadRequest || body["code"] != "not_agreed" {
		t.Errorf("without saying the parents agreed = %d %v", code, body)
	}
}

func TestNobodyIsAskedWhereNoNetworkIsConnected(t *testing.T) {
	a := newAsking(t, "UG")
	a.phone(a.head, a.amina, "0772 410 226")
	if code, body := a.w.Call(a.head, http.MethodGet, a.path(""), nil); code != http.StatusOK || body["closed"] == "" {
		t.Errorf("the page = %d, closed %q", code, body["closed"])
	}
	if code, _ := a.send(a.head, "Monthly", a.amina); code != http.StatusServiceUnavailable {
		t.Errorf("ask = %d, want 503", code)
	}
}
