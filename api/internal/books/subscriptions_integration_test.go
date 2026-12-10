package books_test

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const subscriptionsPath = "/api/v1/command/subscriptions/"

// testPlan puts a plan priced per payer on sale for the test and takes it away when it ends.
func testPlan(t *testing.T, w *testkit.World, payer string, monthlyUGX int64) string {
	t.Helper()
	id := fmt.Sprintf("t-%s-%d", payer, time.Now().UnixNano()%1_000_000_000)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, summary)
		VALUES ($1, $2, $3, $4, $2 = 'school', 'Test plan')`, id, payer, "Plan "+id, monthlyUGX); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE plan_id = $1`, id)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_plans WHERE id = $1`, id)
	})
	return id
}

// subscriptionsForward brings figures forward on the Subscriptions page for the test.
func subscriptionsForward(t *testing.T, w *testkit.World, rows map[[2]string]int64) {
	t.Helper()
	t.Cleanup(func() {
		for k := range rows {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'subscriptions' AND measure = $1 AND period = $2`, k[0], k[1])
		}
	})
	for k, amount := range rows {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('subscriptions', $1, $2, $3)`,
			k[0], k[1], amount); err != nil {
			t.Fatalf("bring forward %v: %v", k, err)
		}
	}
}

func subscriptionsPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, subscriptionsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("subscriptions: %d %v", code, page)
	}
	return page
}

// subscribedSchool is a new school on the plan, subscribed through the page.
func subscribedSchool(t *testing.T, w *testkit.World, admin int64, plan, billing string, trial bool) (int64, map[string]any) {
	t.Helper()
	school := w.School("Subscriber School")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE school_id = $1`, school)
	})
	var name string
	if err := w.Pool.QueryRow(t.Context(), `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&name); err != nil {
		t.Fatal(err)
	}
	code, out := w.Call(admin, http.MethodPost, subscriptionsPath, map[string]any{"name": name, "plan": plan, "billing": billing, "trial": trial})
	if code != http.StatusCreated {
		t.Fatalf("subscribe %s: %d %v", name, code, out)
	}
	return school, out
}

func subID(s map[string]any) string { return fmt.Sprint(int64(s["id"].(float64))) }

func onSubscription(w *testkit.World, admin int64, s map[string]any, step string, body any) (int, map[string]any) {
	return w.Call(admin, http.MethodPost, subscriptionsPath+subID(s)+"/"+step+"/", body)
}

func figure(page map[string]any, key string) float64 {
	return page["figures"].(map[string]any)[key].(float64)
}

func TestTheSubscriptionsPageBringsThePlatformsFiguresForward(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	today := eatToday()
	month, year := today.Format("2006-01"), today.Format("2006")
	before := subscriptionsPage(t, w, admin)

	subscriptionsForward(t, w, map[[2]string]int64{
		{"active", "all"}: 4_000, {"schools", "all"}: 1_500, {"learners", "all"}: 2_500, {"mrr", "all"}: 400_000_000,
		{"renewals", "all"}: 300, {"failed", "all"}: 40, {"trials_ending", "all"}: 50, {"plan:" + plan, "all"}: 1_000,
		{"cancelled", month}: 20, {"base", month}: 400_000_000, {"upgrades", month}: 20_000_000, {"downgrades", month}: 5_000_000,
		{"cancellations", month}: 9_000_000, {"base", year}: 4_000_000_000, {"mrr", month}: 1_000_000, {"arr", month}: 2_000_000,
		{"last_month:active", "all"}: 3_000,
	})
	subscribedSchool(t, w, admin, plan, "Annual", false)
	after := subscriptionsPage(t, w, admin)

	for key, want := range map[string]float64{"active": 4_001, "schools": 1_501, "mrr_ugx": 400_500_000, "renewals_due": 300, "failed": 40,
		"trials_ending": 50, "cancelled": 20} {
		if got := figure(after, key) - figure(before, key); got != want {
			t.Errorf("%s went up by %v, want %v", key, got, want)
		}
	}
	if got := figure(after, "arr_ugx") - figure(before, "arr_ugx"); got != 400_500_000*12 {
		t.Errorf("ARR went up by %v, want twelve months of MRR", got)
	}
	if got := after["figures"].(map[string]any)["last_month"].(map[string]any)["active"].(float64) - before["figures"].(map[string]any)["last_month"].(map[string]any)["active"].(float64); got != 3_000 {
		t.Errorf("last month's active went up by %v", got)
	}
	for _, p := range after["plans"].([]any) {
		if p := p.(map[string]any); p["id"] == plan && (p["subscribers"].(float64) != 1_001 || p["monthly_ugx"].(float64) != 500_000 || p["payer"] != "school") {
			t.Errorf("plan: %v", p)
		}
	}
	rev := after["revenue"].(map[string]any)
	if m := rev["month"].(map[string]any); m["upgrades"].(float64) < 20_000_000 || m["base"].(float64)-before["revenue"].(map[string]any)["month"].(map[string]any)["base"].(float64) != 400_500_000 {
		t.Errorf("this month: %v", m)
	}
	trend := after["trend"].([]any)
	if len(trend) != 12 || trend[11].(map[string]any)["period"] != month {
		t.Fatalf("trend: %v", trend)
	}
	if got := trend[11].(map[string]any)["arr_ugx"].(float64) - before["trend"].([]any)[11].(map[string]any)["arr_ugx"].(float64); got != 2_500_000 {
		t.Errorf("this month's ARR ÷ 12 went up by %v", got)
	}
}

func TestANewSchoolSubscriptionIsActiveWithAReference(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Termly", false)
	s := out["subscription"].(map[string]any)
	ends := eatToday().AddDate(0, 4, 0).Format(time.DateOnly)
	if s["status"] != "Active" || s["billing"] != "Termly" || s["renews_on"] != ends || s["amount_ugx"].(float64) != 2_000_000 ||
		!strings.HasPrefix(s["reference"].(string), "SCH-") || s["payer"] != "school" {
		t.Errorf("subscription: %v", s)
	}
	if has(subscriptionsPage(t, w, admin)["activity"], "note", "New school subscription: "+s["name"].(string)) == false {
		t.Error("the new subscription is not in the activity")
	}
	code, again := w.Call(admin, http.MethodPost, subscriptionsPath, map[string]any{"name": s["name"], "plan": plan, "billing": "Monthly"})
	if code != http.StatusConflict {
		t.Errorf("subscribing twice: %d %v", code, again)
	}
	code, nobody := w.Call(admin, http.MethodPost, subscriptionsPath, map[string]any{"name": "No Such School Anywhere", "plan": plan, "billing": "Monthly"})
	if code != http.StatusNotFound {
		t.Errorf("unknown school: %d %v", code, nobody)
	}
}

func TestATrialOpensEverythingForFourteenDaysWithoutAPayment(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Annual", true)
	s := out["subscription"].(map[string]any)
	if s["status"] != "Trial" || s["amount_ugx"].(float64) != 0 || s["renews_on"] != eatToday().AddDate(0, 0, 14).Format(time.DateOnly) {
		t.Errorf("trial: %v", s)
	}
}

func TestAPlanChangeChargesOrCreditsTheRestOfTheCycle(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cheap := testPlan(t, w, "school", 300_000)
	dear := testPlan(t, w, "school", 600_000)
	learner := testPlan(t, w, "learner", 60_000)
	_, out := subscribedSchool(t, w, admin, cheap, "Monthly", false)
	s := out["subscription"].(map[string]any)
	today := eatToday()
	renews := today.AddDate(0, 1, 0)
	left, cycle := renews.Sub(today).Hours()/24, renews.Sub(today).Hours()/24
	want := math.Round(300_000 * left / cycle)

	code, up := onSubscription(w, admin, s, "plan", map[string]any{"plan": dear})
	if code != http.StatusOK || up["kind"] != "Upgrade" || up["proration_ugx"].(float64) != want {
		t.Fatalf("upgrade: %d %v (want %v)", code, up, want)
	}
	if code, same := onSubscription(w, admin, s, "plan", map[string]any{"plan": dear}); code != http.StatusConflict {
		t.Errorf("same plan: %d %v", code, same)
	}
	if code, other := onSubscription(w, admin, s, "plan", map[string]any{"plan": learner}); code != http.StatusBadRequest {
		t.Errorf("a learner's plan for a school: %d %v", code, other)
	}
	code, down := onSubscription(w, admin, s, "plan", map[string]any{"plan": cheap})
	if code != http.StatusOK || down["kind"] != "Downgrade" || down["proration_ugx"].(float64) != -want {
		t.Errorf("downgrade: %d %v", code, down)
	}
	page := subscriptionsPage(t, w, admin)
	if !has(page["activity"], "kind", "upgrade") || !has(page["activity"], "kind", "downgrade") {
		t.Error("the plan changes are not in the activity")
	}
}

func TestACancellationNeedsAReasonAndKeepsAccessToTheEndOfThePaidPeriod(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Monthly", false)
	s := out["subscription"].(map[string]any)
	if code, no := onSubscription(w, admin, s, "cancel", map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("no reason: %d %v", code, no)
	}
	code, done := onSubscription(w, admin, s, "cancel", map[string]any{"reason": "Merged with another campus"})
	c := done["subscription"].(map[string]any)
	if code != http.StatusOK || c["status"] != "Cancelled" || c["ends_on"] != s["renews_on"] || c["cancel_reason"] != "Merged with another campus" {
		t.Fatalf("cancel: %d %v", code, done)
	}
	if code, again := onSubscription(w, admin, s, "cancel", map[string]any{"reason": "Again"}); code != http.StatusConflict {
		t.Errorf("cancelling twice: %d %v", code, again)
	}
	if code, renew := onSubscription(w, admin, s, "renew", nil); code != http.StatusConflict {
		t.Errorf("renewing a cancelled subscription: %d %v", code, renew)
	}
	if got := subscriptionsPage(t, w, admin)["revenue"].(map[string]any)["month"].(map[string]any)["cancellations"].(float64); got < 500_000 {
		t.Errorf("this month's cancellations: %v", got)
	}
}

func TestRenewingNowPaysForTheNextCycle(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Annual", true)
	s := out["subscription"].(map[string]any)
	code, done := onSubscription(w, admin, s, "renew", nil)
	r := done["subscription"].(map[string]any)
	want := eatToday().AddDate(0, 0, 14).AddDate(1, 0, 0).Format(time.DateOnly)
	if code != http.StatusOK || r["status"] != "Active" || r["renews_on"] != want {
		t.Errorf("renew a trial: %d %v (want renewal %s)", code, done, want)
	}
}

func TestAFailedPaymentIsCollectedAgainThroughItsProvider(t *testing.T) {
	w, h, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Monthly", false)
	s := out["subscription"].(map[string]any)
	if code, none := onSubscription(w, admin, s, "retry", nil); code != http.StatusConflict {
		t.Errorf("retrying a paid subscription: %d %v", code, none)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET failed_attempts = 1 WHERE id = $1`, int64(s["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	code, started := onSubscription(w, admin, s, "retry", nil)
	if code != http.StatusAccepted || started["outcome"] != "pending" || started["subscription"].(map[string]any)["status"] != "Past Due" {
		t.Fatalf("retry: %d %v", code, started)
	}
	if code, twice := onSubscription(w, admin, s, "retry", nil); code != http.StatusConflict {
		t.Errorf("a second retry while one waits: %d %v", code, twice)
	}
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_ref FROM access_payment_retries WHERE subscription_id = $1`, int64(s["id"].(float64))).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 100, "UGX", ""); err == nil {
		t.Error("a confirmation for the wrong amount was accepted")
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 500_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	page := subscriptionsPage(t, w, admin)
	for _, x := range page["subscriptions"].([]any) {
		if x := x.(map[string]any); x["id"] == s["id"] {
			want := eatToday().AddDate(0, 2, 0).Format(time.DateOnly)
			if x["status"] != "Active" || x["failed_attempts"].(float64) != 0 || x["renews_on"] != want {
				t.Errorf("after the provider confirmed: %v (want renewal %s)", x, want)
			}
		}
	}
	if !has(page["activity"], "kind", "recovered") {
		t.Error("the recovery is not in the activity")
	}
}

func TestASubscriptionIsSuspendedAfterThreeFailedRetries(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 500_000)
	_, out := subscribedSchool(t, w, admin, plan, "Monthly", false)
	s := out["subscription"].(map[string]any)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET failed_attempts = 3 WHERE id = $1`, int64(s["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	code, done := onSubscription(w, admin, s, "retry", nil)
	x := done["subscription"].(map[string]any)
	if code != http.StatusOK || done["outcome"] != "suspended" || x["status"] != "Cancelled" || x["cancel_reason"] != "Suspended after 3 failed retries" {
		t.Errorf("suspend: %d %v", code, done)
	}
}

func TestAnAdminCreatesAPlan(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	name := fmt.Sprintf("School Plus %d", time.Now().UnixNano()%1_000_000)
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_plans WHERE name = $1`, name) })
	for _, bad := range []map[string]any{{"name": " ", "payer": "school", "monthly_ugx": 750_000}, {"name": name, "payer": "school", "monthly_ugx": 0},
		{"name": name, "payer": "teacher", "monthly_ugx": 750_000}} {
		if code, out := w.Call(admin, http.MethodPost, subscriptionsPath+"plans/", bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, out)
		}
	}
	code, out := w.Call(admin, http.MethodPost, subscriptionsPath+"plans/", map[string]any{"name": name, "payer": "school", "monthly_ugx": 750_000, "summary": "Up to 500 learners"})
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, out)
	}
	if !has(subscriptionsPage(t, w, admin)["plans"], "name", name) {
		t.Error("the new plan is not on the page")
	}
	if code, again := w.Call(admin, http.MethodPost, subscriptionsPath+"plans/", map[string]any{"name": strings.ToLower(name), "payer": "school", "monthly_ugx": 1}); code != http.StatusConflict {
		t.Errorf("the same name twice: %d %v", code, again)
	}
}

func TestRenewalRemindersAreEmailedToTheLearner(t *testing.T) {
	w, _, mail := payWorld(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "learner", 60_000)
	learner := w.Person("student", "", 0)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, learner)
	})
	var name, email string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name, email FROM accounts_user WHERE id = $1`, learner).Scan(&name, &email); err != nil {
		t.Fatal(err)
	}
	code, out := w.Call(admin, http.MethodPost, subscriptionsPath, map[string]any{"name": name, "plan": plan, "billing": "Monthly"})
	if code != http.StatusCreated {
		t.Fatalf("subscribe: %d %v", code, out)
	}
	s := out["subscription"].(map[string]any)
	if s["payer"] != "learner" || !strings.HasPrefix(s["reference"].(string), "LRN-") {
		t.Errorf("learner subscription: %v", s)
	}
	code, sent := w.Call(admin, http.MethodPost, subscriptionsPath+"reminders/", map[string]any{"ids": []any{s["id"]}})
	if code != http.StatusOK || len(sent["sent"].([]any)) != 1 {
		t.Fatalf("reminders: %d %v", code, sent)
	}
	if len(mail.sent) != 1 || mail.sent[0].To != email || !strings.Contains(mail.sent[0].Body, s["renews_on"].(string)[:4]) {
		t.Errorf("mail: %+v", mail.sent)
	}
	if code, none := w.Call(admin, http.MethodPost, subscriptionsPath+"reminders/", map[string]any{"ids": []any{}}); code != http.StatusBadRequest {
		t.Errorf("no subscriptions chosen: %d %v", code, none)
	}
}

func TestOnlyMaplesAdminsSeeSubscriptions(t *testing.T) {
	w := world(t)
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, subscriptionsPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher: %d", code)
	}
}

// renewalCredits gives a learner Study Credits and removes them, and what they paid for, after the test.
func renewalCredits(t *testing.T, w *testkit.World, learner, subscription, amount int64) {
	t.Helper()
	prefix := fmt.Sprintf("subscription-credits:%d:", subscription)
	topUp := fmt.Sprintf("renewal-test:%d", learner)
	t.Cleanup(func() {
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> '' AND $2 <> '' AND $3 > 0`,
				`DELETE FROM ledger_deferrals WHERE idempotency_key LIKE $1 || '%' AND $2 <> '' AND $3 > 0`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key LIKE $1 || '%' OR idempotency_key = $2) AND $3 > 0`,
				`DELETE FROM journal_entries WHERE (idempotency_key LIKE $1 || '%' OR idempotency_key = $2) AND $3 > 0`,
				`DELETE FROM wallet_topups WHERE holder_id = $3 AND $1 <> '' AND $2 <> ''`,
				`DELETE FROM wallet_accounts WHERE holder_id = $3 AND $1 <> '' AND $2 <> ''`,
			} {
				if _, err := tx.Exec(ctx, q, prefix, topUp, learner); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("remove the renewal's Study Credits: %v", err)
		}
	})
	if amount == 0 {
		return
	}
	err := pgx.BeginFunc(context.Background(), w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.TopUpWallet(context.Background(), tx, ledger.TopUp{Key: topUp, Holder: learner, Date: time.Now(), Gross: amount, Method: "mtn_momo"})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

// The wallet spec's Renewal Credits: a learner's Monthly or Termly cycle is paid with their Study Credits when they
// hold enough, before any provider is asked.
func TestALearnersRenewalIsPaidWithTheirStudyCreditsFirst(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "learner", 60_000)
	learner := w.Person("student", "", 0)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, learner)
	})
	var name string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, learner).Scan(&name); err != nil {
		t.Fatal(err)
	}
	code, out := w.Call(admin, http.MethodPost, subscriptionsPath, map[string]any{"name": name, "plan": plan, "billing": "Termly"})
	if code != http.StatusCreated {
		t.Fatalf("subscribe: %d %v", code, out)
	}
	s := out["subscription"].(map[string]any)
	id := int64(s["id"].(float64))
	renewalCredits(t, w, learner, id, 300_000)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET failed_attempts = 1 WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	code, paid := onSubscription(w, admin, s, "retry", nil)
	if code != http.StatusOK || paid["outcome"] != "paid_with_credits" || paid["amount_ugx"] != 216_000.0 { // 4 months at 10% off
		t.Fatalf("the renewal: %d %v", code, paid)
	}
	if got := paid["subscription"].(map[string]any); got["status"] != "Active" || got["failed_attempts"].(float64) != 0 {
		t.Errorf("the subscription is paid up: %v", got)
	}
	var left, deferred, retries int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT
		(SELECT balance_ugx FROM wallet_accounts WHERE holder_id = $1),
		(SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		 WHERE l.account_code IN ('2010', '4010') AND e.idempotency_key LIKE 'subscription-credits:' || $2::bigint || ':%'),
		(SELECT count(*) FROM access_payment_retries WHERE subscription_id = $2)`, learner, id).Scan(&left, &deferred, &retries); err != nil {
		t.Fatal(err)
	}
	if left != 84_000 || deferred != 216_000 || retries != 0 {
		t.Errorf("credits left %d, revenue deferred or earned %d, provider retries %d", left, deferred, retries)
	}
	// Short of credits, the provider is asked as before.
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET failed_attempts = 1 WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if code, out := onSubscription(w, admin, s, "retry", nil); code != http.StatusAccepted || out["outcome"] != "pending" {
		t.Errorf("not enough credits: %d %v", code, out)
	}
}
