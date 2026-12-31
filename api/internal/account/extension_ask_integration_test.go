package account

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// "Request a short extension" on the Plans page said Maple had been asked and sent nothing (fault A59). It opens one
// ticket in Command's Support & Escalations naming who asks and for what; asking again while it is open opens no other.
func TestAskingForAShortExtensionOpensOneSupportTicket(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	school := w.School("Extension High")
	learner := w.Person("student", "", 0)
	head := w.Person("institution", "headteacher", school)
	ask := func(who int64, payer string) (int, string) {
		t.Helper()
		code, body := w.Call(who, http.MethodPost, pathExtension, map[string]any{"payer": payer})
		ref, _ := body["ticket_ref"].(string)
		return code, ref
	}
	ticket := func(ref string) (category, tenant, description string, sla int) {
		t.Helper()
		if err := w.Pool.QueryRow(ctx, `SELECT category, tenant, description, sla_hours FROM command_support_tickets WHERE ref = $1 AND status = 'Open'`, ref).
			Scan(&category, &tenant, &description, &sla); err != nil {
			t.Fatalf("the ticket in Support & Escalations: %v", err)
		}
		return category, tenant, description, sla
	}

	code, ref := ask(learner, "learner")
	if code != http.StatusCreated || ref == "" {
		t.Fatalf("a learner asks for more time: %d %q", code, ref)
	}
	if category, tenant, description, sla := ticket(ref); category != "Billing" || tenant != "Platform" || sla != 24 || !strings.Contains(description, "learner plan") {
		t.Errorf("the learner's ticket = %s %s %d %q", category, tenant, sla, description)
	}
	if code, again := ask(learner, "learner"); code != http.StatusOK || again != ref {
		t.Errorf("asking again while it is open = %d %q, want 200 and %q", code, again, ref)
	}
	if code, ref := ask(head, "school"); code != http.StatusCreated {
		t.Errorf("a headteacher asks for the school = %d", code)
	} else if _, tenant, _, _ := ticket(ref); !strings.HasPrefix(tenant, "Extension High") {
		t.Errorf("the school's ticket is for %q", tenant)
	}
	if code, _ := ask(learner, "school"); code != http.StatusForbidden {
		t.Errorf("a learner asks for a school's plan = %d, want 403", code)
	}
	if code, _ := ask(learner, "parent"); code != http.StatusBadRequest {
		t.Errorf("a plan Maple doesn't sell = %d, want 400", code)
	}
	if code, _ := ask(0, "learner"); code != http.StatusUnauthorized {
		t.Errorf("a visitor = %d, want 401", code)
	}
}
