package usergrowth_test

import (
	"encoding/csv"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const regionsPath = "/api/v1/command/regions/"

// regionTally is what the analytics service was sent for the Regions page.
type regionTally struct {
	Countries []map[string]any `json:"countries"`
}

func regionsAnalytics(t *testing.T) (*httptest.Server, *regionTally) {
	t.Helper()
	got := &regionTally{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		*got = regionTally{}
		if err != nil || r.URL.Path != "/v1/growth/regions" || json.Unmarshal(body, got) != nil {
			t.Errorf("%s: %v %s", r.URL.Path, err, body)
		}
		_, _ = io.WriteString(w, `{"countries": [{"code": "ZM", "growth": 18, "conversion": 74, "kept": null, "arpu_ugx": 3200}], "fastest": {"code": "ZM", "growth": 18}}`)
	}))
	t.Cleanup(srv.Close)
	return srv, got
}

func regionsOf(t *testing.T, w *testkit.World, admin int64, query string) map[string]any {
	t.Helper()
	code, res := w.Call(admin, http.MethodGet, regionsPath+"?"+query, nil)
	if code != http.StatusOK {
		t.Fatalf("regions %s: %d %v", query, code, res)
	}
	return res
}

// entry is the item of a list whose key is value.
func entry(t *testing.T, list any, key, value string) map[string]any {
	t.Helper()
	items, _ := list.([]any)
	for _, x := range items {
		if m, ok := x.(map[string]any); ok && m[key] == value {
			return m
		}
	}
	t.Fatalf("no %s %q in %v", key, value, list)
	return nil
}

// from moves people to a country nobody else in the tests is in.
func from(t *testing.T, w *testkit.World, country string, joinedAgo int, users ...int64) {
	t.Helper()
	for _, id := range users {
		exec(t, w, `UPDATE accounts_user SET country_code = $2, email_verified = true WHERE id = $1`, id, country)
		joined(t, w, id, joinedAgo)
	}
}

