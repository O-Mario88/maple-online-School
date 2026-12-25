package finance

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const secret = "test-webhook-secret-of-enough-length"

type school struct {
	w                                         *testkit.World
	id, head, bursar, teacher, student, other int64
	parent, outsiderParent, class, term       int64
	router                                    http.Handler
	store                                     *PostgresStore
}

func newSchool(t *testing.T) school {
	w := testkit.New(t)
	s := school{w: w, id: w.School("Fees School")}
	s.head = w.Person("teacher", "headteacher", s.id)
	// The school's Bursar/Accountant, the only operating finance position under Maple's finance policy.
	s.bursar = w.Person("teacher", "class_teacher", s.id)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar')`, s.id, s.bursar); err != nil {
		t.Fatal(err)
	}
	s.teacher = w.Person("teacher", "subject_teacher", s.id)
	s.student = w.Person("student", "student", s.id)
	s.other = w.Person("student", "student", s.id)
	s.parent = w.Person("parent", "", 0)
	s.outsiderParent = w.Person("parent", "", 0)
	s.class = w.Class(s.id, s.teacher)
	s.term = w.Term(s.id)
	w.Enrol(s.class, s.student)
	w.Enrol(s.class, s.other)
	w.LinkParent(s.parent, s.student, "approved")

	r := chi.NewRouter()
	s.store = NewPostgresStore(w.Pool)
	NewHandler(s.store, w.Auth.RequireUser, Payments{
		WebhookSecret: []byte(secret),
		Providers:     map[string]Provider{"mtn_momo": Sandbox{}, "airtel_money": Sandbox{}, "card": Sandbox{}},
	}).Mount(r)
	w.Router = r
	s.router = r

	// Ledger rows are immutable; tests purge them explicitly before the
	// testkit removes the school and people.
	t.Cleanup(func() {
		ctx := context.Background()
		school := strconv.FormatInt(s.id, 10)
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SET LOCAL maple.ledger_purge = 'on'`,
				`DELETE FROM fin_authorization_uses WHERE authorization_id IN (SELECT id FROM fin_authorizations WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_authorizations WHERE school_id = ` + school,
				`DELETE FROM fin_staff WHERE school_id = ` + school,
				`DELETE FROM fin_bursary_awards WHERE bursary_id IN (SELECT id FROM fin_bursaries WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_bursaries WHERE school_id = ` + school,
				`DELETE FROM fin_installments WHERE school_id = ` + school,
				`DELETE FROM fin_fee_adjustments WHERE school_id = ` + school,
				`DELETE FROM fin_payments WHERE school_id = ` + school,
				`DELETE FROM fin_invoice_lines WHERE invoice_id IN (SELECT id FROM fin_invoices WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_invoices WHERE school_id = ` + school,
				`DELETE FROM fin_fee_items WHERE school_id = ` + school,
				`DELETE FROM fin_entries WHERE journal_id IN (SELECT id FROM fin_journals WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_journals WHERE school_id = ` + school,
				`DELETE FROM fin_accounts WHERE school_id = ` + school,
			} {
				if _, err := tx.Exec(ctx, q); err != nil {
					return err
				}
			}
			return nil
		})
	})
	return s
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

// billed sets up two fee items and invoices the class for the term.
func (s school) billed(t *testing.T) (invoice int64) {
	t.Helper()
	var items []int64
	for _, f := range []map[string]any{
		{"name": "Tuition", "amount_minor": 500000, "currency": "UGX", "term": s.term},
		{"name": "Lunch", "amount_minor": 150000, "currency": "UGX", "term": s.term},
	} {
		f["school"] = s.id
		code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/fee-items/", f)
		if code != http.StatusCreated {
			t.Fatalf("fee item: %d %v", code, res)
		}
		items = append(items, testkit.ID(res))
	}
	code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/generate/", map[string]any{
		"class": s.class, "term": s.term, "fee_items": items, "due_date": "2026-12-01",
	})
	if code != http.StatusCreated || res["created"] != float64(2) {
		t.Fatalf("generate: %d %v", code, res)
	}
	_, page := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/invoices/", nil)
	ids := testkit.IDs(page)
	if len(ids) != 1 {
		t.Fatalf("the parent sees their child's one invoice: %v", page)
	}
	return ids[0]
}

func (s school) balance(t *testing.T, user, student int64) float64 {
	t.Helper()
	code, st := s.w.Call(user, http.MethodGet, "/api/v1/finance/students/"+itoa(student)+"/statement/?school="+itoa(s.id), nil)
	if code != http.StatusOK {
		t.Fatalf("statement: %d %v", code, st)
	}
	return st["balance_minor"].(float64)
}

func (s school) webhook(body map[string]any, sign bool) int {
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhooks/sandbox/", bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	if sign {
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write(raw)
		req.Header.Set("X-Maple-Signature", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	} else {
		req.Header.Set("X-Maple-Signature", "sha256=00")
	}
	rec := httptest.NewRecorder()
	s.router.ServeHTTP(rec, req)
	return rec.Code
}

func TestFeesInvoicesAndWhoSeesThem(t *testing.T) {
	s := newSchool(t)
	refused := []struct {
		name string
		user int64
		body map[string]any
		want int
	}{
		{"a teacher", s.teacher, map[string]any{"school": s.id, "name": "Tuition", "amount_minor": 1000, "currency": "UGX"}, http.StatusForbidden},
		{"a parent", s.parent, map[string]any{"school": s.id, "name": "Tuition", "amount_minor": 1000, "currency": "UGX"}, http.StatusForbidden},
		{"no amount", s.bursar, map[string]any{"school": s.id, "name": "Tuition", "amount_minor": 0, "currency": "UGX"}, http.StatusBadRequest},
		{"bad currency", s.bursar, map[string]any{"school": s.id, "name": "Tuition", "amount_minor": 1000, "currency": "shillings"}, http.StatusBadRequest},
	}
	for _, r := range refused {
		if code, res := s.w.Call(r.user, http.MethodPost, "/api/v1/finance/fee-items/", r.body); code != r.want {
			t.Errorf("%s: want %d, got %d %v", r.name, r.want, code, res)
		}
	}

	invoice := s.billed(t)
	for user, want := range map[int64]int{s.student: 1, s.parent: 1, s.outsiderParent: 0} {
		if n := s.w.Notes(user, "invoice"); n != want {
			t.Errorf("invoice note for %d: want %d, got %d", user, want, n)
		}
	}
	_, inv := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["total_minor"] != float64(650000) || inv["status"] != "issued" || len(inv["lines"].([]any)) != 2 {
		t.Errorf("invoice detail: %v", inv)
	}
	if code, _ := s.w.Call(s.outsiderParent, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil); code != http.StatusNotFound {
		t.Errorf("another family can't see the invoice: %d", code)
	}
	if code, _ := s.w.Call(s.outsiderParent, http.MethodGet, "/api/v1/finance/students/"+itoa(s.student)+"/statement/?school="+itoa(s.id), nil); code != http.StatusNotFound {
		t.Errorf("or the statement: %d", code)
	}
	if got := s.balance(t, s.student, s.student); got != 650000 {
		t.Errorf("the student owes 650000, statement says %v", got)
	}

	code, again := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/generate/", map[string]any{"class": s.class, "term": s.term, "fee_items": []int64{}})
	if code != http.StatusBadRequest {
		t.Errorf("generating needs fee items: %d %v", code, again)
	}
	_, items := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/fee-items/?school="+itoa(s.id), nil)
	code, again = s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/generate/", map[string]any{"class": s.class, "term": s.term, "fee_items": testkit.IDs(items)})
	if code != http.StatusCreated || again["created"] != float64(0) || again["skipped"] != float64(2) {
		t.Errorf("generating twice for a term doesn't bill twice: %d %v", code, again)
	}
}

func TestCashPaymentsAreIdempotent(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	pay := func(key string) (int, map[string]any) {
		return s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": 200000, "method": "cash",
		}, map[string]string{"Idempotency-Key": key})
	}
	code, first := pay("cash-001")
	if code != http.StatusCreated || first["status"] != "successful" || !strings.HasPrefix(first["receipt_number"].(string), "RCT-") {
		t.Fatalf("cash payment: %d %v", code, first)
	}
	code, again := pay("cash-001")
	if code != http.StatusOK || testkit.ID(again) != testkit.ID(first) {
		t.Errorf("the same key returns the same payment: %d %v", code, again)
	}
	if n := s.w.Notes(s.parent, "payment"); n != 1 {
		t.Errorf("the family hears about a payment once, got %d", n)
	}
	if got := s.balance(t, s.bursar, s.student); got != 450000 {
		t.Errorf("one payment posted, balance should be 450000: %v", got)
	}
	_, inv := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["status"] != "partially_paid" || inv["paid_minor"] != float64(200000) {
		t.Errorf("invoice after part payment: %v", inv)
	}
	if code, _ := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 1, "method": "cash"}, map[string]string{"Idempotency-Key": "x"}); code != http.StatusForbidden {
		t.Errorf("parents can't record cash: %d", code)
	}
	if code, _ := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 1, "method": "cash"}); code != http.StatusBadRequest {
		t.Errorf("recording money needs an Idempotency-Key: %d", code)
	}
}

func TestMobileMoneyCheckoutAndWebhook(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	code, pending := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{
		"invoice": invoice, "amount_minor": 650000, "method": "mtn_momo", "phone": "+256772000111",
	}, map[string]string{"Idempotency-Key": "momo-1"})
	if code != http.StatusAccepted || pending["status"] != "pending" || pending["provider_reference"] == "" {
		t.Fatalf("checkout: %d %v", code, pending)
	}
	ref := pending["provider_reference"].(string)
	if code, _ := s.w.CallWithHeaders(s.outsiderParent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "mtn_momo", "phone": "+256772000999"}, map[string]string{"Idempotency-Key": "momo-x"}); code != http.StatusNotFound {
		t.Errorf("another family can't pay this invoice: %d", code)
	}

	if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 650000, "currency": "UGX"}, false); code != http.StatusUnauthorized {
		t.Errorf("a forged webhook is refused: %d", code)
	}
	if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 1, "currency": "UGX"}, true); code != http.StatusConflict {
		t.Errorf("a confirmation for the wrong amount is refused: %d", code)
	}
	if got := s.balance(t, s.parent, s.student); got != 650000 {
		t.Errorf("nothing posted yet: %v", got)
	}
	for range 2 { // providers retry; the second delivery changes nothing
		if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 650000, "currency": "UGX"}, true); code != http.StatusOK {
			t.Fatalf("confirm: %d", code)
		}
	}
	if got := s.balance(t, s.parent, s.student); got != 0 {
		t.Errorf("paid in full exactly once: balance %v", got)
	}
	_, done := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/payments/"+itoa(testkit.ID(pending))+"/", nil)
	if done["status"] != "successful" || done["receipt_number"] == nil {
		t.Errorf("the parent gets a receipt: %v", done)
	}
	_, inv := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["status"] != "paid" {
		t.Errorf("invoice is paid: %v", inv)
	}
}

func TestLedgerGuarantees(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	ctx := context.Background()
	if _, err := s.w.Pool.Exec(ctx, `UPDATE fin_entries SET debit_minor = 1 WHERE journal_id IN (SELECT id FROM fin_journals WHERE school_id = $1)`, s.id); err == nil {
		t.Errorf("posted entries can't be edited")
	}
	err := pgx.BeginFunc(ctx, s.w.Pool, func(tx pgx.Tx) error {
		var journal, account int64
		if err := tx.QueryRow(ctx, `INSERT INTO fin_journals (school_id, kind) VALUES ($1, 'adjustment') RETURNING id`, s.id).Scan(&journal); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT id FROM fin_accounts WHERE school_id = $1 AND code = '1000'`, s.id).Scan(&account); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO fin_entries (journal_id, account_id, currency, debit_minor) VALUES ($1, $2, 'UGX', 100)`, journal, account)
		return err
	})
	if err == nil || !strings.Contains(err.Error(), "does not balance") {
		t.Errorf("an unbalanced journal fails at commit: %v", err)
	}

	if code, _ := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "bank"}, map[string]string{"Idempotency-Key": "bank-1"}); code != http.StatusCreated {
		t.Fatalf("bank payment: %d", code)
	}
	if code, _ := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/void/", nil); code != http.StatusConflict {
		t.Errorf("an invoice with payments can't be voided: %d", code)
	}
	_, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/?student="+itoa(s.other), nil)
	otherInvoice := testkit.IDs(page)[0]
	if code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/"+itoa(otherInvoice)+"/void/", nil); code != http.StatusOK || res["status"] != "void" {
		t.Errorf("void: %d %v", code, res)
	}
	if got := s.balance(t, s.bursar, s.other); got != 0 {
		t.Errorf("voiding posts a reversal, so the balance returns to 0: %v", got)
	}

	_, sum := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id), nil)
	if sum["billed_minor"] != float64(650000) || sum["collected_minor"] != float64(1000) || sum["outstanding_minor"] != float64(649000) {
		t.Errorf("summary: %v", sum)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/v1/finance/export.csv?school="+itoa(s.id), nil)
	code, body := s.w.Raw(s.bursar, req)
	if code != http.StatusOK || !strings.HasPrefix(body, "journal,date,kind,reference,memo,account_code,account_name,student,currency,debit,credit") || strings.Count(body, "\n") < 6 {
		t.Errorf("export: %d %q", code, body)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id), nil); code != http.StatusForbidden {
		t.Errorf("teachers don't see school finances: %d", code)
	}
}

func TestFinanceStaffListTheSchoolsPayments(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	for i, amount := range []int64{100000, 50000} {
		code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": amount, "method": "cash",
		}, map[string]string{"Idempotency-Key": "list-" + itoa(int64(i))})
		if code != http.StatusCreated {
			t.Fatalf("cash payment: %d %v", code, res)
		}
	}
	code, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/payments/?school="+itoa(s.id), nil)
	if code != http.StatusOK || page["count"] != float64(2) {
		t.Fatalf("the headteacher lists the school's payments: %d %v", code, page)
	}
	results := page["results"].([]any)
	newest := results[0].(map[string]any)
	if newest["amount_minor"] != float64(50000) || newest["status"] != "successful" || newest["student_name"] == "" {
		t.Errorf("newest payment first, with the learner's name: %v", newest)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, "/api/v1/finance/payments/?school="+itoa(s.id), nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher can't see the school's payments: %d", code)
	}
	if code, _ := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/payments/?school="+itoa(s.id), nil); code != http.StatusForbidden {
		t.Errorf("a parent can't see the school's payments: %d", code)
	}
	if code, _ := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/payments/", nil); code != http.StatusBadRequest {
		t.Errorf("listing payments needs a school: %d", code)
	}
}

func TestArrearsRemindersReachFamiliesOnceADay(t *testing.T) {
	s := newSchool(t)
	code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/fee-items/", map[string]any{"school": s.id, "name": "Tuition", "amount_minor": 500000, "currency": "UGX"})
	if code != http.StatusCreated {
		t.Fatalf("fee item: %d %v", code, res)
	}
	code, res = s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/generate/", map[string]any{
		"class": s.class, "fee_items": []int64{testkit.ID(res)}, "due_date": "2020-01-15",
	})
	if code != http.StatusCreated {
		t.Fatalf("generate: %d %v", code, res)
	}
	// One learner pays in full, so only the other is in arrears.
	_, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/?student="+itoa(s.other), nil)
	paid := testkit.IDs(page)[0]
	if code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": paid, "amount_minor": 500000, "method": "cash"}, map[string]string{"Idempotency-Key": "full"}); code != http.StatusCreated {
		t.Fatalf("pay in full: %d %v", code, res)
	}

	before := s.w.Notes(s.parent, "fee_reminder")
	code, res = s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/reminders/", map[string]any{"school": s.id})
	if code != http.StatusOK || res["reminded"] != float64(1) || res["skipped"] != float64(0) {
		t.Fatalf("one family in arrears is reminded: %d %v", code, res)
	}
	if got := s.w.Notes(s.parent, "fee_reminder") - before; got != 1 {
		t.Errorf("the parent of the learner in arrears gets one reminder, got %d", got)
	}
	code, res = s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/reminders/", map[string]any{"school": s.id})
	if code != http.StatusOK || res["reminded"] != float64(0) || res["skipped"] != float64(1) {
		t.Errorf("a second press the same day reminds nobody again: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodPost, "/api/v1/finance/reminders/", map[string]any{"school": s.id}); code != http.StatusForbidden {
		t.Errorf("a subject teacher can't send fee reminders: %d", code)
	}
}

func TestCashIsRecordedOnTheDayItWasReceived(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	kampala, _ := time.LoadLocation("Africa/Kampala")
	today := time.Now().In(kampala)
	pay := func(key, day string) (int, map[string]any) {
		return s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": 10000, "method": "cash", "received_on": day,
		}, map[string]string{"Idempotency-Key": key})
	}
	if code, res := pay("tomorrow", today.AddDate(0, 0, 1).Format(time.DateOnly)); code != http.StatusBadRequest {
		t.Errorf("money can't be received tomorrow: %d %v", code, res)
	}
	if code, res := pay("before-invoice", today.AddDate(0, 0, -1).Format(time.DateOnly)); code != http.StatusBadRequest {
		t.Errorf("money can't be received before the invoice was issued: %d %v", code, res)
	}
	if code, res := pay("garbled", "7 Nov"); code != http.StatusBadRequest {
		t.Errorf("received_on must look like 2026-11-07: %d %v", code, res)
	}
	code, res := pay("today", today.Format(time.DateOnly))
	at, err := time.Parse(time.RFC3339, fmt.Sprint(res["created_at"]))
	if code != http.StatusCreated || err != nil || at.In(kampala).Format(time.DateOnly) != today.Format(time.DateOnly) {
		t.Errorf("cash received today is recorded today: %d %v", code, res)
	}
}

// Fees follow Maple's finance policy: the Bursar records money; the head teacher sees the fees but records none;
// the registrar and deputy have no part in them.
func TestFeesFollowFinanceProfiles(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	ctx := context.Background()
	pay := func(user int64, key string) (int, map[string]any) {
		return s.w.CallWithHeaders(user, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": 10000, "method": "cash",
		}, map[string]string{"Idempotency-Key": key})
	}
	registrar := s.w.Person("teacher", "registrar", s.id)
	deputy := s.w.Person("teacher", "deputy", s.id)
	for name, who := range map[string]int64{"the head teacher": s.head, "the registrar": registrar, "the deputy": deputy} {
		if code, res := pay(who, name); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s doesn't record money: %d %v", name, code, res)
		}
	}
	code, p := pay(s.bursar, "bursar")
	if code != http.StatusCreated {
		t.Fatalf("the bursar records cash: %d %v", code, p)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, "/api/v1/finance/payments/"+itoa(testkit.ID(p))+"/reverse/", map[string]any{"reason": "Duplicate entry"}); code != http.StatusForbidden {
		t.Errorf("the head teacher doesn't refund: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodGet, "/api/v1/finance/payments/?school="+itoa(s.id), nil); code != http.StatusOK {
		t.Errorf("the head teacher sees the fees: %d", code)
	}
	if code, _ := s.w.Call(registrar, http.MethodGet, "/api/v1/finance/payments/?school="+itoa(s.id), nil); code == http.StatusOK {
		t.Errorf("the registrar doesn't: %d", code)
	}
	if code, _ := s.w.Call(registrar, http.MethodGet, "/api/v1/finance/export.csv?school="+itoa(s.id), nil); code == http.StatusOK {
		t.Errorf("nor exports them: %d", code)
	}
	var by int64
	if err := s.w.Pool.QueryRow(ctx, `SELECT actor FROM fin_audit WHERE school_id = $1 AND action = 'payment_recorded'`, s.id).Scan(&by); err != nil || by != s.bursar {
		t.Errorf("the payment is on the audit trail with the bursar's name: %v %d", err, by)
	}
}

func TestMoneyIsNotRecordedInAClosedFinancialPeriod(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	ctx := context.Background()
	t.Cleanup(func() { _, _ = s.w.Pool.Exec(ctx, `DELETE FROM fin_periods WHERE school_id = $1`, s.id) })
	// The invoice was issued in October, and October's books have since been closed.
	if _, err := s.w.Pool.Exec(ctx, `UPDATE fin_invoices SET created_at = '2026-10-01 08:00+03' WHERE id = $1`, invoice); err != nil {
		t.Fatal(err)
	}
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO fin_periods (school_id, name, starts_on, ends_on, closed_at) VALUES ($1, 'October 2026', '2026-10-01', '2026-10-31', now())`, s.id); err != nil {
		t.Fatal(err)
	}
	pay := func(key, day string) (int, map[string]any) {
		return s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": 10000, "method": "cash", "received_on": day,
		}, map[string]string{"Idempotency-Key": key})
	}
	if code, res := pay("in-october", "2026-10-15"); code != http.StatusConflict || res["code"] != "period_closed" {
		t.Errorf("cash dated inside a closed period is refused: %d %v", code, res)
	}
	if code, res := pay("in-november", "2026-11-02"); code != http.StatusCreated {
		t.Errorf("cash dated after the period is recorded: %d %v", code, res)
	}
}

func TestImportedHistoryKeepsItsDates(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	store := NewPostgresStore(s.w.Pool)
	kampala, _ := time.LoadLocation("Africa/Kampala")
	issued := time.Date(2026, 9, 1, 8, 0, 0, 0, kampala)
	received := time.Date(2026, 10, 10, 12, 0, 0, 0, kampala)
	item, err := store.CreateFeeItem(ctx, FeeItem{School: s.id, Name: "Tuition", AmountMinor: 500000, Currency: "UGX"})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.GenerateInvoices(ctx, Generate{School: s.id, Class: s.class, Items: []FeeItem{item}, By: s.bursar, IssuedAt: &issued}); err != nil {
		t.Fatal(err)
	}
	_, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/?student="+itoa(s.student), nil)
	inv, err := store.Invoice(ctx, testkit.IDs(page)[0])
	if err != nil {
		t.Fatal(err)
	}
	if !inv.CreatedAt.Equal(issued) {
		t.Errorf("the invoice keeps the day it was issued: %v", inv.CreatedAt)
	}
	id, _, err := store.RecordPayment(ctx, NewPayment{Invoice: inv, AmountMinor: 200000, Method: "cash", Status: statusSucceeded, IdempotencyKey: "import-1", By: s.bursar, ReceivedAt: &received})
	if err != nil {
		t.Fatal(err)
	}
	p, _ := store.Payment(ctx, id)
	if !p.CreatedAt.Equal(received) || p.CompletedAt == nil || !p.CompletedAt.Equal(received) {
		t.Errorf("the payment keeps the day it was received: %v %v", p.CreatedAt, p.CompletedAt)
	}
	st, err := store.Statement(ctx, s.id, s.student)
	if err != nil || len(st.Lines) != 2 || !st.Lines[0].Date.Equal(issued) || !st.Lines[1].Date.Equal(received) {
		t.Errorf("the statement shows the invoice and payment on their own days: %v %+v", err, st.Lines)
	}
}

func TestAnImportedInvoiceKeepsItsOwnNumber(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	store := NewPostgresStore(s.w.Pool)
	item, err := store.CreateFeeItem(ctx, FeeItem{School: s.id, Name: "Tuition", AmountMinor: 500000, Currency: "UGX"})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.GenerateInvoices(ctx, Generate{School: s.id, Class: s.class, Items: []FeeItem{item}, By: s.bursar, Number: "INV-2026-00492"}); err == nil {
		t.Error("a number for a whole class is refused: each invoice needs its own")
	}
	if _, _, err := store.GenerateInvoices(ctx, Generate{School: s.id, Class: s.class, Items: []FeeItem{item}, By: s.bursar, Student: &s.student, Number: "INV-2026-00492"}); err != nil {
		t.Fatal(err)
	}
	_, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/?student="+itoa(s.student), nil)
	inv, err := store.Invoice(ctx, testkit.IDs(page)[0])
	if err != nil {
		t.Fatal(err)
	}
	if inv.Number != "INV-2026-00492" {
		t.Errorf("number = %q", inv.Number)
	}
	var ref string
	if err := s.w.Pool.QueryRow(ctx, `SELECT j.reference FROM fin_journals j JOIN fin_invoices i ON i.journal_id = j.id WHERE i.id = $1`, inv.ID).Scan(&ref); err != nil || ref != inv.Number {
		t.Errorf("the journal names the same invoice: %q %v", ref, err)
	}
}

func TestAnInstallmentPlanSetsWhenFeesFallDue(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // 650,000 each, due 2026-12-01
	kampala := time.FixedZone("EAT", 3*60*60)
	past := time.Now().In(kampala).AddDate(0, 0, -10).Format(time.DateOnly)
	future := time.Now().In(kampala).AddDate(0, 0, 20).Format(time.DateOnly)
	plan := func(who int64, items []map[string]any) (int, map[string]any) {
		return s.w.Call(who, http.MethodPut, "/api/v1/finance/installments/", map[string]any{"school": s.id, "term": s.term, "items": items})
	}

	if code, _ := plan(s.bursar, []map[string]any{{"title": "First", "due_date": past, "percent": 40}, {"title": "Second", "due_date": future, "percent": 50}}); code != http.StatusBadRequest {
		t.Errorf("a plan's shares must add up to 100%%: %d", code)
	}
	if code, _ := plan(s.bursar, []map[string]any{{"title": "First", "due_date": future, "percent": 40}, {"title": "Second", "due_date": past, "percent": 60}}); code != http.StatusBadRequest {
		t.Errorf("installments fall due in order: %d", code)
	}
	if code, _ := plan(s.teacher, []map[string]any{{"title": "All", "due_date": past, "percent": 100}}); code != http.StatusForbidden {
		t.Errorf("only finance staff set a plan: %d", code)
	}
	code, res := plan(s.bursar, []map[string]any{{"title": "First Installment", "due_date": past, "percent": 40}, {"title": "Final Installment", "due_date": future, "percent": 60}})
	if code != http.StatusOK || len(res["results"].([]any)) != 2 {
		t.Fatalf("set the plan: %d %v", code, res)
	}
	_, list := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/installments/?school="+itoa(s.id), nil)
	first := list["results"].([]any)[0].(map[string]any)
	if first["title"] != "First Installment" || first["percent"] != float64(40) || first["due_date"] != past || first["term"] != float64(s.term) {
		t.Errorf("the plan lists in order: %v", list)
	}

	// 40% of 650,000 (260,000) has fallen due. One learner has paid 300,000; the other nothing.
	if code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 300000, "method": "cash"}, map[string]string{"Idempotency-Key": "plan-1"}); code != http.StatusCreated {
		t.Fatalf("pay: %d %v", code, res)
	}
	code, res = s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/reminders/", map[string]any{"school": s.id})
	if code != http.StatusOK || res["reminded"] != float64(1) {
		t.Errorf("only the learner behind the plan is in arrears: %d %v", code, res)
	}
	if code, _ := plan(s.bursar, []map[string]any{}); code != http.StatusOK {
		t.Errorf("an empty plan clears it, and the invoice's own due date applies again: %d", code)
	}
}

