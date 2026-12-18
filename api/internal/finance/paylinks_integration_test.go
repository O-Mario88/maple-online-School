package finance

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

// payLinkPath is where a family opens the link the school sent.
func payLinkPath(token string) string { return "/api/v1/pay-links/" + token + "/" }

// issuePayLink has the headteacher issue a link for the invoice and returns its token.
func (s school) issuePayLink(t *testing.T, invoice int64) string {
	t.Helper()
	code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/pay-link/", nil)
	token, _ := res["token"].(string)
	if code != http.StatusCreated || len(token) != 43 || res["path"] != "/pay/"+token || res["expires_at"] == nil {
		t.Fatalf("issue a pay link: %d %v", code, res)
	}
	return token
}

func TestAFamilyPaysAnInvoiceFromItsPayLink(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	if code, _ := s.w.Call(s.parent, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/pay-link/", nil); code != http.StatusForbidden {
		t.Errorf("only the school's fees staff issue pay links: %d", code)
	}
	if code, _ := s.w.Call(s.outsiderParent, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/pay-link/", nil); code != http.StatusNotFound {
		t.Errorf("another family can't see the invoice at all: %d", code)
	}
	token := s.issuePayLink(t, invoice)

	// Opened without signing in: the school, the learner, what is owed and how to pay.
	code, link := s.w.Call(0, http.MethodGet, payLinkPath(token), nil)
	if code != http.StatusOK {
		t.Fatalf("open the link: %d %v", code, link)
	}
	if school, _ := link["school"].(string); !strings.HasPrefix(school, "Fees School") || link["invoice"] == "" || link["currency"] != "UGX" ||
		link["total_minor"] != float64(650000) || link["paid_minor"] != float64(0) || link["balance_minor"] != float64(650000) ||
		link["status"] != "issued" || link["expires_at"] == nil || link["learner"] == "" {
		t.Errorf("the link shows the invoice: %v", link)
	}
	if lines, _ := link["lines"].([]any); len(lines) != 2 {
		t.Errorf("the link lists the invoice's two fees: %v", link["lines"])
	}
	if methods, _ := link["methods"].([]any); len(methods) != 3 || methods[0] != "mtn_momo" || methods[1] != "airtel_money" || methods[2] != "card" {
		t.Errorf("the link offers the connected methods only: %v", link["methods"])
	}
	for _, bad := range []string{"short", token[:42] + "!", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"} {
		if code, _ := s.w.Call(0, http.MethodGet, payLinkPath(bad), nil); code != http.StatusNotFound {
			t.Errorf("a link Maple didn't issue opens nothing (%s): %d", bad, code)
		}
	}

	// Paying from the link: a retry takes the money once; only connected methods are taken.
	checkout := payLinkPath(token) + "checkout/"
	pay := map[string]any{"amount_minor": 650000, "method": "mtn_momo", "phone": "+256772000111"}
	if code, _ := s.w.Call(0, http.MethodPost, checkout, pay); code != http.StatusBadRequest {
		t.Errorf("a payment needs an Idempotency-Key: %d", code)
	}
	if code, _ := s.w.CallWithHeaders(0, http.MethodPost, checkout, map[string]any{"amount_minor": 650000, "method": "cash"}, map[string]string{"Idempotency-Key": "link-cash"}); code != http.StatusBadRequest {
		t.Errorf("cash isn't paid through a link: %d", code)
	}
	if code, _ := s.w.CallWithHeaders(0, http.MethodPost, checkout, map[string]any{"amount_minor": 650001, "method": "mtn_momo", "phone": "+256772000111"}, map[string]string{"Idempotency-Key": "link-over"}); code != http.StatusBadRequest {
		t.Errorf("a link can't pay more than the balance: %d", code)
	}
	code, pending := s.w.CallWithHeaders(0, http.MethodPost, checkout, pay, map[string]string{"Idempotency-Key": "link-1"})
	if code != http.StatusAccepted || pending["status"] != "pending" || pending["amount_minor"] != float64(650000) {
		t.Fatalf("pay from the link: %d %v", code, pending)
	}
	if _, leaked := pending["payer_phone"]; leaked {
		t.Errorf("the link's answer leaves out the payer's number and the provider's reference: %v", pending)
	}
	if _, again := s.w.CallWithHeaders(0, http.MethodPost, checkout, pay, map[string]string{"Idempotency-Key": "link-1"}); again["id"] != pending["id"] {
		t.Errorf("a retry returns the same payment: %v then %v", pending, again)
	}
	paymentPath := payLinkPath(token) + "payments/" + itoa(int64(pending["id"].(float64))) + "/"

	// The provider confirms it; the link then shows the receipt and the invoice paid.
	ref := providerReference(t, s, int64(pending["id"].(float64)))
	if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 650000, "currency": "UGX"}, true); code != http.StatusOK {
		t.Fatalf("confirm: %d", code)
	}
	if code, done := s.w.Call(0, http.MethodGet, paymentPath, nil); code != http.StatusOK || done["status"] != "successful" || done["receipt_number"] == nil {
		t.Errorf("the link shows the receipt: %d %v", code, done)
	}
	if _, paid := s.w.Call(0, http.MethodGet, payLinkPath(token), nil); paid["status"] != "paid" || paid["balance_minor"] != float64(0) || paid["paid_minor"] != float64(650000) {
		t.Errorf("the link shows the invoice paid: %v", paid)
	}
	if code, _ := s.w.CallWithHeaders(0, http.MethodPost, checkout, map[string]any{"amount_minor": 1000, "method": "card"}, map[string]string{"Idempotency-Key": "link-2"}); code != http.StatusBadRequest {
		t.Errorf("a paid invoice takes no more: %d", code)
	}

	// Another invoice's link can't read this payment.
	other := s.otherInvoice(t)
	otherToken := s.issuePayLink(t, other)
	if code, _ := s.w.Call(0, http.MethodGet, payLinkPath(otherToken)+"payments/"+itoa(int64(pending["id"].(float64)))+"/", nil); code != http.StatusNotFound {
		t.Errorf("a payment shows only on its own invoice's link: %d", code)
	}

	// An expired link says so and takes nothing.
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE fin_pay_links SET created_at = now() - interval '20 days', expires_at = now() - interval '1 day' WHERE invoice_id = $1`, other); err != nil {
		t.Fatal(err)
	}
	if code, _ := s.w.Call(0, http.MethodGet, payLinkPath(otherToken), nil); code != http.StatusGone {
		t.Errorf("an expired link is gone: %d", code)
	}
	if code, _ := s.w.CallWithHeaders(0, http.MethodPost, payLinkPath(otherToken)+"checkout/", pay, map[string]string{"Idempotency-Key": "link-3"}); code != http.StatusGone {
		t.Errorf("an expired link takes no payment: %d", code)
	}
}

// providerReference is the sandbox's reference for a payment, as the provider's webhook quotes it.
func providerReference(t *testing.T, s school, payment int64) string {
	t.Helper()
	var ref string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT provider_reference FROM fin_payments WHERE id = $1`, payment).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	return ref
}

