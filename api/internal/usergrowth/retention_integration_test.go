package usergrowth_test

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const retentionPath = "/api/v1/command/retention/"

// tallied is what the analytics service was sent for the Retention page.
type tallied struct {
	By, Span string
	People   [][4]any           `json:"people"`
	Churn    map[string]float64 `json:"churn"`
	Trials   [][3]float64       `json:"trials"`
	Terms    []map[string]any   `json:"terms"`
	Reasons  []struct {
		Key    string  `json:"key"`
		People float64 `json:"people"`
	} `json:"reasons"`
}

func retentionAnalytics(t *testing.T) (*httptest.Server, *tallied) {
	t.Helper()
	got := &tallied{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		*got = tallied{}
		if err != nil || r.URL.Path != "/v1/growth/retention" || json.Unmarshal(body, got) != nil {
			t.Errorf("%s: %v %s", r.URL.Path, err, body)
		}
		_, _ = io.WriteString(w, `{"kept": [{"day": 1, "pct": 78}], "churn": 4.2, "cohorts": [{"start": "2026-11-02", "end": "2026-11-08", "size": 3, "kept": [null]}],
			"curves": [], "trial": {"value": 52, "change": null, "points": []}, "renewal": {"value": 87, "change": 3, "terms": []}, "reasons": [{"key": "class", "people": 9, "pct": 34}]}`)
	}))
	t.Cleanup(srv.Close)
	return srv, got
}

func retentionOf(t *testing.T, w *testkit.World, admin int64, query string) map[string]any {
	t.Helper()
	code, res := w.Call(admin, http.MethodGet, retentionPath+"?"+query, nil)
	if code != http.StatusOK {
		t.Fatalf("retention %s: %d %v", query, code, res)
	}
	return res
}

// joined moves the day someone made their account to so many days before today (East Africa's).
func joined(t *testing.T, w *testkit.World, user int64, days int) {
	t.Helper()
	exec(t, w, `UPDATE accounts_user SET date_joined = ((now() AT TIME ZONE 'Africa/Nairobi')::date - $2::int + time '12:00') AT TIME ZONE 'Africa/Nairobi' WHERE id = $1`, user, days)
}

// member is a new person of the school who joined so many days ago and came on the days given.
func member(t *testing.T, w *testkit.World, school int64, joinedAgo int, days ...int) int64 {
	t.Helper()
	id := w.Person("student", "student", school)
	joined(t, w, id, joinedAgo)
	comes(t, w, id, "web", 0, days...)
	return id
}

