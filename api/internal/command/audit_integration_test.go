package command_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const auditPath = securityPath + "audit/"

// auditEvent stores an event about John Doe in May 2099 and answers its ref and id.
func auditEvent(t *testing.T, w *testkit.World, kind, severity string, at time.Time) (string, int64) {
	t.Helper()
	ref := fmt.Sprintf("log_a%d", hubRef())
	sample(t, w, `INSERT INTO command_security_events (ref, at, actor, email, role, tenant, kind, action, resource, ip, severity, agent)
		VALUES ($1, $2, 'Mary N.', 'mary.n@maple.com', 'Global Admin', '-', $3, 'Updated user role', 'john.doe@greenvalley.ac.ug', '197.210.12.5', $4, 'Chrome 118.0 (Mac OS)')`,
		`DELETE FROM command_security_events WHERE ref = $1 AND at = $2 AND kind = $3 AND severity = $4`, ref, at, kind, severity)
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_security_events WHERE ref = $1`, ref).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return ref, id
}

// recordedBy removes, after the test, what the log recorded about the admin's own actions on it.
func recordedBy(t *testing.T, w *testkit.World) {
	t.Helper()
	since := time.Now().Add(-time.Minute)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_security_events WHERE at >= $1 AND action IN ('Viewed unmasked audit data', 'Exported audit logs')`, since)
	})
}

func auditPage(t *testing.T, w *testkit.World, admin int64, method, path string, body any) map[string]any {
	t.Helper()
	code, page := w.Call(admin, method, path, body)
	if code != http.StatusOK {
		t.Fatalf("%s %s: %d %v", method, path, code, page)
	}
	return page
}

func eventByRef(page map[string]any, ref string) map[string]any {
	for _, x := range page["events"].([]any) {
		if e := x.(map[string]any); e["ref"] == ref {
			return e
		}
	}
	return nil
}

func TestTheAuditLogMasksPersonalDataAndKeepsAnEventsFullerRecord(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	ref, id := auditEvent(t, w, "User Management", "Critical", securityDay)
	sign, _ := auditEvent(t, w, "Authentication", "Info", securityDay.Add(-time.Hour))
	auditEvent(t, w, "Data Export", "High", securityDay.AddDate(0, -2, 0))
	sample(t, w, `INSERT INTO command_security_event_details (event_id, at, ip_place, change_field, change_before, change_after, reference, details)
		VALUES ($1, $2, 'Kampala, Uganda', 'Role', 'Teacher', 'School Admin', 'log_20990520_151218', 'Updated the role.')`,
		`DELETE FROM command_security_event_details WHERE event_id = $1 AND at = $2`, id, securityDay.Add(18*time.Second))
	sample(t, w, `INSERT INTO command_security_event_steps (event_id, position, at, label, by_name) VALUES ($1, 1, $2, 'Role updated to School Admin', 'Mary N. (Global Admin)')`,
		`DELETE FROM command_security_event_steps WHERE event_id = $1 AND at = $2`, id, securityDay)
	sample(t, w, `INSERT INTO command_security_event_related (event_id, position, at, label, who) VALUES ($1, 1, $2, 'User profile viewed', 'mary.n@maple.com')`,
		`DELETE FROM command_security_event_related WHERE event_id = $1 AND at = $2`, id, securityDay.Add(-time.Hour))
	keepForwardOn(t, w, "audit", "total", 1000)
	keepForwardOn(t, w, "audit", "change:total", 18)

	page := auditPage(t, w, admin, http.MethodGet, auditPath+"?from=2099-05-01&to=2099-05-31", nil)
	figures, changes := page["figures"].(map[string]any), page["changes"].(map[string]any)
	if figures["total"] != 1002.0 || figures["critical"] != 1.0 || figures["auth"] != 1.0 || figures["data_access"] != 0.0 || changes["total"] != 18.0 {
		t.Errorf("figures %v, changes %v; want May's two events plus 1000 brought forward, one critical and one sign-in", figures, changes)
	}
	e := eventByRef(page, ref)
	if e == nil || eventByRef(page, sign) == nil || len(page["events"].([]any)) < 2 {
		t.Fatalf("May's events missing: %v", page["events"])
	}
	if e["email"] != "ma•••@maple.com" || e["ip"] != "197.210.•.•" || e["resource"] != "jo•••@greenvalley.ac.ug" || page["masked"] != true {
		t.Errorf("event shows %v, %v, %v; want its personal data masked", e["email"], e["ip"], e["resource"])
	}
	d, _ := e["detail"].(map[string]any)
	if d == nil || d["reference"] != "log_20990520_151218" || d["before"] != "Teacher" || len(d["steps"].([]any)) != 1 {
		t.Fatalf("detail %v; want the stored fuller record", d)
	}
	if who := d["related"].([]any)[0].(map[string]any)["who"]; who != "ma•••@maple.com" {
		t.Errorf("related event's person %v; want it masked", who)
	}
	if eventByRef(page, sign)["detail"] != nil {
		t.Errorf("an event with no fuller record shows one")
	}
	if code, _ := w.Call(admin, http.MethodGet, auditPath+"?from=2099-05-31&to=2099-05-01", nil); code != http.StatusBadRequest {
		t.Errorf("a backwards range answered %d; want 400", code)
	}
}