func TestBursariesWaiveFeesThroughTheLedger(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // Tuition 500,000 + Lunch 150,000
	create := func(who int64, body map[string]any) (int, map[string]any) {
		body["school"] = s.id
		return s.w.Call(who, http.MethodPost, "/api/v1/finance/bursaries/", body)
	}
	if code, _ := create(s.teacher, map[string]any{"name": "Nope", "percent": 50, "applies_to": "tuition", "budget_minor": 1000000}); code != http.StatusForbidden {
		t.Errorf("only finance staff create bursaries: %d", code)
	}
	code, b := create(s.bursar, map[string]any{"name": "Bright Futures Bursary", "percent": 50, "applies_to": "tuition", "budget_minor": 5400000})
	if code != http.StatusCreated {
		t.Fatalf("create bursary: %d %v", code, b)
	}
	award := func(bursary int64) (int, map[string]any) {
		return s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/"+itoa(bursary)+"/awards/", map[string]any{"invoice": invoice})
	}
	code, res := award(testkit.ID(b))
	if code != http.StatusCreated || res["amount_minor"] != float64(250000) {
		t.Fatalf("half the tuition is waived: %d %v", code, res)
	}
	_, inv := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["credited_minor"] != float64(250000) || inv["balance_minor"] != float64(400000) {
		t.Errorf("the invoice owes 400,000 after the bursary: %v", inv)
	}
	if got := s.balance(t, s.bursar, s.student); got != 400000 {
		t.Errorf("the ledger agrees: %v", got)
	}
	if n := s.w.Notes(s.parent, "bursary"); n != 1 {
		t.Errorf("the family hears about the bursary once, got %d", n)
	}
	if code, _ := award(testkit.ID(b)); code != http.StatusConflict {
		t.Errorf("a bursary is awarded once per invoice: %d", code)
	}
	_, small := create(s.bursar, map[string]any{"name": "Small Fund", "percent": 100, "applies_to": "tuition", "budget_minor": 100000})
	if code, res := award(testkit.ID(small)); code != http.StatusBadRequest {
		t.Errorf("an award can't exceed what the bursary has left: %d %v", code, res)
	}
	_, list := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/bursaries/?school="+itoa(s.id), nil)
	first := list["results"].([]any)[0].(map[string]any)
	if first["name"] != "Bright Futures Bursary" || first["learners"] != float64(1) || first["awarded_minor"] != float64(250000) {
		t.Errorf("each bursary lists its learners and what it has awarded: %v", list)
	}
}