// otherInvoice is the second learner's invoice from billed.
func (s school) otherInvoice(t *testing.T) int64 {
	t.Helper()
	var id int64
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT id FROM fin_invoices WHERE school_id = $1 AND student_id = $2`, s.id, s.other).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// The link names who the invoice is for as its design does: the learner's level and photo, the guardian whose
// link to them the school approved, and the academic year of the invoice's term.
func TestAPayLinkNamesTheLearnerAsItsDesignDoes(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	token := s.issuePayLink(t, invoice)
	ctx := t.Context()
	var guardian, level, year string
	if err := s.w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, s.parent).Scan(&guardian); err != nil {
		t.Fatal(err)
	}
	if err := s.w.Pool.QueryRow(ctx, `SELECT COALESCE(cl.name, ''), to_char(t.start_date, 'YYYY') FROM fin_invoices i
		JOIN classes_class c ON c.id = i.class_id LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		JOIN scheduling_academicterm t ON t.id = i.term_id WHERE i.id = $1`, invoice).Scan(&level, &year); err != nil {
		t.Fatal(err)
	}
	if _, err := s.w.Pool.Exec(ctx, `UPDATE accounts_user SET photo_key = 'people/learner.png' WHERE id = $1`, s.student); err != nil {
		t.Fatal(err)
	}
	code, link := s.w.Call(0, http.MethodGet, payLinkPath(token), nil)
	if code != http.StatusOK {
		t.Fatalf("open the link: %d %v", code, link)
	}
	if link["guardian"] != guardian || link["level"] != level || link["academic_year"] != year ||
		link["learner_photo"] != "/api/v1/site/assets/people/learner.png" {
		t.Errorf("the link names the learner: guardian %v, level %v, year %v, photo %v (want %q, %q, %q)",
			link["guardian"], link["level"], link["academic_year"], link["learner_photo"], guardian, level, year)
	}
}