func TestRegionsCountsEachCountrysPeople(t *testing.T) {
	srv, got := regionsAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin := w.Person("admin", "", 0)
	fresh, old, before := w.Person("student", "", 0), w.Person("student", "", 0), w.Person("teacher", "", 0)
	unconfirmed, unchecked := w.Person("student", "", 0), w.Person("teacher", "", 0)
	// Someone who joined today counts, as they do in User Management.
	from(t, w, "ZM", 0, fresh)
	from(t, w, "ZM", 5, unconfirmed)
	from(t, w, "ZM", 40, before, unchecked)
	from(t, w, "ZM", 200, old)
	exec(t, w, `UPDATE accounts_user SET email_verified = false WHERE id = $1`, unconfirmed)
	exec(t, w, `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, unchecked)
	exec(t, w, `INSERT INTO account_first_payments (user_id, paid_on) VALUES ($1, current_date - 100)`, old)

	res := regionsOf(t, w, admin, "window=30d")
	zm := entry(t, res["countries"], "code", "ZM")
	for key, want := range map[string]any{"users": 5.0, "active_learners": 2.0, "teachers": 1.0, "schools": 0.0, "joined": 2.0, "cell": "za"} {
		if zm[key] != want {
			t.Errorf("%s is %v, want %v", key, zm[key], want)
		}
	}
	i := slices.IndexFunc(got.Countries, func(c map[string]any) bool { return c["code"] == "ZM" })
	if i < 0 {
		t.Fatalf("Zambia wasn't sent: %v", got.Countries)
	}
	for key, want := range map[string]float64{"users": 5, "joined": 2, "before": 2, "trialled": 3, "paid": 1} {
		if got.Countries[i][key] != want {
			t.Errorf("sent %s %v, want %v", key, got.Countries[i][key], want)
		}
	}
	if f := res["rates"].(map[string]any)["fastest"].(map[string]any); f["code"] != "ZM" {
		t.Errorf("fastest is %v", f)
	}
}

func TestRegionsAddsRevenueSchoolsAndDistrictsByCountry(t *testing.T) {
	w, _ := worldWith(t, "")
	admin, school := w.Person("admin", "", 0), w.School("Regions test school")
	exec(t, w, `UPDATE institutions_institution SET country_code = 'MW', created_at = now() - interval '3 days' WHERE id = $1`, school)
	exec(t, w, `INSERT INTO network_profiles (school_id, slug, town, district, stay, mode, blurb) VALUES ($1::bigint, 'regions-test-' || $1::bigint, 'Limbe', 'Blantyre', 'Day', 'Physical', '')`, school)
	learner, payer := w.Person("student", "student", school), w.Person("student", "", 0)
	from(t, w, "MW", 90, learner, payer)
	exec(t, w, `INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier, started_on) VALUES ('learner', $1, current_date - 90, $2, current_date + 5, 'basic', current_date - 60)`, payer, learnerPlan(t, w))
	t.Cleanup(func() { exec(t, w, `DELETE FROM access_subscriptions WHERE user_id = $1`, payer) })
	for measure, n := range map[string]int{"schools": 4, "mrr": 9_000} {
		exec(t, w, `INSERT INTO growth_history (measure, day, country, amount) VALUES ($1, '2001-01-01', 'MW', $2)`, measure, n)
	}
	exec(t, w, `INSERT INTO growth_history (measure, day, country, amount) VALUES ('schools', current_date - 4, 'MW', 2)`)
	exec(t, w, `INSERT INTO growth_history (measure, day, country, item, amount) VALUES ('district_users', '2001-01-01', 'MW', 'Lilongwe', 30)`)
	t.Cleanup(func() { exec(t, w, `DELETE FROM growth_history WHERE country = 'MW'`) })

	mw := entry(t, regionsOf(t, w, admin, "")["countries"], "code", "MW")
	if mw["schools"] != 7.0 || mw["schools_joined"] != 3.0 || mw["mrr_ugx"] != 109_000.0 {
		t.Errorf("schools %v, joined %v, revenue %v; want 7, 3 and 109000", mw["schools"], mw["schools_joined"], mw["mrr_ugx"])
	}
	if d := entry(t, mw["districts"], "name", "Blantyre"); d["users"] != 1.0 || d["schools"] != 1.0 {
		t.Errorf("Blantyre: %v", d)
	}
	if d := entry(t, mw["districts"], "name", "Lilongwe"); d["users"] != 30.0 {
		t.Errorf("Lilongwe: %v", d)
	}
}

func TestACellIsJudgedOnItsLastMinutes(t *testing.T) {
	w, _ := worldWith(t, "")
	admin := w.Person("admin", "", 0)
	exec(t, w, `DELETE FROM cell_readings`)
	t.Cleanup(func() { exec(t, w, `DELETE FROM cell_readings`) })
	for _, x := range []struct {
		cell                      string
		ago, requests, ms, failed int
	}{{"ea", 2, 100, 7_800, 0}, {"ea", 30, 100, 90_000, 90}, {"wa", 1, 100, 8_200, 3}, {"za", 3, 100, 11_800, 0}, {"eu", 25, 100, 7_900, 0}} {
		exec(t, w, `INSERT INTO cell_readings (cell, at, requests, total_ms, failed) VALUES ($1, now() - $2::int * interval '1 minute', $3, $4, $5)`, x.cell, x.ago, x.requests, x.ms, x.failed)
	}
	res := regionsOf(t, w, admin, "")
	// Fast and sound; failing 3 in 100; slow; and not heard from for 25 minutes.
	for cell, want := range map[string]string{"ea": "healthy", "wa": "degraded", "za": "degraded", "eu": "unavailable"} {
		if c := entry(t, res["cells"], "cell", cell); c["status"] != want {
			t.Errorf("%s is %v, want %s", cell, c["status"], want)
		}
	}
	if c := entry(t, res["cells"], "cell", "ea"); c["latency_ms"] != 78.0 {
		t.Errorf("an old reading counted: %v", c)
	}
	if c := entry(t, res["cells"], "cell", "eu"); c["latency_ms"] != nil || c["heard_at"] == "" {
		t.Errorf("a cell out of reach: %v", c)
	}
	if res["latency_ms"] != 93.0 {
		t.Errorf("overall %v ms, want 93", res["latency_ms"])
	}
}

func TestACountrysLaunchIsReadyWhenItsPaymentsAndServersAre(t *testing.T) {
	w, _ := worldWith(t, "")
	admin := w.Person("admin", "", 0)
	exec(t, w, `DELETE FROM cell_readings`)
	exec(t, w, `INSERT INTO maple_integrations (name, kind, secret_hint, last_rotated, status) VALUES ('Regions test money', 'Payment Gateway', '', current_date, 'Error')`)
	exec(t, w, `INSERT INTO country_launches (country, stage, curriculum, rails, tax_residency) VALUES ('ZW', 'pilot', 'ZIMSEC', '{Regions test money}', 'non_local')`)
	exec(t, w, `INSERT INTO launch_waitlist (country, curriculum, created_at) VALUES ('ZW', 'ZIMSEC', now()), ('ZW', 'ZIMSEC', now() - interval '9 months')`)
	t.Cleanup(func() {
		exec(t, w, `DELETE FROM launch_waitlist WHERE country = 'ZW'`)
		exec(t, w, `DELETE FROM country_launches WHERE country = 'ZW'`)
		exec(t, w, `DELETE FROM maple_integrations WHERE name = 'Regions test money'`)
		exec(t, w, `DELETE FROM cell_readings`)
	})
	zw := entry(t, regionsOf(t, w, admin, "")["launches"], "country", "ZW")
	if zw["payments"] != false || zw["routing"] != false || zw["waiting"] != 2.0 || zw["tax"] != "non_local" {
		t.Errorf("before: %v", zw)
	}
	exec(t, w, `UPDATE maple_integrations SET status = 'Connected' WHERE name = 'Regions test money'`)
	exec(t, w, `INSERT INTO cell_readings (cell, at, requests, total_ms, failed) VALUES ('za', now(), 0, 0, 0)`)
	res := regionsOf(t, w, admin, "")
	if zw = entry(t, res["launches"], "country", "ZW"); zw["payments"] != true || zw["routing"] != true {
		t.Errorf("after: %v", zw)
	}
	// Someone who asked nine months ago isn't this half year's demand.
	if d := entry(t, res["demand"], "curriculum", "ZIMSEC"); d["waiting"] != 1.0 {
		t.Errorf("demand: %v", d)
	}
}

func TestRegionsIsAdminsOnlyAndStandsWithoutAnalytics(t *testing.T) {
	w, _ := worldWith(t, "")
	admin := w.Person("admin", "", 0)
	for _, role := range []string{"student", "parent", "teacher", "institution"} {
		user := w.Person(role, "", 0)
		if code, _ := w.Call(user, http.MethodGet, regionsPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s read the page: %d", role, code)
		}
		if code, _ := w.Call(user, http.MethodPost, regionsPath+"export/", map[string]any{"reason": "Board report"}); code != http.StatusForbidden {
			t.Errorf("a %s exported it: %d", role, code)
		}
	}
	if code, _ := w.Call(admin, http.MethodGet, regionsPath+"?window=1y", nil); code != http.StatusBadRequest {
		t.Errorf("an unknown period answered %d", code)
	}
	if res := regionsOf(t, w, admin, ""); res["rates"] != nil {
		t.Errorf("rates without analytics: %v", res["rates"])
	}
}

func TestTheRegionsExportNamesNobodyAndIsLogged(t *testing.T) {
	srv, _ := regionsAnalytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, few := w.Person("admin", "", 0), w.Person("student", "", 0)
	from(t, w, "ZM", 5, few)
	if code, _ := w.Call(admin, http.MethodPost, regionsPath+"export/", map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Fatalf("an export without a reason: %d", code)
	}
	req := httptest.NewRequest(http.MethodPost, regionsPath+"export/", strings.NewReader(`{"reason": "Regional board pack"}`))
	req.Header.Set("Content-Type", "application/json")
	code, body := w.Raw(admin, req)
	if code != http.StatusOK {
		t.Fatalf("export: %d %s", code, body)
	}
	lines, err := csv.NewReader(strings.NewReader(body)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	has := func(want ...string) bool {
		return slices.ContainsFunc(lines, func(l []string) bool { return slices.Equal(l, want) })
	}
	if !has("Countries", "ZM", "Users", "<5") || !has("Countries", "ZM", "Growth %", "18") || !has("Launch readiness", "UG", "Examining body", "UNEB") {
		t.Errorf("lines: %v", lines)
	}
	if slices.ContainsFunc(lines, func(l []string) bool { return l[1] == "ZM" && strings.HasPrefix(l[2], "MRR") }) {
		t.Error("one person's payments are in the file")
	}
	if n := one[int](t, w, `SELECT count(*) FROM command_security_events WHERE action = 'Exported regions report' AND resource LIKE '%Regional board pack'`); n == 0 {
		t.Error("the export isn't in the log")
	}
}
