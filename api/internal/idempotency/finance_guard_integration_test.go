package idempotency_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const webhookSecret = "test-webhook-secret-of-enough-length"

// bursary is a school with fees, behind the same sign-in and idempotency middleware as the API
// (cmd/maple-api wraps finance in it too).
type bursary struct {
	classroom
	term   int64
	bursar int64
}

func newBursary(t *testing.T) bursary {
	c := newClassroom(t)
	r := chi.NewRouter()
	finance.NewHandler(finance.NewPostgresStore(c.w.Pool), idempotency.New(c.w.Pool).After(c.w.Auth.RequireUser), finance.Payments{
		WebhookSecret: []byte(webhookSecret),
		Providers:     map[string]finance.Provider{"mtn_momo": finance.Sandbox{}},
	}).Mount(r)
	c.w.Router = r
	b := bursary{classroom: c, term: c.w.Term(c.school)}
	// The school's Bursar records fees and money under Maple's finance policy; the head teacher only oversees.
	b.bursar = c.w.Person("teacher", "class_teacher", c.school)
	if _, err := c.w.Pool.Exec(context.Background(), `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar')`, c.school, b.bursar); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { purgeLedger(c.w, c.school) })
	return b
}

// purgeLedger removes the school's finance rows; ledger rows are immutable outside an explicit purge.
func purgeLedger(w *testkit.World, school int64) {
	ctx := context.Background()
	id := strconv.FormatInt(school, 10)
	_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`SET LOCAL maple.ledger_purge = 'on'`,
			`DELETE FROM fin_audit WHERE school_id = ` + id,
			`DELETE FROM fin_staff WHERE school_id = ` + id,
			`DELETE FROM fin_payments WHERE school_id = ` + id,
			`DELETE FROM fin_invoice_lines WHERE invoice_id IN (SELECT id FROM fin_invoices WHERE school_id = ` + id + `)`,
			`DELETE FROM fin_invoices WHERE school_id = ` + id,
			`DELETE FROM fin_fee_items WHERE school_id = ` + id,
			`DELETE FROM fin_entries WHERE journal_id IN (SELECT id FROM fin_journals WHERE school_id = ` + id + `)`,
			`DELETE FROM fin_journals WHERE school_id = ` + id,
			`DELETE FROM fin_accounts WHERE school_id = ` + id,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		return nil
	})
}

func (b bursary) feeItem(t *testing.T, name, key string) (int, string) {
	t.Helper()
	return b.post(b.bursar, "/api/v1/finance/fee-items/", map[string]any{"school": b.school, "name": name, "amount_minor": 450000, "currency": "UGX", "term": b.term}, key)
}

func TestFeeItemsSaveOncePerKey(t *testing.T) {
	b := newBursary(t)
	code1, first := b.feeItem(t, "Tuition", "fee-once")
	code2, second := b.feeItem(t, "Tuition", "fee-once")
	if code1 != http.StatusCreated || code2 != code1 || second != first {
		t.Fatalf("the second press gets the first answer: %d %s / %d %s", code1, first, code2, second)
	}
	if n := b.count(`SELECT count(*) FROM fin_fee_items WHERE school_id = $1 AND name = 'Tuition'`, b.school); n != 1 {
		t.Errorf("one fee item, got %d", n)
	}
}

func TestInvoicesAreGeneratedOncePerKey(t *testing.T) {
	b := newBursary(t)
	if code, raw := b.feeItem(t, "Tuition", ""); code != http.StatusCreated {
		t.Fatalf("fee item: %d %s", code, raw)
	}
	item := b.count(`SELECT id FROM fin_fee_items WHERE school_id = $1`, b.school)
	// No term on purpose: without one the API can't tell a second run from the first (audit SC-002, T-34).
	body := map[string]any{"class": b.class, "fee_items": []int{item}}
	code1, first := b.post(b.bursar, "/api/v1/finance/invoices/generate/", body, "bill-once")
	code2, second := b.post(b.bursar, "/api/v1/finance/invoices/generate/", body, "bill-once")
	if code1 != http.StatusCreated || code2 != code1 || second != first {
		t.Fatalf("the second press gets the first answer: %d %s / %d %s", code1, first, code2, second)
	}
	if n := b.count(`SELECT count(*) FROM fin_invoices WHERE school_id = $1`, b.school); n != 1 {
		t.Errorf("one invoice for the one learner, got %d", n)
	}
}

