package command_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const securityPath = "/api/v1/command/security/"

// securityDay is after any stored event, so the test's events are the latest and set the page's day.
var securityDay = time.Date(2099, time.May, 20, 15, 12, 0, 0, time.FixedZone("EAT", 3*60*60))

// securityEvent stores an audit event and answers its ref.
func securityEvent(t *testing.T, w *testkit.World, severity string, at time.Time) string {
	t.Helper()
	ref := fmt.Sprintf("log_t%d", hubRef())
	sample(t, w, `INSERT INTO command_security_events (ref, at, actor, kind, action, severity) VALUES ($1, $2, 'Mary N.', 'User Management', 'Updated user role', $3)`,
		`DELETE FROM command_security_events WHERE ref = $1 AND at = $2 AND severity = $3`, ref, at, severity)
	return ref
}

// securityAlert stores an alert and answers its ref.
func securityAlert(t *testing.T, w *testkit.World, status, table string, raised time.Time) string {
	t.Helper()
	ref := fmt.Sprintf("CTA-T%d", hubRef())
	sample(t, w, `INSERT INTO command_security_alerts (ref, title, tenants, table_name, raised_at, status, severity)
		VALUES ($1, 'Query returned rows from another tenant', 'Bright Future → Hope International', $2, $3, $4, 'Critical')`,
		`DELETE FROM command_security_alerts WHERE ref = $1 AND table_name = $2 AND raised_at = $3 AND status IN ($4, 'Contained', 'Resolved')`, ref, table, raised, status)
	return ref
}

func failedLogins(t *testing.T, w *testkit.World, hour time.Time, count int) {
	t.Helper()
	sample(t, w, `INSERT INTO command_failed_logins (hour, count) VALUES ($1, $2)`, `DELETE FROM command_failed_logins WHERE hour = $1 AND count = $2`, hour, count)
}

func securityPage(t *testing.T, w *testkit.World, admin int64, query string) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, securityPath+query, nil)
	if code != http.StatusOK {
		t.Fatalf("security %s: %d %v", query, code, page)
	}
	return page
}

func refsOf(list any) []string {
	out := []string{}
	for _, x := range list.([]any) {
		out = append(out, x.(map[string]any)["ref"].(string))
	}
	return out
}

func has(list []string, ref string) bool {
	for _, x := range list {
		if x == ref {
			return true
		}
	}
	return false
}

func TestSecurityCountsTheMonthBeforeTheLatestEventAndShowsTheRangeAsked(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)

	latest := securityEvent(t, w, "Critical", securityDay)
	tenDays := securityEvent(t, w, "High", securityDay.Add(-10*24*time.Hour))
	securityEvent(t, w, "Info", securityDay.Add(-time.Hour))
	old := securityEvent(t, w, "Critical", securityDay.Add(-40*24*time.Hour))
	failedLogins(t, w, time.Date(2099, time.May, 20, 3, 0, 0, 0, securityDay.Location()), 21)
	failedLogins(t, w, time.Date(2099, time.May, 20, 23, 0, 0, 0, securityDay.Location()), 17)
	failedLogins(t, w, time.Date(2099, time.May, 19, 23, 0, 0, 0, securityDay.Location()), 99)
	keepForwardOn(t, w, "security", "privileged", 100)
	keepForwardOn(t, w, "security", "failed_logins", 24)
	keepForwardOn(t, w, "security", "change:privileged", 12)
	resolvedOld := securityAlert(t, w, "Resolved", "", securityDay.Add(-40*24*time.Hour))
	openOld := securityAlert(t, w, "Open", "", securityDay.Add(-40*24*time.Hour))
	thisMonth := securityAlert(t, w, "Contained", "", securityDay.Add(-time.Hour))

	page := securityPage(t, w, admin, "")
	if page["from"] != "2099-05-01" || page["to"] != "2099-05-31" {
		t.Errorf("default range %v – %v; want the latest event's month", page["from"], page["to"])
	}
	figures, changes := page["figures"].(map[string]any), page["changes"].(map[string]any)
	if figures["privileged"] != 102.0 || changes["privileged"] != 12.0 {
		t.Errorf("privileged %v (change %v); want the two critical or high events of the last 30 days plus 100 brought forward", figures["privileged"], changes["privileged"])
	}
	hours := page["failed_logins"].([]any)
	if len(hours) != 24 || hours[3] != 21.0 || hours[23] != 17.0 || figures["failed_logins"] != 62.0 {
		t.Errorf("failed logins %v (%v); want the latest event's day by hour plus 24 brought forward", hours, figures["failed_logins"])
	}
	feed := refsOf(page["privileged"])
	if len(feed) == 0 || feed[0] != latest || !has(feed, tenDays) || has(feed, old) {
		t.Errorf("privileged feed %v; want this month's critical and high events, newest first", feed)
	}
	alerts := refsOf(page["alerts"])
	if !has(alerts, openOld) || !has(alerts, thisMonth) || has(alerts, resolvedOld) {
		t.Errorf("alerts %v; want this month's and every unresolved one", alerts)
	}

	april := securityPage(t, w, admin, "?from=2099-04-01&to=2099-04-30")
	if feed := refsOf(april["privileged"]); !has(feed, old) || has(feed, latest) {
		t.Errorf("April's privileged feed %v", feed)
	}
	if alerts := refsOf(april["alerts"]); !has(alerts, resolvedOld) || !has(alerts, thisMonth) {
		t.Errorf("April's alerts %v; want April's and every unresolved one", alerts)
	}
	if code, _ := w.Call(admin, http.MethodGet, securityPath+"?from=May&to=2099-04-30", nil); code != http.StatusBadRequest {
		t.Errorf("a bad range answered %d", code)
	}
	learner := w.Person("learner", "", 0)
	if code, _ := w.Call(learner, http.MethodGet, securityPath, nil); code != http.StatusForbidden {
		t.Errorf("a learner read the security page: %d", code)
	}
}