func TestOverpaymentAndDoubleSettlementAreRefused(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // 650,000 UGX

	// LP-001: Cash payment above the invoice balance is refused with 400.
	code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 650001, "method": "cash",
	}, map[string]string{"Idempotency-Key": "overpay-1"})
	if code != http.StatusBadRequest {
		t.Fatalf("cash above balance must be 400, got %d %v", code, res)
	}
	if got := s.balance(t, s.bursar, s.student); got != 650000 {
		t.Fatalf("balance unchanged after refused overpayment: %v", got)
	}

	// Partial cash payment of 250,000 leaves 400,000 remaining.
	code, res = s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 250000, "method": "cash",
	}, map[string]string{"Idempotency-Key": "part-1"})
	if code != http.StatusCreated {
		t.Fatalf("partial cash payment: %d %v", code, res)
	}
	// Paying 400,001 when 400,000 is left is refused.
	code, res = s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 400001, "method": "bank",
	}, map[string]string{"Idempotency-Key": "overpay-2"})
	if code != http.StatusBadRequest {
		t.Fatalf("bank payment above remaining balance must be 400, got %d %v", code, res)
	}

	// LP-002: Starting a checkout for the full 400,000 remaining reserves that balance;
	// a second checkout (or cash payment) that would exceed the uncommitted balance is refused.
	code, first := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{
		"invoice": invoice, "amount_minor": 400000, "method": "mtn_momo", "phone": "+256772000111",
	}, map[string]string{"Idempotency-Key": "chk-full-1"})
	if code != http.StatusAccepted {
		t.Fatalf("first checkout: %d %v", code, first)
	}
	code, second := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{
		"invoice": invoice, "amount_minor": 400000, "method": "mtn_momo", "phone": "+256772000111",
	}, map[string]string{"Idempotency-Key": "chk-full-2"})
	if code != http.StatusBadRequest {
		t.Fatalf("second checkout exceeding uncommitted balance must be 400, got %d %v", code, second)
	}
	code, cashWhilePending := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 1000, "method": "cash",
	}, map[string]string{"Idempotency-Key": "cash-while-pending"})
	if code != http.StatusBadRequest {
		t.Fatalf("cash exceeding uncommitted balance while checkout pending must be 400, got %d %v", code, cashWhilePending)
	}

	// Settle re-check defense-in-depth: if an award reduces the remaining balance before the
	// pending checkout webhook arrives, webhook settlement refuses to over-settle and fails the payment.
	code, b := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/", map[string]any{
		"school": s.id, "name": "Emergency Relief", "percent": 50, "applies_to": "tuition", "budget_minor": 1000000,
	})
	if code != http.StatusCreated {
		t.Fatalf("create bursary: %d %v", code, b)
	}
	code, aw := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/"+itoa(testkit.ID(b))+"/awards/", map[string]any{"invoice": invoice})
	if code != http.StatusCreated {
		t.Fatalf("award bursary: %d %v", code, aw)
	}
	ref := first["provider_reference"].(string)
	if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 400000, "currency": "UGX"}, true); code != http.StatusConflict {
		t.Fatalf("webhook that would over-settle must be refused with 409, got %d", code)
	}
	_, failedPay := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/payments/"+itoa(testkit.ID(first))+"/", nil)
	if failedPay["status"] != "failed" {
		t.Errorf("over-settling payment must be marked failed, got %v", failedPay)
	}
	// The money was taken, so the school must refund it: its finance staff and the family are told.
	if n := s.w.Notes(s.bursar, "payment_refund_due"); n != 1 {
		t.Errorf("the school's finance staff get one refund-due notice, got %d", n)
	}
	if n := s.w.Notes(s.parent, "payment_refund_due"); n != 1 {
		t.Errorf("the family gets one refund-due notice, got %d", n)
	}
	if code := s.webhook(map[string]any{"reference": ref, "status": "successful", "amount_minor": 400000, "currency": "UGX"}, true); code != http.StatusOK {
		t.Errorf("a repeat delivery changes nothing: got %d", code)
	}
	if n := s.w.Notes(s.bursar, "payment_refund_due"); n != 1 {
		t.Errorf("a repeat delivery sends no second notice, got %d", n)
	}
	if got := s.balance(t, s.parent, s.student); got != 150000 {
		t.Errorf("balance after 250k cash + 250k bursary on 650k invoice must be 150000, got %v", got)
	}
}

