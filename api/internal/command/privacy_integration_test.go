package command_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const privacyPath = securityPath + "requests/"

// privacyRequest stores a request submitted at a moment in May 2099, still to be decided, and answers its ref and id.
func privacyRequest(t *testing.T, w *testkit.World, kind string, minor, identity bool, at time.Time) (string, int64) {
	t.Helper()
	ref := fmt.Sprintf("DRQ-T%d", hubRef())
	sample(t, w, `INSERT INTO command_privacy_requests (ref, position, name, email, kind, subject, reason, tenant, submitted_at, due, status,
			minor, identity_verified, scope, requested_by, flag, country, ip, reference)
		VALUES ($1, 1, 'Sarah Nankya', 'sarah.nankya@gmail.com', $2, 'Personal data (all)', 'Account transfer', 'Green Valley Academy', $3,
			'2099-05-27', 'Pending', $4, $5, '{"Personal Profile","Payment History"}', 'Sarah Nankya (Parent)', 'UG', 'Uganda', '197.210.12.5', 'support-8807')`,
		`DELETE FROM command_privacy_requests WHERE ref = $1 AND kind = $2 AND submitted_at = $3 AND minor = $4 AND identity_verified = $5`,
		ref, kind, at, minor, identity)
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_privacy_requests WHERE ref = $1`, ref).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return ref, id
}

func requestByRef(page map[string]any, ref string) map[string]any {
	for _, x := range page["requests"].([]any) {
		if r := x.(map[string]any); r["ref"] == ref {
			return r
		}
	}
	return nil
}

// forgetAuditEvent removes an event the test linked into the log, so the chain is as it was.
func forgetAuditEvent(t *testing.T, w *testkit.World, ref any) {
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_security_events WHERE ref = $1`, ref)
	})
}

func TestTheDataRequestsRegisterCountsItsRequestsWithWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	ref, _ := privacyRequest(t, w, "Export", true, true, securityDay)
	privacyRequest(t, w, "Deletion", false, false, securityDay.Add(-30*time.Hour))
	privacyRequest(t, w, "Access", false, true, securityDay.AddDate(0, -2, 0))
	keepForwardOn(t, w, "privacy", "total", 126)
	keepForwardOn(t, w, "privacy", "pending", 26)
	keepForwardOn(t, w, "privacy", "change:total", 32)
	keepForwardOn(t, w, "privacy", "tab:export", 44)
	keepForwardOn(t, w, "privacy", "tab:other", 15)

	page := auditPage(t, w, admin, http.MethodGet, privacyPath+"?from=2099-05-01&to=2099-05-31", nil)
	figures, changes, tabs := page["figures"].(map[string]any), page["changes"].(map[string]any), page["tabs"].(map[string]any)
	if figures["total"] != float64(128) || figures["pending"] != float64(28) || changes["total"] != float64(32) {
		t.Errorf("figures %v, changes %v; want May's 2 requests on top of what was brought forward", figures, changes)
	}
	if tabs["export"] != float64(45) || tabs["deletion"] != float64(1) || tabs["other"] != float64(15) {
		t.Errorf("tabs %v", tabs)
	}
	r := requestByRef(page, ref)
	if r == nil || r["due"] != "2099-05-27" || r["minor"] != true || len(r["holds"].([]any)) != 1 || r["link_expires"] != nil {
		t.Errorf("request %v; want it with its due day and the payment history the law holds", r)
	}
	if len(page["requests"].([]any)) < 2 || page["from"] != "2099-05-01" {
		t.Errorf("want only May's requests, %v", page["from"])
	}
}

func TestADataRequestIsVerifiedThenDecidedOnceAndEachStepIsLogged(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	ref, id := privacyRequest(t, w, "Export", true, false, securityDay)
	// The steps change the request's verification and status, so it is removed by id.
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_privacy_requests WHERE id = $1`, id)
	})
	act := func(what string, body any) (int, map[string]any) {
		code, got := w.Call(admin, http.MethodPost, fmt.Sprintf("%s%s/%s/", privacyPath, ref, what), body)
		if code == http.StatusOK {
			forgetAuditEvent(t, w, got["audit"])
		}
		return code, got
	}

	if code, got := act("approve", nil); code != http.StatusConflict || got["detail"] != "Verify the requester’s identity first." {
		t.Errorf("approving before verifying: %d %v", code, got)
	}
	if code, got := act("verify", map[string]string{"what": "identity"}); code != http.StatusOK || got["identity_verified"] != true {
		t.Fatalf("verify identity: %d %v", code, got)
	}
	if code, got := act("approve", nil); code != http.StatusConflict || got["code"] != "not_verified" {
		t.Errorf("approving a minor's data before the guardian: %d %v", code, got)
	}
	if code, _ := act("verify", map[string]string{"what": "guardian"}); code != http.StatusOK {
		t.Errorf("verify guardian: %d", code)
	}
	if code, _ := act("reject", map[string]string{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("rejecting without a reason: %d", code)
	}
	if code, got := act("info", map[string]string{"note": "Send the birth certificate."}); code != http.StatusOK || got["status"] != "Under Review" {
		t.Errorf("more information: %d %v", code, got)
	}
	code, got := act("approve", nil)
	if code != http.StatusOK || got["status"] != "Completed" || got["link_expires"] == nil || got["audit"] == "" {
		t.Fatalf("approve: %d %v", code, got)
	}
	if code, _ := act("reject", map[string]string{"reason": "Too late."}); code != http.StatusConflict {
		t.Errorf("rejecting a completed request: %d; want it to stay decided", code)
	}

	var by, identityBy, guardianBy, action, kind string
	if err := w.Pool.QueryRow(t.Context(), `SELECT decided_by, identity_verified_by, guardian_verified_by FROM command_privacy_requests WHERE id = $1`, id).
		Scan(&by, &identityBy, &guardianBy); err != nil {
		t.Fatal(err)
	}
	if by == "" || identityBy == "" || guardianBy == "" {
		t.Errorf("decided by %q, identity by %q, guardian by %q; want the admin's name on each", by, identityBy, guardianBy)
	}
	if err := w.Pool.QueryRow(t.Context(), `SELECT action, kind FROM command_security_events WHERE ref = $1`, got["audit"]).Scan(&action, &kind); err != nil {
		t.Fatal(err)
	}
	if action != "Approved Export request" || kind != "Data Access" {
		t.Errorf("logged %q as %q", action, kind)
	}
	if code, _ := w.Call(admin, http.MethodPost, privacyPath+"DRQ-NONE/approve/", nil); code != http.StatusNotFound {
		t.Errorf("a request not in the register: %d", code)
	}
}
