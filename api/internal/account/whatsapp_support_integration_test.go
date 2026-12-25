package account

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// D-38: "Chat with support on WhatsApp" on the help page asks Maple's support team to message the account on
// WhatsApp. It opens one ticket in Command's Support & Escalations with the number to message; asking again while
// it is open does not open another, and an account with no phone number is told to add one first.
func TestAskingToChatOnWhatsAppOpensOneSupportTicket(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	learner := w.Person("student", "", 0)
	if code, body := w.Call(learner, http.MethodPost, pathWhatsAppSupport, nil); code != http.StatusBadRequest || body["code"] != "no_phone" {
		t.Fatalf("no phone number on the account: want 400 no_phone, got %d %v", code, body)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE accounts_user SET phone = '+256 772 000 111' WHERE id = $1`, learner); err != nil {
		t.Fatal(err)
	}

	code, body := w.Call(learner, http.MethodPost, pathWhatsAppSupport, nil)
	ref, _ := body["ticket_ref"].(string)
	if code != http.StatusCreated || ref == "" {
		t.Fatalf("asking to chat on WhatsApp: want 201 with a ticket, got %d %v", code, body)
	}
	var category, status, description string
	var sla int
	if err := w.Pool.QueryRow(ctx, `SELECT category, status, sla_hours, description FROM command_support_tickets WHERE ref = $1`, ref).
		Scan(&category, &status, &sla, &description); err != nil {
		t.Fatalf("the ticket in Support & Escalations: %v", err)
	}
	if category != "WhatsApp" || status != "Open" || sla != 1 || description == "" {
		t.Errorf("an open WhatsApp ticket answered within the hour: %s %s %d %q", category, status, sla, description)
	}
	var messages int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM command_support_messages m JOIN command_support_tickets t ON t.id = m.ticket_id
		WHERE t.ref = $1 AND m.body LIKE '%+256 772 000 111%'`, ref).Scan(&messages); err != nil || messages != 1 {
		t.Errorf("the ticket's message carries the number to message: %d %v", messages, err)
	}

	code, again := w.Call(learner, http.MethodPost, pathWhatsAppSupport, nil)
	if code != http.StatusOK || again["ticket_ref"] != ref {
		t.Errorf("asking again while it is open: want 200 and the same ticket, got %d %v", code, again)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE command_support_tickets SET status = 'Resolved' WHERE ref = $1`, ref); err != nil {
		t.Fatal(err)
	}
	if code, later := w.Call(learner, http.MethodPost, pathWhatsAppSupport, nil); code != http.StatusCreated || later["ticket_ref"] == ref {
		t.Errorf("once it is resolved, a new ask opens a new ticket: %d %v", code, later)
	}
	if code, _ := w.Call(0, http.MethodPost, pathWhatsAppSupport, nil); code != http.StatusUnauthorized {
		t.Errorf("a visitor signs in first: want 401, got %d", code)
	}
}
