package schoolplan_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, other, head, registrar, teacher int64
	launch, growth, enterprise              string
}

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func scalar[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// setup gives a school a 90-day term with 60 days left, three plans like Maple's (Launch, Growth and Enterprise in
// version 2026-11), a Growth contract paid to the end of the term, and a headteacher, registrar and teacher.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	schoolplan.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	books.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Plan School")
	s.other = w.School("Other Plan School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.registrar = w.Person("teacher", "registrar", s.school)
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	exec(t, w, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES ((now() AT TIME ZONE 'Africa/Kampala')::date - 30, (now() AT TIME ZONE 'Africa/Kampala')::date + 60, true, $1, 'Term 3 2026')`, s.school)
	s.launch, s.growth, s.enterprise = fmt.Sprintf("t%d-launch", s.school), fmt.Sprintf("t%d-growth", s.school), fmt.Sprintf("t%d-enterprise", s.school)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM maple_invoices WHERE school_id = ANY($1)`,
			`DELETE FROM access_subscriptions WHERE school_id = ANY($1)`,
		} {
			if _, err := w.Pool.Exec(ctx, q, []int64{s.school, s.other}); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		for _, q := range []string{`DELETE FROM school_plan_versions WHERE plan_id = ANY($1)`, `DELETE FROM access_plans WHERE id = ANY($1)`} {
			if _, err := w.Pool.Exec(ctx, q, []string{s.launch, s.growth, s.enterprise}); err != nil {
				t.Errorf("cleanup plans: %v", err)
			}
		}
	})
	for n, p := range []struct {
		id, name                             string
		price, learners, live, storage, flow int64
	}{
		{s.launch, "Maple Launch", 1_500_000, 300, 40, 150, 100},
		{s.growth, "Maple Growth", 3_500_000, 700, 100, 300, 200},
		{s.enterprise, "Maple Enterprise", 7_500_000, 1500, 250, 750, 500},
	} {
		exec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, position) VALUES ($1, 'school', $2, $3, true, $4)`,
			p.id, p.name, p.price/4, n+1)
		exec(t, w, `INSERT INTO school_plan_versions (plan_id, version, price_term_minor, learners, live_sessions, storage_gb, streaming_gb, effective, highlights)
			VALUES ($1, '2026-11', $2, $3, $4, $5, $6, '2026-11-01', ARRAY['Priority support'])`, p.id, p.price, p.learners, p.live, p.storage, p.flow)
	}
	exec(t, w, `INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, plan_version, paid_until, tier, billing,
			started_on, renews_on, reference, pay_method, billing_contact, billing_email, tin)
		VALUES ('school', $1, (now() AT TIME ZONE 'Africa/Kampala')::date - 200, $2, '2026-11', (now() AT TIME ZONE 'Africa/Kampala')::date + 60, 'premium', 'Termly', (now() AT TIME ZONE 'Africa/Kampala')::date - 200,
			(now() AT TIME ZONE 'Africa/Kampala')::date + 60, 'SCH-'||lpad(($1::bigint % 1000000)::text, 6, '0'), 'bank_transfer', 'Mr. James Kato', 'accounts@school.example', '1000-2345-67')`,
		s.school, s.growth)
	return s
}

// invoice raises an issued institution invoice for a school's term, paid in full when paid is true.
func invoice(t *testing.T, s world, school int64, number, period string, paid bool) {
	t.Helper()
	id := scalar[int64](t, s.World, `INSERT INTO maple_invoices (number, kind, customer, issued_on, due_on, school_id, period)
		VALUES ($1, 'Institution', 'Plan School', (now() AT TIME ZONE 'Africa/Kampala')::date - 40, (now() AT TIME ZONE 'Africa/Kampala')::date - 26, $2, $3) RETURNING id`, number, school, period)
	exec(t, s.World, `INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_minor)
		VALUES ($1, 1, 'Maple Growth', 1, 3500000)`, id)
	if paid {
		exec(t, s.World, `INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_minor, method, paid_on)
			VALUES ($1, 'RCT-'||to_char((now() AT TIME ZONE 'Africa/Kampala')::date, 'YYYYMMDD')||'-'||right($2, 3)||'-1', 3500000, 'Bank Transfer', (now() AT TIME ZONE 'Africa/Kampala')::date - 30)`, id, number)
	}
}

func path(school int64, rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/subscription/%s", school, rest)
}

func (s world) page(t *testing.T, who int64) map[string]any {
	t.Helper()
	code, out := s.Call(who, http.MethodGet, path(s.school, ""), nil)
	if code != http.StatusOK {
		t.Fatalf("subscription page: %d %v", code, out)
	}
	return out
}

func number(t *testing.T, m map[string]any, keys ...string) float64 {
	t.Helper()
	var v any = m
	for _, k := range keys {
		v = v.(map[string]any)[k]
	}
	f, ok := v.(float64)
	if !ok {
		t.Fatalf("%v is %v", keys, v)
	}
	return f
}

func TestOnlyTheSchoolsLeadersAndRegistrarSeeItsPlan(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.teacher, http.MethodGet, path(s.school, ""), nil); code != http.StatusForbidden {
		t.Fatalf("a teacher reads the plan: %d", code)
	}
	outsider := s.Person("teacher", "headteacher", s.other)
	if code, _ := s.Call(outsider, http.MethodGet, path(s.school, ""), nil); code != http.StatusForbidden {
		t.Fatalf("another school's head reads it: %d", code)
	}
	s.page(t, s.registrar)
}

func TestThePageShowsTheContractTermLearnersUsageAndInvoices(t *testing.T) {
	s := setup(t)
	for range 3 {
		s.Person("student", "student", s.school)
	}
	gone := s.Person("student", "student", s.school)
	exec(t, s.World, `UPDATE institutions_institutionmembership SET status = 'archived' WHERE user_id = $1`, gone)
	term := scalar[int64](t, s.World, `SELECT id FROM scheduling_academicterm WHERE institution_id = $1`, s.school)
	exec(t, s.World, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES
		($1, 'subscription', 'licensed', $2, 483), ($1, 'subscription', 'duplicates', $2, 9),
		($1, 'subscription', 'live_sessions', $2, 42), ($1, 'subscription', 'streaming_mb', $2, 98304)`, s.school, term)
	invoice(t, s, s.school, "INV-20260825-312", "Term 3 2026", true)
	invoice(t, s, s.other, "INV-20260825-313", "Term 3 2026", true)

	p := s.page(t, s.head)
	if p["status"] != "Active" || p["contract"].(map[string]any)["plan_id"] != s.growth {
		t.Fatalf("status and contract: %v %v", p["status"], p["contract"])
	}
	if p["term"].(map[string]any)["label"] != "Term 3 2026" {
		t.Fatalf("term: %v", p["term"])
	}
	if got := number(t, p, "learners", "licensed"); got != 486 {
		t.Fatalf("licensed learners: %v", got)
	}
	if got := number(t, p, "learners", "archived"); got != 1 {
		t.Fatalf("archived: %v", got)
	}
	if got := number(t, p, "learners", "teachers"); got != 1 {
		t.Fatalf("teachers: %v", got)
	}
	if number(t, p, "usage", "live_sessions") != 42 || number(t, p, "usage", "streaming_gb") != 96 {
		t.Fatalf("usage: %v", p["usage"])
	}
	if plans := p["plans"].([]any); len(plans) != 3 || number(t, plans[1].(map[string]any), "price_ugx") != 3_500_000 {
		t.Fatalf("plans: %v", p["plans"])
	}
	if h := p["plans"].([]any)[1].(map[string]any)["highlights"]; fmt.Sprint(h) != "[Priority support]" {
		t.Errorf("a plan version lists what it offers: %v", h)
	}
	inv := p["invoices"].([]any)
	if len(inv) != 1 || inv[0].(map[string]any)["number"] != "INV-20260825-312" || inv[0].(map[string]any)["status"] != "Paid" {
		t.Fatalf("invoices: %v", inv)
	}
	up := p["upcoming"].(map[string]any)
	if up["period"] != "Term 1 2027" || number(t, up, "amount_ugx") != 3_500_000 || up["payable"] != false {
		t.Fatalf("upcoming: %v", up)
	}
	b := p["billing"].(map[string]any)
	if b["cycle"] != "Termly" || b["method"] != "Bank transfer" || b["tin"] != "1000-2345-67" {
		t.Fatalf("billing: %v", b)
	}
	if p["can_change"] != true {
		t.Fatalf("the head changes the plan: %v", p["can_change"])
	}
	if s.page(t, s.registrar)["can_change"] != false {
		t.Fatal("the registrar changes the plan")
	}
}

