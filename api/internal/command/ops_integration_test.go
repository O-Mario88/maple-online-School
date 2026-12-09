package command_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const opsPath = "/api/v1/command/ops/"

// opsDay is a day after any stored reading, so the test's readings are the latest and set the window.
var opsDay = time.Date(2099, time.March, 4, 0, 0, 0, 0, time.FixedZone("EAT", 3*60*60))

// opsSample stores a chart reading for the test.
func opsSample(t *testing.T, w *testkit.World, metric string, at time.Time, value float64) {
	t.Helper()
	sample(t, w, `INSERT INTO command_ops_samples (metric, at, value) VALUES ($1, $2, $3)`,
		`DELETE FROM command_ops_samples WHERE metric = $1 AND at = $2 AND value = $3`, metric, at, value)
}

// keepReading sets a latest figure for the test and puts the old one back after it.
func keepReading(t *testing.T, w *testkit.World, measure string, value float64) {
	t.Helper()
	var kept float64
	var at time.Time
	had := w.Pool.QueryRow(t.Context(), `SELECT value, read_at FROM command_ops_readings WHERE measure = $1`, measure).Scan(&kept, &at) == nil
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO command_ops_readings (measure, value, read_at) VALUES ($1, $2, now())
		ON CONFLICT (measure) DO UPDATE SET value = EXCLUDED.value`, measure, value); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if had {
			_, _ = w.Pool.Exec(context.Background(), `UPDATE command_ops_readings SET value = $2, read_at = $3 WHERE measure = $1`, measure, kept, at)
			return
		}
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_ops_readings WHERE measure = $1`, measure)
	})
}

// incident stores an incident and answers its ref.
func incident(t *testing.T, w *testkit.World, severity, status string, started time.Time) string {
	t.Helper()
	ref := fmt.Sprintf("INC-T%d", hubRef())
	sample(t, w, `INSERT INTO command_ops_incidents (ref, position, severity, title, service, started_at, status)
		VALUES ($1, 9999, $2, 'High API latency detected', 'Go API', $3, $4)`,
		`DELETE FROM command_ops_incidents WHERE ref = $1`, ref, severity, started, status)
	return ref
}

func opsPage(t *testing.T, w *testkit.World, admin int64, window string) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, opsPath+"?window="+window, nil)
	if code != http.StatusOK {
		t.Fatalf("ops %s: %d %v", window, code, page)
	}
	return page
}

func incidentOn(page map[string]any, ref string) map[string]any {
	for _, x := range page["incidents"].([]any) {
		if i := x.(map[string]any); i["ref"] == ref {
			return i
		}
	}
	return nil
}