// A mobile-money prompt nobody answers stops holding the invoice's balance once it's stale, so the
// school can still record the family's cash for it.
func TestAStalePromptStopsHoldingTheBalance(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // 650,000 UGX
	code, prompt := s.w.CallWithHeaders(s.parent, http.MethodPost, "/api/v1/finance/payments/checkout/", map[string]any{
		"invoice": invoice, "amount_minor": 650000, "method": "mtn_momo", "phone": "+256772000111",
	}, map[string]string{"Idempotency-Key": "stale-prompt"})
	if code != http.StatusAccepted {
		t.Fatalf("checkout: %d %v", code, prompt)
	}
	cash := func(key string) int {
		code, _ := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
			"invoice": invoice, "amount_minor": 650000, "method": "cash",
		}, map[string]string{"Idempotency-Key": key})
		return code
	}
	if code := cash("cash-while-fresh"); code != http.StatusBadRequest {
		t.Fatalf("a fresh prompt holds the balance: want 400, got %d", code)
	}
	if _, err := s.w.Pool.Exec(t.Context(), `UPDATE fin_payments SET created_at = now() - interval '31 minutes' WHERE id = $1`, testkit.ID(prompt)); err != nil {
		t.Fatalf("age the prompt: %v", err)
	}
	if code := cash("cash-after-stale"); code != http.StatusCreated {
		t.Errorf("a prompt over 30 minutes old no longer holds the balance: want 201, got %d", code)
	}
}

