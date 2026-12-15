package books_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// sentMail keeps the emails the API sends instead of sending them.
type sentMail struct {
	mu   sync.Mutex
	sent []signup.Message
}

func (m *sentMail) Send(_ context.Context, msg signup.Message) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sent = append(m.sent, msg)
	return nil
}

// payWorld is the books API with the sandbox provider and a mailbox, as the API runs in development.
func payWorld(t *testing.T) (*testkit.World, *books.Handler, *sentMail) {
	t.Helper()
	w := testkit.New(t)
	mail := &sentMail{}
	providers := map[string]finance.Provider{"mtn_momo": finance.Sandbox{}, "airtel_money": finance.Sandbox{}, "card": finance.Sandbox{}}
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithPayments(providers), books.WithMailer(mail, "https://app.maple.test"))
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	w.Router = r
	return w, h, mail
}

// sample adds rows for the test and removes them when it ends.
func sample(t *testing.T, w *testkit.World, insert, remove string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), insert, args...); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), remove, args...) })
}

func has(list any, key, want string) bool {
	for _, x := range list.([]any) {
		if x.(map[string]any)[key] == want {
			return true
		}
	}
	return false
}

func TestAnInvoiceIsPricedFromThePriceListInItsCurrency(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	sample(t, w, `INSERT INTO maple_price_list (item, kind, price_ugx, position) VALUES ($1, 'Institution', 125000, 401)`,
		`DELETE FROM maple_price_list WHERE item = $1`, "Test Primary Tuition (per learner, term)")
	sample(t, w, `INSERT INTO maple_fx_rates (currency, per_ugx) VALUES ('KES', $1) ON CONFLICT (currency) DO UPDATE SET per_ugx = EXCLUDED.per_ugx`,
		`DELETE FROM maple_fx_rates WHERE currency = 'KES' AND per_ugx = $1`, 0.0348)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_customers WHERE name = 'Test Lakeside Academy'`)
	})

	inv := raise(t, w, admin, map[string]any{
		"kind": "Institution", "customer": "Test Lakeside Academy", "item": "Test Primary Tuition (per learner, term)",
		"qty": 100, "currency": "KES", "recurring": true,
	})
	// 125,000 shillings at 0.0348 is KES 4,350.00 a learner, kept in cents.
	line := inv["lines"].([]any)[0].(map[string]any)
	if inv["currency"] != "KES" || line["unit_price_minor"] != float64(435_000) || line["qty"] != float64(100) {
		t.Fatalf("priced %v %v", inv["currency"], line)
	}
	if totals(inv)["total_minor"] != float64(43_500_000) || totals(inv)["total_ugx"] != float64(12_500_000) {
		t.Errorf("totals %v", totals(inv))
	}
	if inv["recurring"] != true || inv["terms"] != "Net 14" || inv["description"] != "Test Primary Tuition (per learner, term)" {
		t.Errorf("recurring %v, terms %v, description %v", inv["recurring"], inv["terms"], inv["description"])
	}

	code, page := w.Call(admin, http.MethodGet, invoicesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d", code)
	}
	if !has(page["customers"], "name", "Test Lakeside Academy") || !has(page["price_list"], "item", "Test Primary Tuition (per learner, term)") || !has(page["fx"], "currency", "KES") {
		t.Errorf("the page leaves out the new customer, the price list or the rate: %v %v %v", page["customers"], page["price_list"], page["fx"])
	}
	if code, got := w.Call(admin, http.MethodPost, invoicesPath, map[string]any{"kind": "Institution", "customer": "Test Lakeside Academy", "item": "Nothing Maple sells", "qty": 1}); code != http.StatusBadRequest {
		t.Errorf("an item that isn't on the price list: %d %v", code, got)
	}
	if code, got := w.Call(admin, http.MethodPost, invoicesPath, map[string]any{"kind": "Institution", "customer": "Test Lakeside Academy", "item": "Test Primary Tuition (per learner, term)", "qty": 1, "currency": "TZS"}); code != http.StatusBadRequest {
		t.Errorf("a currency Maple doesn't bill in: %d %v", code, got)
	}
}

func TestADraftForALearnerUnder18WaitsForTheirGuardian(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	young := map[string]any{
		"kind": "Student", "customer": "Test Young Learner", "learner_age": 13, "draft": true,
		"lines": []map[string]any{{"description": "Math Mastery Subject", "qty": 1, "unit_price_minor": 250_000}},
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_customers WHERE name = 'Test Young Learner'`)
	})
	draft := raise(t, w, admin, young)
	if draft["status"] != "Draft" {
		t.Fatalf("a draft for a 13-year-old with no guardian: %v", draft["status"])
	}
	if code, got := onInvoice(t, w, admin, draft["number"].(string), "issue", nil); code != http.StatusConflict {
		t.Errorf("issuing it before a guardian is known: %d %v", code, got)
	}
	young["draft"] = false
	if code, _ := w.Call(admin, http.MethodPost, invoicesPath, young); code != http.StatusBadRequest {
		t.Errorf("issuing straight away with no guardian: %d", code)
	}
}

