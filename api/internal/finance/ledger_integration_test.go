package finance

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// pay records a payment the bursar was handed, with the slip's reference when there is one.
func (s school) pay(t *testing.T, invoice, amount int64, method, ref, key string) {
	t.Helper()
	code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": amount, "method": method, "reference": ref, "confirm_duplicate": true,
	}, map[string]string{"Idempotency-Key": key})
	if code != http.StatusCreated {
		t.Fatalf("pay %d by %s: %d %v", amount, method, code, res)
	}
}

func TestAStudentsLedgerForTheTerm(t *testing.T) {
	s := newSchool(t)
	registrar := s.w.Person("teacher", "registrar", s.id)
	invoice := s.billed(t) // Tuition 500,000 + Lunch 150,000
	if code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/fee-items/", map[string]any{
		"school": s.id, "name": "Boarding Fee", "amount_minor": 1200000, "currency": "UGX", "applies_to": "boarding",
	}); code != http.StatusCreated {
		t.Fatalf("boarding fee: %d %v", code, res)
	}
	adjust := func(who int64, body map[string]any) (int, map[string]any) {
		return s.w.Call(who, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/adjust/", body)
	}

	if code, _ := adjust(s.teacher, map[string]any{"amount_minor": 100000, "reason": "Sibling discount"}); code != http.StatusNotFound {
		t.Errorf("a teacher doesn't see the invoice to adjust it: %d", code)
	}
	if code, _ := adjust(s.bursar, map[string]any{"amount_minor": 100000, "reason": "ok"}); code != http.StatusBadRequest {
		t.Errorf("an adjustment gives a reason of five characters or more: %d", code)
	}
	if code, _ := adjust(s.bursar, map[string]any{"amount_minor": 900000, "reason": "Too much waived"}); code != http.StatusBadRequest {
		t.Errorf("an adjustment is at most what the invoice owes: %d", code)
	}
	if code, _ := adjust(registrar, map[string]any{"amount_minor": 100000, "reason": "Partial Scholarship"}); code == http.StatusCreated {
		t.Errorf("the registrar doesn't adjust fees: %d", code)
	}
	code, adj := adjust(s.bursar, map[string]any{"amount_minor": 100000, "reason": "Partial Scholarship"})
	if code != http.StatusCreated || adj["reference"] != "ADJ-000001" {
		t.Fatalf("the bursar posts an adjustment journal: %d %v", code, adj)
	}
	if code, res := adjust(s.bursar, map[string]any{"amount_minor": 520000, "reason": "Full bursary from the board"}); code != http.StatusConflict || res["code"] != "authorization_needed" {
		t.Errorf("above UGX 500,000 it needs the head teacher's authorization: %d %v", code, res)
	}
	_, inv := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["credited_minor"] != float64(100000) || inv["balance_minor"] != float64(550000) {
		t.Errorf("the adjustment is credited on the invoice: %v", inv)
	}

	s.pay(t, invoice, 300000, "bank", "UTB789012", "ledger-bank")
	s.pay(t, invoice, 120000, "airtel_money", "AIRTEL34567", "ledger-airtel")
	if code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 1000, "method": "bank", "reference": "UTB789012", "confirm_duplicate": true,
	}, map[string]string{"Idempotency-Key": "ledger-again"}); code != http.StatusConflict {
		t.Errorf("a bank slip is recorded once: %d %v", code, res)
	}
	if code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 1000, "method": "mtn_momo",
	}, map[string]string{"Idempotency-Key": "ledger-noref"}); code != http.StatusBadRequest {
		t.Errorf("mobile money the bursar records carries its transaction reference: %d %v", code, res)
	}

	path := "/api/v1/finance/students/" + itoa(s.student) + "/ledger/?school=" + itoa(s.id) + "&term=" + itoa(s.term)
	if code, _ := s.w.Call(s.teacher, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("a teacher doesn't see a learner's fees: %d", code)
	}
	if code, _ := s.w.Call(registrar, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("nor does the registrar: %d", code)
	}
	code, l := s.w.Call(s.bursar, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("ledger: %d %v", code, l)
	}
	if st := l["student"].(map[string]any); st["residence"] != "day" || st["class"] == "" || st["active"] != true || !hasKey(st, "photo_url") {
		t.Errorf("the ledger names the learner, their class and that they are a day scholar: %v", st)
	}
	totals := l["totals"].(map[string]any)
	for k, want := range map[string]float64{"fees_minor": 650000, "paid_minor": 420000, "adjusted_minor": 100000, "refunded_minor": 0, "outstanding_minor": 130000} {
		if totals[k] != want {
			t.Errorf("totals %s = %v, want %v (%v)", k, totals[k], want, totals)
		}
	}
	breakdown := l["breakdown"].([]any)
	want := []string{"Tuition 500000 500000 Paid", "Lunch 150000 20000 Partial", "Boarding Fee 0 0 N/A"}
	if len(breakdown) != len(want) {
		t.Fatalf("breakdown: %v", breakdown)
	}
	for i, row := range breakdown {
		r := row.(map[string]any)
		got := r["item"].(string) + " " + itoa(int64(r["amount_minor"].(float64))) + " " + itoa(int64(r["paid_minor"].(float64))) + " " + r["status"].(string)
		if got != want[i] {
			t.Errorf("breakdown row %d = %q, want %q", i, got, want[i])
		}
	}
	tx := l["transactions"].([]any)
	lines := make([]string, 0, len(tx))
	for _, row := range tx {
		r := row.(map[string]any)
		lines = append(lines, strings.Join([]string{r["type"].(string), r["description"].(string), r["method"].(string), r["reference"].(string),
			itoa(int64(r["debit_minor"].(float64))), itoa(int64(r["credit_minor"].(float64))), itoa(int64(r["balance_minor"].(float64)))}, "|"))
	}
	wantTx := []string{
		"Balance|Opening Balance|-|-|0|0|0",
		"Invoice|Invoice INV-000001 (Term 3)|-|INV-000001|650000|0|-650000",
		"Adjustment|Partial Scholarship|-|ADJ-000001|0|100000|-550000",
		"Payment|Bank Transfer Payment|Bank Transfer|UTB789012|0|300000|-250000",
		"Payment|Mobile Money Payment|Airtel Money|AIRTEL34567|0|120000|-130000",
	}
	if strings.Join(lines, "\n") != strings.Join(wantTx, "\n") {
		t.Errorf("transactions:\n%s\nwant:\n%s", strings.Join(lines, "\n"), strings.Join(wantTx, "\n"))
	}
	if by := tx[2].(map[string]any)["by"]; by == "" || by == "System" {
		t.Errorf("an adjustment names who posted it: %v", by)
	}
	if ids := tx[3].(map[string]any); ids["payment"] == nil || ids["invoice"] == nil {
		t.Errorf("a payment row carries its payment and invoice for reversing it: %v", ids)
	}
	if months := l["trend"].([]any); len(months) == 0 || months[len(months)-1].(map[string]any)["outstanding_minor"] != float64(130000) {
		t.Errorf("the trend ends on what is owed now: %v", months)
	}
	if code, _ := s.w.Call(s.parent, http.MethodGet, path, nil); code != http.StatusOK {
		t.Errorf("a parent sees their child's ledger: %d", code)
	}

	export := func(format string) string {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/v1/finance/students/"+itoa(s.student)+"/ledger/export/?school="+itoa(s.id)+"&term="+itoa(s.term)+"&format="+format, nil)
		code, body := s.w.Raw(s.bursar, req)
		if code != http.StatusOK {
			t.Fatalf("export %s: %d %s", format, code, body)
		}
		return body
	}
	if csv := export("csv"); !strings.HasPrefix(csv, "Date,Description,Type,Payment Method,Reference,Debit (UGX),Credit (UGX),Balance (UGX),Created By\r\n") || !strings.Contains(csv, "UTB789012,0,300000,-250000") {
		t.Errorf("the ledger exports as the page lists it: %q", csv)
	}
	if qb := export("quickbooks"); !strings.HasPrefix(qb, "Journal No,Journal Date,Account,Debits,Credits,Description,Name\r\n") || !strings.Contains(qb, "ADJ-000001") {
		t.Errorf("the QuickBooks journal import lists each double entry: %q", qb)
	}
	if xero := export("xero"); !strings.HasPrefix(xero, "*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount\r\n") || !strings.Contains(xero, "-300000") {
		t.Errorf("the Xero manual journal import signs credits negative: %q", xero)
	}
}

func hasKey(m map[string]any, k string) bool {
	_, ok := m[k]
	return ok
}
