package account

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestSharedCheckoutAndConcerns(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := context.Background()
	userID := w.Person("student", "", 0)

	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO shared_checkout_config (id, item_title, seller_name, price_ugx, wallet_default_ugx, methods_json, guarantee_text)
		VALUES (1, 'P7 Mathematics Revision Bootcamp', 'Ms. Sarah Kimani', 30000, 10000, '["MTN MoMo","Airtel Money","Card"]', 'Protected payment.')
		ON CONFLICT (id) DO UPDATE SET item_title = EXCLUDED.item_title`); err != nil {
		t.Fatalf("seed checkout config: %v", err)
	}
	// Where payments are real, nobody was asked for this money, so no receipt says it came.
	if code, body := w.Call(userID, http.MethodPost, pathSharedCheckout+"pay/", map[string]any{
		"payment_method": "MTN MoMo", "phone_number": "0772123456",
	}); code != http.StatusServiceUnavailable || body["code"] != "no_provider" {
		t.Fatalf("paying with no provider = %d %v, want 503 no_provider", code, body)
	}
	h.WithTestPayments(true)

	// 1. Checkout GET + POST pay (verifying client-supplied price_ugx cannot tamper with authoritative server price)
	code, body := w.Call(userID, http.MethodGet, pathSharedCheckout, nil)
	if code != http.StatusOK || body["item"] == "" {
		t.Fatalf("GET checkout = %d: %v", code, body)
	}
	code, body = w.Call(userID, http.MethodPost, pathSharedCheckout+"pay/", map[string]any{
		"price_ugx":      1,
		"use_wallet":     true,
		"payment_method": "MTN MoMo",
		"phone_number":   "0772123456",
	})
	if code != http.StatusCreated || body["status"] != "completed" {
		t.Fatalf("POST checkout pay = %d: %v", code, body)
	}
	if body["price_ugx"] != float64(30000) {
		t.Fatalf("POST checkout pay must ignore tampered client price: want 30000, got %v", body["price_ugx"])
	}

	// 2. Concerns GET + POST submit (must also escalate into command_support_tickets for Platform Admins)
	code, body = w.Call(userID, http.MethodGet, pathSharedConcerns, nil)
	if code != http.StatusOK {
		t.Fatalf("GET concerns = %d: %v", code, body)
	}
	code, body = w.Call(userID, http.MethodPost, pathSharedConcerns, map[string]any{
		"kind":          "Child safety",
		"description":   "Need moderation review.",
		"attach_screen": true,
		"screen_path":   "/classroom/fractions-live",
	})
	if code != http.StatusCreated || body["status"] != "received" {
		t.Fatalf("POST concern = %d: %v", code, body)
	}
	ticketRef, _ := body["ticket_ref"].(string)
	if ticketRef == "" {
		t.Fatalf("POST concern must return ticket_ref linking to command_support_tickets: %v", body)
	}
	var ticketID int64
	var ticketCategory, ticketPriority, ticketStatus string
	if err := w.Pool.QueryRow(ctx, `
		SELECT id, category, priority, status FROM command_support_tickets WHERE ref = $1`, ticketRef).Scan(
		&ticketID, &ticketCategory, &ticketPriority, &ticketStatus); err != nil {
		t.Fatalf("concern report did not create command_support_tickets row for %s: %v", ticketRef, err)
	}
	if ticketCategory != "Safeguarding" || ticketPriority != "High" || ticketStatus != "Escalated" {
		t.Fatalf("unexpected support ticket fields: category=%q priority=%q status=%q", ticketCategory, ticketPriority, ticketStatus)
	}
	var msgCount int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM command_support_messages WHERE ticket_id = $1`, ticketID).Scan(&msgCount); err != nil || msgCount != 1 {
		t.Fatalf("expected 1 initial message on safeguarding ticket %d, got count=%d err=%v", ticketID, msgCount, err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_support_tickets WHERE id = $1`, ticketID)
	})

	// 3. The sample live room is gone: it answered anyone signed in with a class that was never theirs (acceptance audit
	// A105). A real class opens its own room, for those enrolled in it (internal/livesessions).
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		path := "/api/v1/shared/classroom/p7-maths-revision-bootcamp/"
		if method == http.MethodPost {
			path += "chat/"
		}
		if code, body := w.Call(userID, method, path, nil); code != http.StatusNotFound {
			t.Fatalf("%s the sample room: want 404, got %d (%v)", method, code, body)
		}
	}
}