func TestAnAdminContainsThenResolvesAnAlertWithANote(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	ref := securityAlert(t, w, "Open", "", securityDay)
	advance := securityPath + "alerts/" + ref + "/advance/"

	if code, body := w.Call(admin, http.MethodPost, advance, map[string]any{}); code != http.StatusOK || body["status"] != "Contained" {
		t.Fatalf("contain: %d %v", code, body)
	}
	if code, body := w.Call(admin, http.MethodPost, advance, map[string]any{"note": "  "}); code != http.StatusBadRequest || body["code"] != "note_needed" {
		t.Errorf("resolve without a note: %d %v", code, body)
	}
	if code, body := w.Call(admin, http.MethodPost, advance, map[string]any{"note": "Policy patched on messages"}); code != http.StatusOK || body["status"] != "Resolved" {
		t.Fatalf("resolve: %d %v", code, body)
	}
	if code, body := w.Call(admin, http.MethodPost, advance, map[string]any{"note": "again"}); code != http.StatusConflict || body["code"] != "already_resolved" {
		t.Errorf("a resolved alert moved: %d %v", code, body)
	}
	if code, _ := w.Call(admin, http.MethodPost, securityPath+"alerts/CTA-nope/advance/", map[string]any{}); code != http.StatusNotFound {
		t.Errorf("an unknown alert answered %d", code)
	}

	var status, note string
	var steps int
	var named bool
	if err := w.Pool.QueryRow(t.Context(), `SELECT a.status, a.note, count(s.*), bool_and(s.by_name <> '')
		FROM command_security_alerts a JOIN command_security_alert_steps s ON s.alert_id = a.id WHERE a.ref = $1 GROUP BY a.id`, ref).Scan(&status, &note, &steps, &named); err != nil {
		t.Fatal(err)
	}
	if status != "Resolved" || note != "Policy patched on messages" || steps != 2 || !named {
		t.Errorf("stored %s %q with %d named steps (%v)", status, note, steps, named)
	}
	page := securityPage(t, w, admin, "?from=2099-05-01&to=2099-05-31")
	for _, x := range page["alerts"].([]any) {
		if a := x.(map[string]any); a["ref"] == ref && len(a["trail"].([]any)) != 2 {
			t.Errorf("the page's trail for %s: %v", ref, a["trail"])
		}
	}
}

func TestRunningTheTenantAuditOpensOneAlertForATableThatLeaks(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	table := fmt.Sprintf("zz_t%d", hubRef())
	sample(t, w, `INSERT INTO command_rls_policies (table_name, position, enforced, cross_tenant_rows) VALUES ($1, 9999, true, 2)`,
		`DELETE FROM command_rls_policies WHERE table_name = $1`, table)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_security_alerts WHERE table_name = $1`, table)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_rls_runs WHERE by_name <> '' AND at > now() - interval '1 hour'`)
	})

	code, run := w.Call(admin, http.MethodPost, securityPath+"rls/run/", nil)
	if code != http.StatusOK {
		t.Fatalf("run: %d %v", code, run)
	}
	opened := run["opened"].([]any)
	if len(opened) != 1 {
		t.Fatalf("opened %v; want one alert for %s", opened, table)
	}
	found := false
	for _, f := range run["failed"].([]any) {
		if f.(map[string]any)["table"] == table {
			found = true
		}
	}
	if !found {
		t.Errorf("%s isn't among the failed tables: %v", table, run["failed"])
	}
	var tables int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM command_security_alerts WHERE table_name = $1 AND status = 'Open'`, table).Scan(&tables); err != nil || tables != 1 {
		t.Errorf("open alerts on %s: %d (%v)", table, tables, err)
	}
	if _, again := w.Call(admin, http.MethodPost, securityPath+"rls/run/", nil); len(again["opened"].([]any)) != 0 {
		t.Errorf("a second run opened another alert: %v", again["opened"])
	}
	last := securityPage(t, w, admin, "")["last_run"].(map[string]any)
	if last["scheduled"] != false || last["by"] == "" {
		t.Errorf("last run %v; want this admin's run", last)
	}
}