func TestBillingSettingsAreCheckedAndKept(t *testing.T) {
	s := setup(t)
	bad := map[string]any{"contact": "Ms. Ruth Achieng", "email": "not an email", "tin": "1000-2345-67", "cycle": "Termly", "method": "Card"}
	if code, out := s.Call(s.registrar, http.MethodPut, path(s.school, "billing/"), bad); code != http.StatusBadRequest {
		t.Fatalf("a bad email: %d %v", code, out)
	}
	ok := map[string]any{"contact": "Ms. Ruth Achieng", "email": "bursar@school.example", "tin": "1000-2345-67", "cycle": "Annual", "method": "Mobile Money"}
	code, out := s.Call(s.registrar, http.MethodPut, path(s.school, "billing/"), ok)
	if code != http.StatusOK {
		t.Fatalf("billing: %d %v", code, out)
	}
	b := out["billing"].(map[string]any)
	if b["contact"] != "Ms. Ruth Achieng" || b["cycle"] != "Annual" || b["method"] != "Mobile Money" {
		t.Fatalf("saved billing: %v", b)
	}
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM access_subscription_events e JOIN access_subscriptions a ON a.id = e.subscription_id
		WHERE a.school_id = $1 AND e.kind = 'billing'`, s.school); n != 1 {
		t.Fatalf("billing events: %d", n)
	}
}

func TestAnUpgradeChargesTheRestOfTheTermAndADowngradeWaitsForRenewal(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.registrar, http.MethodPost, path(s.school, "change/"), map[string]any{"plan_id": s.enterprise}); code != http.StatusForbidden {
		t.Fatalf("the registrar changes the plan: %d", code)
	}
	code, out := s.Call(s.head, http.MethodPost, path(s.school, "change/"), map[string]any{"plan_id": s.enterprise})
	if code != http.StatusOK {
		t.Fatalf("upgrade: %d %v", code, out)
	}
	// (7.5M - 3.5M) for 60 of the term's 90 days.
	if out["kind"] != "upgrade" || number(t, out, "charge_now_ugx") != 2_666_667 {
		t.Fatalf("upgrade answer: %v", out)
	}
	p := out["page"].(map[string]any)
	if p["contract"].(map[string]any)["plan_id"] != s.enterprise || number(t, p, "upcoming", "amount_ugx") != 7_500_000+2_666_667 {
		t.Fatalf("after the upgrade: %v %v", p["contract"], p["upcoming"])
	}
	code, out = s.Call(s.head, http.MethodPost, path(s.school, "change/"), map[string]any{"plan_id": s.launch})
	if code != http.StatusOK || out["kind"] != "downgrade" || number(t, out, "charge_now_ugx") != 0 {
		t.Fatalf("downgrade: %d %v", code, out)
	}
	p = out["page"].(map[string]any)
	if p["contract"].(map[string]any)["plan_id"] != s.enterprise || p["pending"].(map[string]any)["plan_id"] != s.launch {
		t.Fatalf("the downgrade waits: %v %v", p["contract"], p["pending"])
	}
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "change/"), map[string]any{"plan_id": "school-plus"}); code != http.StatusBadRequest {
		t.Fatalf("a plan not sold to schools by the term: %d %v", code, out)
	}
}

func TestASeatRequestIsKeptOnceADay(t *testing.T) {
	s := setup(t)
	for range 2 {
		code, out := s.Call(s.head, http.MethodPost, path(s.school, "seats/"), map[string]any{})
		if code != http.StatusOK || !strings.Contains(out["detail"].(string), "account manager") {
			t.Fatalf("seats: %d %v", code, out)
		}
	}
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM access_subscription_events e JOIN access_subscriptions a ON a.id = e.subscription_id
		WHERE a.school_id = $1 AND e.kind = 'seat_request'`, s.school); n != 1 {
		t.Fatalf("seat requests: %d", n)
	}
}