func TestAReminderIsEmailedToTheCustomerAndKeptInTheHistory(t *testing.T) {
	w, _, mail := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	sample(t, w, `INSERT INTO maple_customers (name, kind, place, contact, email) VALUES ($1, 'Institution', 'Gulu', 'Test Bursar', 'bursar@reminder.maple.test')`,
		`DELETE FROM maple_customers WHERE name = $1`, "Test Reminder School")
	inv := raise(t, w, admin, map[string]any{
		"kind": "Institution", "customer": "Test Reminder School",
		"lines": []map[string]any{{"description": "Secondary Tuition", "qty": 2, "unit_price_minor": 150_000}},
	})
	number := inv["number"].(string)

	code, got := onInvoice(t, w, admin, number, "remind", nil)
	if code != http.StatusOK {
		t.Fatalf("remind: %d %v", code, got)
	}
	if action := got["events"].([]any)[0].(map[string]any)["action"].(string); !strings.Contains(action, "Reminder emailed to bursar@reminder.maple.test") || !strings.Contains(action, "due in 14 days") {
		t.Errorf("the history says %q", action)
	}
	if len(mail.sent) != 1 || mail.sent[0].To != "bursar@reminder.maple.test" || !strings.Contains(mail.sent[0].Body, "UGX 300,000") || !strings.Contains(mail.sent[0].Subject, number) {
		t.Fatalf("sent %v", mail.sent)
	}

	draft := raise(t, w, admin, tuition(true))["number"].(string)
	if code, _ := onInvoice(t, w, admin, draft, "remind", nil); code != http.StatusConflict {
		t.Errorf("reminding about a draft: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 300_000, "method": "Cash at school"}); code != http.StatusOK {
		t.Fatalf("paying in cash at school: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, number, "remind", nil); code != http.StatusConflict {
		t.Errorf("reminding about a paid invoice: %d", code)
	}
}

func TestAPaymentLinkIsPaidWhenTheProviderConfirms(t *testing.T) {
	w, h, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	number := raise(t, w, admin, tuition(false))["number"].(string)

	code, link := onInvoice(t, w, admin, number, "link", nil)
	if code != http.StatusCreated {
		t.Fatalf("link: %d %v", code, link)
	}
	path, _ := link["path"].(string)
	token := strings.TrimPrefix(path, "/pay/")
	if !strings.HasPrefix(token, "m") || len(token) != 44 || link["url"] != "https://app.maple.test"+path {
		t.Fatalf("link %v", link)
	}
	public := "/api/v1/maple-pay/" + token + "/"

	code, view := w.Call(0, http.MethodGet, public, nil)
	if code != http.StatusOK || view["invoice"] != number || view["balance_minor"] != float64(2_006_000) || view["currency"] != "UGX" {
		t.Fatalf("open: %d %v", code, view)
	}
	if methods := view["methods"].([]any); len(methods) != 3 {
		t.Errorf("methods %v", methods)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/maple-pay/m"+strings.Repeat("A", 43)+"/", nil); code != http.StatusNotFound {
		t.Errorf("a token Maple didn't issue: %d", code)
	}

	pay := map[string]any{"amount_minor": 1_006_000, "method": "mtn_momo", "phone": "+256772000111"}
	if code, _ := w.Call(0, http.MethodPost, public+"checkout/", pay); code != http.StatusBadRequest {
		t.Errorf("paying without an idempotency key: %d", code)
	}
	key := map[string]string{"Idempotency-Key": "test-link-pay-1"}
	code, started := w.CallWithHeaders(0, http.MethodPost, public+"checkout/", pay, key)
	if code != http.StatusAccepted || started["status"] != "pending" {
		t.Fatalf("checkout: %d %v", code, started)
	}
	if code, again := w.CallWithHeaders(0, http.MethodPost, public+"checkout/", pay, key); code != http.StatusAccepted || again["id"] != started["id"] {
		t.Errorf("the same key twice: %d %v", code, again)
	}
	if got := listed(t, w, admin, number); totals(got)["paid_minor"] != float64(0) {
		t.Fatalf("paid before the provider confirms: %v", totals(got))
	}

	id := int64(started["id"].(float64))
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_reference FROM maple_link_payments WHERE id = $1`, id).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	if err := h.Confirm(t.Context(), "sandbox", "sbx_not_ours", true, 1, "UGX", ""); err != finance.ErrNotFound {
		t.Errorf("a reference that isn't a link payment: %v", err)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 5, "UGX", ""); err != finance.ErrMismatch {
		t.Errorf("the wrong amount: %v", err)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 1_006_000, "UGX", ""); err != nil {
		t.Fatalf("confirm: %v", err)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 1_006_000, "UGX", ""); err != nil {
		t.Errorf("the same confirmation twice: %v", err)
	}
	got := listed(t, w, admin, number)
	if got["status"] != "Partially Paid" || totals(got)["paid_minor"] != float64(1_006_000) || len(got["payments"].([]any)) != 1 {
		t.Fatalf("after the provider confirms: %v %v", got["status"], totals(got))
	}
	if method := got["payments"].([]any)[0].(map[string]any)["method"]; method != "Mobile Money (MoMo)" {
		t.Errorf("recorded as %v", method)
	}
	code, done := w.Call(0, http.MethodGet, public+"payments/"+strconv.FormatInt(id, 10)+"/", nil)
	if code != http.StatusOK || done["status"] != "successful" || done["receipt_number"] == nil {
		t.Errorf("the payer's receipt: %d %v", code, done)
	}
}

func TestTheInvoiceDownloadsAsAPDF(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	number := raise(t, w, admin, tuition(false))["number"].(string)

	code, body := w.Raw(admin, httptest.NewRequest(http.MethodGet, invoicesPath+number+"/pdf/", nil))
	if code != http.StatusOK || !strings.HasPrefix(body, "%PDF-1.4") || !strings.Contains(body, number) || !strings.Contains(body, "UGX 2,006,000") || !strings.HasSuffix(strings.TrimSpace(body), "%%EOF") {
		t.Fatalf("pdf: %d %.200q", code, body)
	}
	student := w.Person("student", "", 0)
	if code, _ := w.Raw(student, httptest.NewRequest(http.MethodGet, invoicesPath+number+"/pdf/", nil)); code != http.StatusForbidden {
		t.Errorf("a student downloads it: %d", code)
	}
}

func TestThePageAddsWhatItBroughtForward(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	code, before := w.Call(admin, http.MethodGet, invoicesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d", code)
	}
	month := before["months"].([]any)[0].(map[string]any)["month"].(string)
	sample(t, w, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES
		('invoices', 'tab:all', 'all', 400), ('invoices', 'invoiced_ugx', $1, 2000000000), ('invoices', 'institutions', $1, 150)`,
		`DELETE FROM maple_brought_forward WHERE page = 'invoices' AND (period = 'all' OR period = $1)`, month)

	_, after := w.Call(admin, http.MethodGet, invoicesPath, nil)
	tabs := func(p map[string]any) float64 { return p["tabs"].(map[string]any)["all"].(float64) }
	first := func(p map[string]any, k string) float64 { return p["months"].([]any)[0].(map[string]any)[k].(float64) }
	if tabs(after)-tabs(before) != 400 || first(after, "invoiced_ugx")-first(before, "invoiced_ugx") != 2_000_000_000 || first(after, "institutions")-first(before, "institutions") != 150 {
		t.Errorf("brought forward: tabs %v → %v, month %v → %v", before["tabs"], after["tabs"], before["months"].([]any)[0], after["months"].([]any)[0])
	}
}

func TestTheProvidersWebhookPaysAMapleLinkThroughFinance(t *testing.T) {
	w, h, _ := payWorld(t)
	secret := []byte("test-webhook-secret")
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	finance.NewHandler(finance.NewPostgresStore(w.Pool), w.Auth.RequireUser, finance.Payments{WebhookSecret: secret, Others: []finance.Confirmer{h}}).Mount(r)
	w.Router = r
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	number := raise(t, w, admin, tuition(false))["number"].(string)
	_, link := onInvoice(t, w, admin, number, "link", nil)
	token := strings.TrimPrefix(link["path"].(string), "/pay/")
	_, started := w.CallWithHeaders(0, http.MethodPost, "/api/v1/maple-pay/"+token+"/checkout/",
		map[string]any{"amount_minor": 2_006_000, "method": "card"}, map[string]string{"Idempotency-Key": "test-webhook-1"})
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_reference FROM maple_link_payments WHERE id = $1`, int64(started["id"].(float64))).Scan(&ref); err != nil {
		t.Fatal(err)
	}

	body := []byte(`{"reference":"` + ref + `","status":"successful","amount_minor":2006000,"currency":"UGX"}`)
	mac := hmac.New(sha256.New, secret)
	mac.Write(body)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhooks/sandbox/", bytes.NewReader(body))
	req.Header.Set("X-Maple-Signature", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	if code, got := w.Raw(0, req); code != http.StatusOK {
		t.Fatalf("webhook: %d %s", code, got)
	}
	if got := listed(t, w, admin, number); got["status"] != "Paid" {
		t.Errorf("after the webhook the invoice is %v", got["status"])
	}
}