// An invoice paid three times over before the balance guard existed (PV-001) keeps its real total, and
// the guard doesn't stand in the way of fixing it: each duplicate can be reversed.
func TestAnOverpaidInvoiceFromBeforeTheGuardCanBeReversedDown(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // 650,000 UGX
	code, pay := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 650000, "method": "cash",
	}, map[string]string{"Idempotency-Key": "history-1"})
	if code != http.StatusCreated {
		t.Fatalf("record cash: %d %v", code, pay)
	}
	// Two duplicates as the old double-click left them, written with triggers off (this session only).
	var dupes []int64
	err := pgx.BeginFunc(t.Context(), s.w.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(t.Context(), `SET LOCAL session_replication_role = replica`); err != nil {
			return err
		}
		rows, err := tx.Query(t.Context(), `
			INSERT INTO fin_payments (school_id, student_id, invoice_id, amount_minor, currency, method, status, payer_phone,
			  provider, failure_reason, initiated_by, created_at, completed_at, recorded_at)
			SELECT school_id, student_id, invoice_id, amount_minor, currency, method, status, payer_phone,
			  provider, failure_reason, initiated_by, created_at, completed_at, recorded_at
			FROM fin_payments, generate_series(1, 2) WHERE id = $1
			RETURNING id`, testkit.ID(pay))
		if err != nil {
			return err
		}
		dupes, err = pgx.CollectRows(rows, pgx.RowTo[int64])
		return err
	})
	if err != nil || len(dupes) != 2 {
		t.Fatalf("write historical duplicates: %v %v", dupes, err)
	}
	t.Cleanup(func() {
		_, _ = s.w.Pool.Exec(context.Background(), `DELETE FROM fin_payments WHERE id = ANY($1)`, dupes)
	})

	for i, id := range dupes {
		s.authorize(t, s.head, "payment", id)
		code, rev := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(id)+"/reverse/", map[string]any{"reason": "Duplicate from a double-click"})
		if code != http.StatusOK || rev["status"] != "reversed" {
			t.Fatalf("reverse duplicate %d of 2: %d %v", i+1, code, rev)
		}
	}
	_, inv := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["total_minor"] != float64(650000) || inv["paid_minor"] != float64(650000) || inv["status"] != "paid" {
		t.Errorf("the invoice keeps its total and ends paid once: %v", inv)
	}
}