func TestASchoolOpensOnlyItsOwnInvoices(t *testing.T) {
	s := setup(t)
	invoice(t, s, s.school, "INV-20260825-322", "Term 3 2026", false)
	invoice(t, s, s.other, "INV-20260825-323", "Term 3 2026", false)
	req := httptest.NewRequest(http.MethodGet, path(s.school, "invoices/INV-20260825-322/pdf/"), nil)
	code, body := s.Raw(s.registrar, req)
	if code != http.StatusOK || !strings.HasPrefix(body, "%PDF") {
		t.Fatalf("own invoice pdf: %d %.40s", code, body)
	}
	req = httptest.NewRequest(http.MethodGet, path(s.school, "invoices/INV-20260825-323/pdf/"), nil)
	if code, _ := s.Raw(s.registrar, req); code != http.StatusNotFound {
		t.Fatalf("another school's invoice: %d", code)
	}
	code, out := s.Call(s.registrar, http.MethodPost, path(s.school, "invoices/INV-20260825-322/link/"), map[string]any{})
	if code != http.StatusCreated || !strings.HasPrefix(out["path"].(string), "/pay/") {
		t.Fatalf("pay link: %d %v", code, out)
	}
	if code, _ := s.Call(s.teacher, http.MethodPost, path(s.school, "invoices/INV-20260825-322/link/"), map[string]any{}); code != http.StatusForbidden {
		t.Fatalf("a teacher asks for a pay link: %d", code)
	}
}
