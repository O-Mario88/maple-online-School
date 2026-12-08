package finance

import (
	"net/http"
	"testing"
)

const commandTransactionsURL = "/api/v1/command/transactions/"

// transactionFor finds one payment's row in the list Maple sees for every school.
func transactionFor(body map[string]any, id int64) map[string]any {
	list, _ := body["transactions"].([]any)
	for _, raw := range list {
		row, _ := raw.(map[string]any)
		if row["id"] == float64(id) {
			return row
		}
	}
	return nil
}

func TestMapleSeesEverySchoolsFeePayments(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	admin := s.w.Person("admin", "", 0)

	code, cash := s.recordCash(invoice, 300000, "cmd-cash", false)
	if code != http.StatusCreated {
		t.Fatalf("record cash: %d %v", code, cash)
	}
	code, pending := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{
		"invoice": invoice, "amount_minor": 350000, "method": "mtn_momo", "phone": "+256772000111",
	}, map[string]string{"Idempotency-Key": "cmd-momo"})
	if code != http.StatusAccepted {
		t.Fatalf("checkout: %d %v", code, pending)
	}

	for _, who := range []int64{s.head, s.parent, 0} {
		if code, _ := s.w.Call(who, http.MethodGet, commandTransactionsURL, nil); code != http.StatusForbidden && code != http.StatusUnauthorized {
			t.Errorf("only Maple's admins see every school's payments (user %d): %d", who, code)
		}
	}

	code, body := s.w.Call(admin, http.MethodGet, commandTransactionsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("command transactions: %d %v", code, body)
	}
	if body["currency"] != "UGX" {
		t.Errorf("currency = %v", body["currency"])
	}
	totals, _ := body["totals"].(map[string]any)
	if c, _ := totals["collected_minor"].(float64); c < 300000 {
		t.Errorf("collected counts the cash: %v", totals)
	}
	if n, _ := totals["pending"].(float64); n < 1 {
		t.Errorf("the waiting payment is counted: %v", totals)
	}

	paid := transactionFor(body, int64(cash["id"].(float64)))
	if paid == nil {
		t.Fatalf("the cash payment is listed: %v", body["transactions"])
	}
	if school, _ := paid["school"].(string); school == "" || paid["method"] != "cash" || paid["amount_minor"] != float64(300000) ||
		paid["currency"] != "UGX" || paid["status"] != "successful" || paid["invoice"] == "" || paid["receipt"] == nil || paid["created_at"] == nil {
		t.Errorf("a paid row says where, how, how much and its receipt: %v", paid)
	}
	waiting := transactionFor(body, int64(pending["id"].(float64)))
	if waiting == nil || waiting["status"] != "pending" || waiting["method"] != "mtn_momo" || waiting["provider"] == "" || waiting["receipt"] != nil {
		t.Errorf("a waiting row has its provider and no receipt yet: %v", waiting)
	}
	for _, leak := range []string{"payer_phone", "provider_reference", "student", "learner", "idempotency_key"} {
		if _, ok := paid[leak]; ok {
			t.Errorf("rows leave out %s: %v", leak, paid)
		}
	}
}