// generate bills the class once and returns the learner's invoice.
func (b bursary) invoice(t *testing.T) int64 {
	t.Helper()
	if code, raw := b.feeItem(t, "Tuition", ""); code != http.StatusCreated {
		t.Fatalf("fee item: %d %s", code, raw)
	}
	item := b.count(`SELECT id FROM fin_fee_items WHERE school_id = $1`, b.school)
	if code, raw := b.post(b.bursar, "/api/v1/finance/invoices/generate/", map[string]any{"class": b.class, "term": b.term, "fee_items": []int{item}}, ""); code != http.StatusCreated {
		t.Fatalf("generate: %d %s", code, raw)
	}
	return int64(b.count(`SELECT id FROM fin_invoices WHERE school_id = $1`, b.school))
}

func TestARepeatedPaymentIsAnsweredFromTheFirst(t *testing.T) {
	b := newBursary(t)
	invoice := b.invoice(t)
	body := map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "cash"}
	code1, first := b.post(b.bursar, "/api/v1/finance/payments/", body, "pay-once")
	if code1 != http.StatusCreated {
		t.Fatalf("the first payment passes through to finance unchanged: %d %s", code1, first)
	}
	code2, second := b.post(b.bursar, "/api/v1/finance/payments/", body, "pay-once")
	if code2 != code1 || second != first {
		t.Errorf("the repeat is the first answer: %d %s, want %d %s", code2, second, code1, first)
	}
	if n := b.count(`SELECT count(*) FROM fin_payments WHERE invoice_id = $1`, invoice); n != 1 {
		t.Errorf("one payment, got %d", n)
	}
}

func TestARepeatedCheckoutIsAnsweredFromTheFirst(t *testing.T) {
	b := newBursary(t)
	invoice := b.invoice(t)
	body := map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "mtn_momo", "phone": "+256772000111"}
	code1, first := b.post(b.parent, "/api/v1/finance/payments/checkout/", body, "prompt-once")
	code2, second := b.post(b.parent, "/api/v1/finance/payments/checkout/", body, "prompt-once")
	if code1 != http.StatusAccepted || code2 != code1 || second != first {
		t.Fatalf("one prompt, the repeat answered from it: %d %s / %d %s", code1, first, code2, second)
	}
	if n := b.count(`SELECT count(*) FROM fin_payments WHERE invoice_id = $1`, invoice); n != 1 {
		t.Errorf("one pending payment, got %d", n)
	}
}

func TestWebhooksAreNotGuarded(t *testing.T) {
	b := newBursary(t)
	invoice := b.invoice(t)
	_, raw := b.post(b.parent, "/api/v1/finance/payments/checkout/", map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "mtn_momo", "phone": "+256772000111"}, "prompt-hook")
	var pending map[string]any
	_ = json.Unmarshal([]byte(raw), &pending)
	ref, _ := pending["provider_reference"].(string)
	hook, _ := json.Marshal(map[string]any{"reference": ref, "status": "successful", "amount_minor": 1000, "currency": "UGX"})
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	mac.Write(hook)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhooks/sandbox/", bytes.NewReader(hook))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Maple-Signature", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	req.Header.Set("Idempotency-Key", "webhook-key")
	rec := httptest.NewRecorder()
	b.w.Router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("a signed webhook with a key is handled by finance as before: %d %s", rec.Code, rec.Body.String())
	}
	if n := b.count(`SELECT count(*) FROM idempotent_requests WHERE key = 'webhook-key'`); n != 0 {
		t.Errorf("no one is signed in on a webhook, so the guard stores nothing, got %d", n)
	}
	if n := b.count(`SELECT count(*) FROM fin_payments WHERE invoice_id = $1 AND status = 'successful'`, invoice); n != 1 {
		t.Errorf("the webhook settled the payment, got %d", n)
	}
}