// learnerPlan is a plan a learner may pay for.
func learnerPlan(t *testing.T, w *testkit.World) string {
	t.Helper()
	exec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor) VALUES ('retention-test', 'learner', 'Retention test', 100000) ON CONFLICT DO NOTHING`)
	return "retention-test"
}

// groups are the people sent as cohorts, as "joined last school": how many. Days are counted from yesterday.
func groups(got *tallied) map[string]float64 {
	out := map[string]float64{}
	for _, g := range got.People {
		out[fmt.Sprintf("%v %v %v", g[0], g[1], g[2])] += g[3].(float64)
	}
	return out
}

func TestRetentionSendsWhoJoinedBesideTheirLastDay(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Kept School")
	comes(t, w, admin, "web", 0, 150)
	at := fmt.Sprintf("school=%d", school)
	member(t, w, school, 41, 41, 40, 11)
	member(t, w, school, 41, 41, 11)
	member(t, w, school, 21, 0)
	never := w.Person("student", "student", school)
	joined(t, w, never, 11)
	member(t, w, school, 400, 5)
	res := retentionOf(t, w, admin, at)
	want := map[string]float64{"40 10 true": 2, "20 -1 true": 1, "10 10 true": 1}
	if got := groups(sent); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("people: %v, want %v (whoever joined before days were kept is in no cohort)", got, want)
	}
	if sent.By != "week" || sent.Span != "reached" {
		t.Errorf("weeks that reached day 30, unless asked: %s %s", sent.By, sent.Span)
	}
	rates := res["rates"].(map[string]any)
	if rates["churn"] != 4.2 || rates["trial"].(map[string]any)["change"] != nil {
		t.Errorf("rates: %v", rates)
	}
	if retentionOf(t, w, admin, at+"&by=month&span=all&context=independent"); sent.By != "month" || sent.Span != "all" || len(sent.People) != 0 {
		t.Errorf("nobody of the school is independent: %+v", sent)
	}
}

func TestCohortsMayStartFromAFirstLessonOrPayment(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("First School")
	comes(t, w, admin, "web", 0, 150)
	learner := member(t, w, school, 61, 61, 50, 5)
	member(t, w, school, 61, 61, 5)
	exec(t, w, `UPDATE user_activity_days SET live_min = 20, live_visits = 1 WHERE user_id = $1 AND day = (now() AT TIME ZONE 'Africa/Nairobi')::date - 50`, learner)
	exec(t, w, `INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, started_on, paid_until)
		VALUES ('learner', $1, (now() AT TIME ZONE 'Africa/Nairobi')::date - 61, $2, (now() AT TIME ZONE 'Africa/Nairobi')::date - 31, (now() AT TIME ZONE 'Africa/Nairobi')::date + 5)`, learner, learnerPlan(t, w))
	t.Cleanup(func() { exec(t, w, `DELETE FROM access_subscriptions WHERE user_id = $1`, learner) })
	exec(t, w, `UPDATE access_subscriptions SET started_on = (now() AT TIME ZONE 'Africa/Nairobi')::date - 1 WHERE user_id = $1`, learner)
	for basis, want := range map[string]string{"lesson": "map[49 4 true:1]", "paid": "map[30 4 true:1]", "signup": "map[60 4 true:2]"} {
		if retentionOf(t, w, admin, fmt.Sprintf("school=%d&basis=%s", school, basis)); fmt.Sprint(groups(sent)) != want {
			t.Errorf("%s: %v, want %s (a renewal is not a first payment)", basis, groups(sent), want)
		}
	}
}

func TestGrowthIsWhoJoinedAndCameBackLessWhoLeft(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Moving School")
	comes(t, w, admin, "web", 0, 150)
	member(t, w, school, 10, 10)      // new
	member(t, w, school, 400, 90, 5)  // back after 85 days
	member(t, w, school, 400, 7)      // away since before days were kept
	member(t, w, school, 400, 36, 6)  // comes every 30 days: never gone
	member(t, w, school, 400, 60, 31) // reached 30 days away yesterday: gone
	member(t, w, school, 400, 60, 30) // a day short of it
	member(t, w, school, 400, 95)     // gone before the period
	res := retentionOf(t, w, admin, fmt.Sprintf("window=30d&school=%d", school))
	if res["new"] != 1.0 || res["returned"] != 2.0 || res["lost"] != 1.0 || res["net"] != 2.0 {
		t.Errorf("new %v, returned %v, lost %v, net %v", res["new"], res["returned"], res["lost"], res["net"])
	}
	if sent.Churn["base"] != 3 || sent.Churn["gone"] != 1 {
		t.Errorf("active as the period began: %v", sent.Churn)
	}
}

func TestWhyPeopleLeftIsReadFromWhatTheyLastDid(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Left School")
	comes(t, w, admin, "web", 0, 150)
	left := func() int64 { return member(t, w, school, 80, 80, 40) }
	plan := learnerPlan(t, w)
	order := `INSERT INTO access_pass_orders (learner_id, plan_id, billing, amount_ugx, method, status) VALUES ($1, $2, 'Monthly', 1000, 'mtn_momo', 'failed')`
	exec(t, w, order, left(), plan)
	payer := left()
	exec(t, w, order, payer, plan)
	exec(t, w, `INSERT INTO account_first_payments (user_id, paid_on) VALUES ($1, current_date - 50)`, payer)
	cutOff := left()
	exec(t, w, `UPDATE user_activity_days SET missed_min = 3 WHERE user_id = $1 AND day > current_date - 45`, cutOff)
	joinedClass := left()
	exec(t, w, `UPDATE user_activity_days SET live_visits = 1, live_min = 5 WHERE user_id = $1 AND day > current_date - 45`, joinedClass)
	left()
	retentionOf(t, w, admin, fmt.Sprintf("school=%d", school))
	got := map[string]float64{}
	for _, r := range sent.Reasons {
		got[r.Key] = r.People
	}
	// Whoever paid after all only never joined a class.
	if want := map[string]float64{"checkout": 1, "access": 1, "class": 2, "": 1}; fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("reasons: %v, want %v", got, want)
	}
}

func TestFreeMonthsAreJudgedAFortnightAfterTheyEnd(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin := w.Person("admin", "", 0)
	exec(t, w, `UPDATE accounts_user SET country_code = 'GB' WHERE id = $1`, admin)
	pay := func(user int64, ago int) {
		exec(t, w, `INSERT INTO account_first_payments (user_id, paid_on) VALUES ($1, (now() AT TIME ZONE 'Africa/Nairobi')::date - $2::int)`, user, ago)
	}
	pay(admin, 300)
	signUp := func(role string, ago int) int64 {
		id := w.Person(role, "", 0)
		joined(t, w, id, ago)
		exec(t, w, `UPDATE accounts_user SET country_code = 'RW' WHERE id = $1`, id)
		return id
	}
	pay(signUp("student", 46), 1)
	pay(signUp("teacher", 56), 5) // 51 days on: too late to count
	signUp("student", 56)
	signUp("student", 45) // not judged yet
	signUp("parent", 56)  // families have no free month of their own
	retentionOf(t, w, admin, "window=30d&region=RW")
	if got := fmt.Sprint(sent.Trials); got != "[[0 1 1] [10 2 0]]" && got != "[[10 2 0] [0 1 1]]" {
		t.Errorf("free months: %s", got)
	}
}

func TestSchoolsPeopleComeBackFromTermToTerm(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin := w.Person("admin", "", 0)
	retentionOf(t, w, admin, "context=school")
	if len(sent.Terms) != 5 {
		t.Fatalf("four terms and the one a year before the last: %v", sent.Terms)
	}
	last := sent.Terms[4]["start"].(string)
	start, err := time.Parse(time.DateOnly, last)
	if err != nil || start.Day() != 1 || (int(start.Month())-1)%3 != 0 {
		t.Fatalf("terms begin with the quarters: %s", last)
	}
	forget := func() {
		exec(t, w, `DELETE FROM growth_history WHERE measure = 'term_return' AND country IN ('GH', 'KE')`)
	}
	forget()
	t.Cleanup(forget)
	exec(t, w, `INSERT INTO growth_history (measure, day, country, item, amount) VALUES
		('term_return', $1::date, 'GH', 'eligible', 100), ('term_return', $1::date, 'GH', 'returned', 84), ('term_return', $1::date, 'KE', 'eligible', 50)`, sent.Terms[0]["start"])
	retentionOf(t, w, admin, "region=GH")
	if first := sent.Terms[0]; first["eligible"] != 100.0 || first["returned"] != 84.0 {
		t.Errorf("what Maple brought forward: %v", first)
	}
	if retentionOf(t, w, admin, "region=GH&role=student"); sent.Terms[0]["eligible"] != 0.0 {
		t.Errorf("the history doesn't know roles: %v", sent.Terms[0])
	}
	school := w.School("Term School")
	member(t, w, school, 900, 400) // days are kept from here
	stays, leaves := w.Person("student", "student", school), w.Person("student", "student", school)
	exec(t, w, `INSERT INTO user_activity_days (user_id, day, platform) SELECT u, d::date, 'web' FROM (VALUES ($1::bigint, $3::date - 5), ($1, $3::date + 3), ($2, $3::date - 5)) x(u, d)`, stays, leaves, last)
	retentionOf(t, w, admin, fmt.Sprintf("school=%d", school))
	if end := sent.Terms[4]; end["eligible"] != 2.0 || end["returned"] != 1.0 {
		t.Errorf("one of two came back: %v", end)
	}
	if retentionOf(t, w, admin, "context=independent"); len(sent.Terms) != 0 {
		t.Errorf("independent people have no school terms: %v", sent.Terms)
	}
}

func TestRetentionFollowsWhereAndHowPeopleSignedUp(t *testing.T) {
	srv, sent := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Source School")
	comes(t, w, admin, "web", 0, 150)
	invited := member(t, w, school, 10, 10, 2)
	member(t, w, school, 12, 12)
	exec(t, w, `INSERT INTO signup_journeys (id, source, role, started_at, completed_at, user_id) VALUES (gen_random_uuid(), 'referral_code', 'student', now(), now(), $1)`, invited)
	for query, want := range map[string]int{"source=referral_code": 1, "source=search": 0, "plan=trial": 2, "plan=premium": 0, "role=teacher": 0} {
		if retentionOf(t, w, admin, fmt.Sprintf("school=%d&%s", school, query)); len(sent.People) != want {
			t.Errorf("%s: %v, want %d", query, sent.People, want)
		}
	}
}

func TestRetentionIsAdminsOnlyAndStandsWithoutAnalytics(t *testing.T) {
	w, _ := worldWith(t, "")
	admin := w.Person("admin", "", 0)
	if res := retentionOf(t, w, admin, "window=7d"); res["rates"] != nil || res["days"] != 7.0 || res["countries"] == nil {
		t.Errorf("the counts are there and the rates aren't: %v", res)
	}
	for _, bad := range []string{"by=year", "span=some", "basis=birthday", "source=moon", "plan=gold", "window=1y"} {
		if code, _ := w.Call(admin, http.MethodGet, retentionPath+"?"+bad, nil); code != http.StatusBadRequest {
			t.Errorf("%s: %d", bad, code)
		}
	}
	for _, role := range []string{"student", "teacher", "institution"} {
		if code, _ := w.Call(w.Person(role, "", 0), http.MethodGet, retentionPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s sees it: %d", role, code)
		}
	}
}

func TestTheRetentionExportNamesNobodyAndIsLogged(t *testing.T) {
	srv, _ := retentionAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin := w.Person("admin", "", 0)
	reason := fmt.Sprintf("Board report %d", time.Now().UnixNano())
	export := func(reason string) (int, string) {
		body, _ := json.Marshal(map[string]any{"reason": reason})
		return w.Raw(admin, httptest.NewRequest(http.MethodPost, retentionPath+"export/?window=30d", bytes.NewReader(body)))
	}
	if code, _ := export(""); code != http.StatusBadRequest {
		t.Errorf("a reason is needed: %d", code)
	}
	code, text := export(reason)
	if _, err := csv.NewReader(strings.NewReader(text)).ReadAll(); code != http.StatusOK || err != nil {
		t.Fatalf("export: %d %v %s", code, err, text)
	}
	for _, want := range []string{"Day 1 %,78", "2026-11-02 to 2026-11-08,People,<5", "Never joined a class,People,9"} {
		if !strings.Contains(text, want) {
			t.Errorf("no %q in %s", want, text)
		}
	}
	if n := one[int](t, w, `SELECT count(*) FROM command_security_events WHERE action = 'Exported retention report' AND resource LIKE '%' || $1`, reason); n != 1 {
		t.Errorf("logged once: %d", n)
	}
}

func TestTheAppSaysHowOftenItCouldNotReachMaple(t *testing.T) {
	w, _ := worldWith(t, "")
	learner := w.Person("student", "", 0)
	report := func(missed, want int) {
		t.Helper()
		if code, res := w.Call(learner, http.MethodPut, "/api/v1/activity/", map[string]any{"area": "live", "platform": "android", "missed": missed}); code != want {
			t.Fatalf("missed %d: %d %v", missed, code, res)
		}
	}
	report(4, http.StatusNoContent)
	exec(t, w, `UPDATE user_activity_days SET seen_at = seen_at - interval '1 minute' WHERE user_id = $1`, learner)
	report(2, http.StatusNoContent)
	report(-1, http.StatusBadRequest)
	if n := one[int](t, w, `SELECT missed_min FROM user_activity_days WHERE user_id = $1`, learner); n != 6 {
		t.Errorf("the day's minutes out of reach: %d", n)
	}
}