func TestOperationsShowsTheWindowBeforeTheLatestReadingAndCountsWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	before := opsPage(t, w, admin, "24h")

	opsSample(t, w, "latency_p95", opsDay.Add(30*time.Minute), 90)
	opsSample(t, w, "latency_p95", opsDay.Add(40*time.Minute), 100)
	opsSample(t, w, "latency_p95", opsDay.Add(23*time.Hour+30*time.Minute), 85)
	opsSample(t, w, "throughput", opsDay.Add(-2*time.Hour), 1700)
	keepReading(t, w, "jobs_failed", 7)
	keepForwardOn(t, w, "ops", "change:latency", -32)
	resolvedLong := incident(t, w, "Info", "Resolved", opsDay.Add(-48*time.Hour))
	openLong := incident(t, w, "Warning", "Investigating", opsDay.Add(-48*time.Hour))
	today := incident(t, w, "Info", "Resolved", opsDay.Add(14*time.Hour))

	page := opsPage(t, w, admin, "24h")
	if got := page["labels"].([]any); fmt.Sprint(got) != "[00:00 04:00 08:00 12:00 16:00 20:00 ]" {
		t.Errorf("24h labels = %v", got)
	}
	p95 := page["series"].(map[string]any)["latency_p95"].([]any)
	if len(p95) != 48 || p95[1] != 95.0 || p95[47] != 85.0 || p95[0] != 0.0 {
		t.Errorf("p95 = %v; want 48 half hours, the second the mean of two readings", p95)
	}
	if tp := page["series"].(map[string]any)["throughput"].([]any); tp[0] != 0.0 {
		t.Errorf("a reading before the window was drawn: %v", tp)
	}
	if page["readings"].(map[string]any)["jobs_failed"] != 7.0 || page["changes"].(map[string]any)["latency"] != -32.0 {
		t.Errorf("readings %v, changes %v", page["readings"], page["changes"])
	}
	if incidentOn(page, resolvedLong) != nil || incidentOn(page, openLong) == nil || incidentOn(page, today) == nil {
		t.Errorf("incidents in the window and every open one, not old resolved ones: %v", page["incidents"])
	}
	totals, was := page["totals"].(map[string]any), before["totals"].(map[string]any)
	if totals["processed"] != was["processed"] {
		t.Errorf("processed moved without a new queue: %v then %v", was, totals)
	}

	week := opsPage(t, w, admin, "7d")
	if got := week["labels"].([]any); got[0] != "Feb 26" || got[6] != "" {
		t.Errorf("7d labels = %v", got)
	}
	if hour := opsPage(t, w, admin, "1h"); hour["series"].(map[string]any)["latency_p95"].([]any)[24] != 85.0 {
		t.Errorf("the last hour has the 23:30 reading half way: %v", hour["series"].(map[string]any)["latency_p95"])
	}
	if code, _ := w.Call(admin, http.MethodGet, opsPath+"?window=2y", nil); code != http.StatusBadRequest {
		t.Errorf("an unknown window answered %d", code)
	}
}

func TestAnAdminMovesAnIncidentOnUntilItIsResolvedAndTheTrailNamesThem(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	opsSample(t, w, "latency_p95", opsDay, 90)
	ref := incident(t, w, "Warning", "Investigating", opsDay.Add(time.Hour))
	path := opsPath + "incidents/" + ref + "/advance/"

	for _, want := range []string{"Monitoring", "Resolved"} {
		code, got := w.Call(admin, http.MethodPost, path, nil)
		if code != http.StatusOK || got["status"] != want {
			t.Fatalf("advance: %d %v; want %s", code, got, want)
		}
	}
	if code, got := w.Call(admin, http.MethodPost, path, nil); code != http.StatusConflict || got["detail"] != ref+" is already resolved." {
		t.Errorf("a resolved incident moved: %d %v", code, got)
	}
	trail := incidentOn(opsPage(t, w, admin, "24h"), ref)["trail"].([]any)
	if len(trail) != 2 || trail[0].(map[string]any)["to"] != "Resolved" || trail[0].(map[string]any)["by"] == "" {
		t.Errorf("trail = %v", trail)
	}
	if code, _ := w.Call(admin, http.MethodPost, opsPath+"incidents/INC-NONE/advance/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown incident answered %d", code)
	}
}

func TestRetryingFailedJobsMovesThemToPendingOnce(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	keepReading(t, w, "jobs_pending", 312)
	keepReading(t, w, "jobs_failed", 7)

	code, got := w.Call(admin, http.MethodPost, opsPath+"jobs/retry/", nil)
	if code != http.StatusOK || got["requeued"] != 7.0 || got["pending"] != 319.0 {
		t.Fatalf("retry: %d %v", code, got)
	}
	if code, got := w.Call(admin, http.MethodPost, opsPath+"jobs/retry/", nil); code != http.StatusConflict || got["detail"] != "No failed jobs to retry." {
		t.Errorf("a second retry: %d %v", code, got)
	}
}

func TestOnlyMaplesAdminsSeeOperations(t *testing.T) {
	w := commandWorld(t)
	teacher := w.Person("teacher", "", 0)
	for _, call := range [][2]string{{http.MethodGet, opsPath}, {http.MethodPost, opsPath + "jobs/retry/"}, {http.MethodPost, opsPath + "incidents/INC-2041/advance/"}} {
		if code, _ := w.Call(teacher, call[0], call[1], nil); code != http.StatusForbidden {
			t.Errorf("%s %s by a teacher: %d", call[0], call[1], code)
		}
	}
}