func TestPaymentReversalAndVoidWithBursary(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t) // 650,000 UGX

	// Record a 200,000 cash payment, then reverse it (PV-002).
	code, pay := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 200000, "method": "cash",
	}, map[string]string{"Idempotency-Key": "rev-cash-1"})
	if code != http.StatusCreated {
		t.Fatalf("record cash: %d %v", code, pay)
	}
	payID := testkit.ID(pay)

	// Teachers and parents cannot reverse payments; reason is required.
	if code, _ := s.w.Call(s.teacher, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "Duplicate entry"}); code != http.StatusForbidden {
		t.Errorf("teacher cannot reverse payment: %d", code)
	}
	if code, _ := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "   "}); code != http.StatusBadRequest {
		t.Errorf("reversal requires a reason: %d", code)
	}

	if code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "Mistyped receipt amount"}); code != http.StatusConflict || res["code"] != "authorization_needed" {
		t.Errorf("a refund needs the head teacher's authorization first: %d %v", code, res)
	}
	s.authorize(t, s.bursar, "payment", payID)
	if code, _ := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "Mistyped receipt amount"}); code != http.StatusForbidden {
		t.Errorf("the bursar's own authorization doesn't count: %d", code)
	}
	s.authorize(t, s.head, "payment", payID)
	code, rev := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "Mistyped receipt amount"})
	if code != http.StatusOK || rev["status"] != "reversed" {
		t.Fatalf("reverse payment: %d %v", code, rev)
	}
	// A second reversal is refused with 409.
	if code, _ := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/payments/"+itoa(payID)+"/reverse/", map[string]any{"reason": "Again"}); code != http.StatusConflict {
		t.Errorf("second reversal must be 409, got %d", code)
	}
	// Invoice balance and student statement return to 650,000, and statement shows the reversal line.
	_, inv := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/", nil)
	if inv["paid_minor"] != float64(0) || inv["balance_minor"] != float64(650000) || inv["status"] != "issued" {
		t.Errorf("invoice restored after reversal: %v", inv)
	}
	if got := s.balance(t, s.parent, s.student); got != 650000 {
		t.Errorf("statement balance restored to 650000, got %v", got)
	}

	// LP-003: Award a bursary (250,000) to the unpaid invoice, then void the invoice.
	// Both the learner's net receivable (1100) and the school's bursary expense (5100) must return to 0.
	code, b := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/", map[string]any{
		"school": s.id, "name": "Void Test Bursary", "percent": 50, "applies_to": "tuition", "budget_minor": 1000000,
	})
	if code != http.StatusCreated {
		t.Fatalf("create bursary: %d %v", code, b)
	}
	if code, aw := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/"+itoa(testkit.ID(b))+"/awards/", map[string]any{"invoice": invoice}); code != http.StatusCreated {
		t.Fatalf("award bursary: %d %v", code, aw)
	}
	code, voided := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/invoices/"+itoa(invoice)+"/void/", nil)
	if code != http.StatusOK || voided["status"] != "void" || voided["balance_minor"] != float64(0) {
		t.Fatalf("void invoice with bursary: %d %v", code, voided)
	}
	if got := s.balance(t, s.bursar, s.student); got != 0 {
		t.Errorf("net receivable after void-with-bursary must be 0, got %v", got)
	}
	var bursaryNet int64
	err := s.w.Pool.QueryRow(t.Context(), `
		SELECT COALESCE(sum(e.debit_minor - e.credit_minor), 0)
		FROM fin_entries e
		JOIN fin_accounts a ON a.id = e.account_id
		WHERE a.school_id = $1 AND a.code = '5100' AND e.student_id = $2`, s.id, s.student).Scan(&bursaryNet)
	if err != nil || bursaryNet != 0 {
		t.Errorf("net bursary expense (5100) after void-with-bursary must be 0, got %d (err=%v)", bursaryNet, err)
	}
	// The award is kept, marked reversed with its reversing journal, and frees the bursary's budget.
	var kept, reversed bool
	err = s.w.Pool.QueryRow(t.Context(), `
		SELECT true, reversed_at IS NOT NULL AND reversal_journal_id IS NOT NULL
		FROM fin_bursary_awards WHERE invoice_id = $1`, invoice).Scan(&kept, &reversed)
	if err != nil || !kept || !reversed {
		t.Errorf("the voided invoice's award is kept and marked reversed: kept=%v reversed=%v err=%v", kept, reversed, err)
	}
	_, list := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/bursaries/?school="+itoa(s.id), nil)
	for _, row := range list["results"].([]any) {
		if r := row.(map[string]any); r["name"] == "Void Test Bursary" && r["awarded_minor"] != float64(0) {
			t.Errorf("a reversed award no longer uses the bursary's budget: %v", r)
		}
	}
}