func TestUnmaskingIsRecordedWithItsReasonInTheChain(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	recordedBy(t, w)
	ref, _ := auditEvent(t, w, "User Management", "Critical", securityDay)

	if code, body := w.Call(admin, http.MethodPost, auditPath+"unmask/?from=2099-05-01&to=2099-05-31", map[string]string{"reason": "why"}); code != http.StatusBadRequest || body["code"] != "reason_needed" {
		t.Errorf("unmasking with a short reason answered %d %v; want 400 reason_needed", code, body)
	}
	page := auditPage(t, w, admin, http.MethodPost, auditPath+"unmask/?from=2099-05-01&to=2099-05-31", map[string]string{"reason": "Checking a role change complaint"})
	if e := eventByRef(page, ref); e["email"] != "mary.n@maple.com" || e["ip"] != "197.210.12.5" || page["masked"] != false {
		t.Errorf("unmasked event shows %v, %v; want its personal data", e["email"], e["ip"])
	}
	var actor, resource, severity, hash, prev string
	if err := w.Pool.QueryRow(t.Context(), `SELECT actor, resource, severity, hash, prev_hash FROM command_security_events
		WHERE action = 'Viewed unmasked audit data' ORDER BY seq DESC LIMIT 1`).Scan(&actor, &resource, &severity, &hash, &prev); err != nil {
		t.Fatalf("the unmasking wasn't recorded: %v", err)
	}
	if actor == "" || resource != "Checking a role change complaint" || severity != "High" || len(hash) != 8 || len(prev) != 8 {
		t.Errorf("recorded %q %q %q hash %q prev %q; want the admin, their reason, High and its place in the chain", actor, resource, severity, hash, prev)
	}
}

func TestAnExportNeedsAReasonAndTheChainShowsAnEditedEvent(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	recordedBy(t, w)

	if code, body := w.Call(admin, http.MethodPost, auditPath+"export/", map[string]any{"reason": "audit", "count": 12}); code != http.StatusBadRequest || body["code"] != "reason_needed" {
		t.Errorf("an export with a short reason answered %d %v; want 400 reason_needed", code, body)
	}
	first := auditPage(t, w, admin, http.MethodPost, auditPath+"export/", map[string]any{"reason": "Quarterly access review", "count": 12})
	second := auditPage(t, w, admin, http.MethodPost, auditPath+"export/", map[string]any{"reason": "Regulator asked for October", "count": 3})
	var resource string
	if err := w.Pool.QueryRow(t.Context(), `SELECT resource FROM command_security_events WHERE ref = $1`, first["ref"]).Scan(&resource); err != nil || resource != "12 events" {
		t.Errorf("export recorded %q (%v); want 12 events", resource, err)
	}

	check := auditPage(t, w, admin, http.MethodGet, auditPath+"verify/", nil)
	if check["ok"] != true || check["count"].(float64) < 2 || len(check["last_hash"].(string)) != 8 {
		t.Fatalf("intact chain checked %v; is a leftover event in the test database?", check)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE command_security_events SET action = 'Exported audit logs (edited)' WHERE ref = $1`, first["ref"]); err != nil {
		t.Fatal(err)
	}
	check = auditPage(t, w, admin, http.MethodGet, auditPath+"verify/", nil)
	if check["ok"] != false || check["broken_at"] != first["ref"] {
		t.Errorf("edited chain checked %v; want it broken at %v (before %v)", check, first["ref"], second["ref"])
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE command_security_events SET action = 'Exported audit logs' WHERE ref = $1`, first["ref"]); err != nil {
		t.Fatal(err)
	}
}
