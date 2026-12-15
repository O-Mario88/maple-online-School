package access

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	q := dbgen.New(w.Pool)
	for i, p := range []dbgen.UpsertAccessPlanParams{
		{ID: "test-basic", Payer: "learner", Name: "Basic", Tier: pgtype.Text{String: "basic", Valid: true}, MonthlyMinor: 60000, Currency: "UGX"},
		{ID: "test-pro", Payer: "learner", Name: "Pro Study Pass", Tier: pgtype.Text{String: "pro", Valid: true}, MonthlyMinor: 90000, Currency: "UGX", Popular: true},
		{ID: "test-school", Payer: "school", Name: "School Standard", MonthlyMinor: 3000, Currency: "UGX"},
	} {
		p.Position = int32(-100 + i) // ahead of any plans already in the database
		p.Features = []string{"Everything open"}
		if err := q.UpsertAccessPlan(context.Background(), p); err != nil {
			t.Fatal(err)
		}
	}
	// Registered before testkit's own cleanup runs (cleanups run last-first), so people can be removed.
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE plan_id LIKE 'test-%' OR user_id IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_plans WHERE id LIKE 'test-%'`)
	})
	return w, q
}

func get(t *testing.T, w *testkit.World, user int64, query string) (int, map[string]any) {
	t.Helper()
	return w.Call(user, http.MethodGet, "/api/v1/access/?"+query, nil)
}

func TestANewLearnerIsInTheirFreeMonthWithThePlansOnSale(t *testing.T) {
	w, q := newWorld(t)
	school := w.School("Access School")
	learner := w.Person("student", "student", school)

	code, res := get(t, w, learner, "payer=learner")
	if code != http.StatusOK || res["phase"] != "trial" {
		t.Fatalf("a new learner is in their free month: %d %v", code, res)
	}
	if left := res["days_left"].(float64); left < 28 || left > 31 {
		t.Errorf("a whole month is left: %v", left)
	}
	var ids []string
	for _, p := range res["plans"].([]any) {
		ids = append(ids, p.(map[string]any)["id"].(string))
	}
	if len(ids) < 2 || ids[0] != "test-basic" || ids[1] != "test-pro" {
		t.Errorf("the learner plans, in order: %v", ids)
	}

	paid := time.Now().AddDate(0, 1, 0)
	err := q.UpsertPersonSubscription(context.Background(), dbgen.UpsertPersonSubscriptionParams{
		Payer: "learner", UserID: pgtype.Int8{Int64: learner, Valid: true}, TrialStart: pgtype.Date{Time: time.Now().AddDate(0, -2, 0), Valid: true},
		PlanID: pgtype.Text{String: "test-pro", Valid: true}, PaidUntil: pgtype.Date{Time: paid, Valid: true}, Tier: pgtype.Text{String: "pro", Valid: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, res := get(t, w, learner, "payer=learner"); res["phase"] != "paid" || res["tier"] != "pro" || res["plan"] != "test-pro" {
		t.Errorf("a paid learner has their plan: %v", res)
	}
	// The Billing page shows how the plan is billed, when it renews and whether it will.
	renews := time.Now().AddDate(0, 4, 0).Format(time.DateOnly)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET billing = 'Termly', renews_on = $2 WHERE user_id = $1`, learner, renews); err != nil {
		t.Fatal(err)
	}
	if _, res := get(t, w, learner, "payer=learner"); res["billing"] != "Termly" || res["renews_on"] != renews || res["auto_renew"] != true {
		t.Errorf("a learner's billing: %v", res)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET cancelled_on = current_date, cancel_reason = 'Test' WHERE user_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if _, res := get(t, w, learner, "payer=learner"); res["auto_renew"] != false {
		t.Errorf("a cancelled plan won't renew: %v", res)
	}
	// A cheaper pass the learner chose waits for the renewal date.
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET next_plan_id = 'test-basic', next_billing = 'Monthly' WHERE user_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if _, res := get(t, w, learner, "payer=learner"); res["next_plan"] != "test-basic" || res["next_billing"] != "Monthly" {
		t.Errorf("the pass waiting for renewal: %v", res)
	}
}

func TestASchoolsPlanIsForItsStaff(t *testing.T) {
	w, _ := newWorld(t)
	school := w.School("Access School")
	head := w.Person("institution", "headteacher", school)
	outsider := w.Person("institution", "headteacher", w.School("Another School"))
	parent := w.Person("parent", "", 0)

	code, res := get(t, w, head, "payer=school&school="+strconv.FormatInt(school, 10))
	if code != http.StatusOK || res["phase"] != "trial" || len(res["plans"].([]any)) == 0 {
		t.Errorf("the headteacher sees the school's free month and plans: %d %v", code, res)
	}
	if code, _ := get(t, w, outsider, "payer=school&school="+strconv.FormatInt(school, 10)); code != http.StatusForbidden {
		t.Errorf("another school's staff can't see it: %d", code)
	}
	if code, _ := get(t, w, head, "payer=school"); code != http.StatusBadRequest {
		t.Errorf("a school's plan needs the school: %d", code)
	}
	if code, _ := get(t, w, parent, "payer=learner"); code != http.StatusForbidden {
		t.Errorf("a parent holds no learner plan of their own: %d", code)
	}
	if code, _ := get(t, w, head, "payer=nobody"); code != http.StatusBadRequest {
		t.Errorf("payer is learner, teacher or school: %d", code)
	}
}