// A school that keeps its own chart (other codes, and 5100 for salaries) has its fees posted to the accounts that
// hold each role, and no default account is added beside them.
func TestFeesPostToTheAccountsThatHoldEachRole(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	for _, a := range [][4]string{
		{"1001", "Cash at Bank", "asset", "bank"},
		{"1003", "Petty Cash", "asset", "cash"},
		{"1004", "Mobile Money Wallet", "asset", "mobile"},
		{"1009", "Card Payments", "asset", "card"},
		{"1005", "Fees Receivable", "asset", "receivable"},
		{"4101", "Tuition Fees - Primary", "income", "fee_income"},
		{"5100", "Teacher Salaries", "expense", ""},
		{"5110", "Bursaries & Scholarships", "expense", "bursary"},
	} {
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO fin_accounts (school_id, code, name, kind, role) VALUES ($1, $2, $3, $4, NULLIF($5, ''))`,
			s.id, a[0], a[1], a[2], a[3]); err != nil {
			t.Fatal(err)
		}
	}
	invoice := s.billed(t)
	if code, _ := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 100000, "method": "bank"}, map[string]string{"Idempotency-Key": "own-chart-1"}); code != http.StatusCreated {
		t.Fatalf("bank payment: %d", code)
	}
	_, b := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/", map[string]any{"school": s.id, "name": "Fund", "percent": 10, "applies_to": "tuition", "budget_minor": 1000000})
	if code, res := s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/bursaries/"+itoa(testkit.ID(b))+"/awards/", map[string]any{"invoice": invoice}); code != http.StatusCreated {
		t.Fatalf("award: %d %v", code, res)
	}
	net := func(code string) (debit, credit int64) {
		t.Helper()
		if err := s.w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(e.debit_minor), 0), COALESCE(sum(e.credit_minor), 0)
			FROM fin_entries e JOIN fin_accounts a ON a.id = e.account_id WHERE a.school_id = $1 AND a.code = $2`, s.id, code).Scan(&debit, &credit); err != nil {
			t.Fatal(err)
		}
		return debit, credit
	}
	if d, _ := net("1001"); d != 100000 {
		t.Errorf("the bank payment is in the school's bank account: %d", d)
	}
	if _, c := net("4101"); c != 1300000 {
		t.Errorf("both invoices' fees are the school's fee income: %d", c)
	}
	if d, c := net("5100"); d != 0 || c != 0 {
		t.Errorf("nothing lands in Teacher Salaries: %d %d", d, c)
	}
	if d, _ := net("5110"); d != 50000 {
		t.Errorf("the bursary is in the school's bursary account: %d", d)
	}
	var defaults int
	if err := s.w.Pool.QueryRow(ctx, `SELECT count(*) FROM fin_accounts WHERE school_id = $1 AND code IN ('1000', '1010', '1020', '1030', '1100', '4000')`, s.id).Scan(&defaults); err != nil {
		t.Fatal(err)
	}
	if defaults != 0 {
		t.Errorf("no default account is added beside the school's own: %d", defaults)
	}
	if got := s.balance(t, s.bursar, s.student); got != 650000-100000-50000 {
		t.Errorf("the statement reads the school's receivable account: %v", got)
	}
}

// authorize records an independent authorization on an item, as the Director or Head Teacher does in the books.
func (s school) authorize(t *testing.T, by int64, object string, id int64) {
	t.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), `INSERT INTO fin_authorizations (school_id, object, object_id, note, authorized_by) VALUES ($1, $2, $3, 'Authorized in the test', $4)`, s.id, object, id, by); err != nil {
		t.Fatal(err)
	}
}
