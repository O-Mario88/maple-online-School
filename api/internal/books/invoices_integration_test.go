package books_test

import (
	"context"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const invoicesPath = "/api/v1/command/invoices/"

var invoiceNumber = regexp.MustCompile(`^INV-[0-9]{8}-[0-9]{3}$`)

// cleanInvoices removes the invoices these admins raised, and the test customers, when the test ends.
func cleanInvoices(t *testing.T, w *testkit.World, admins ...int64) {
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_invoices WHERE id IN (
			SELECT invoice_id FROM maple_invoice_events WHERE kind = 'created' AND by_user_id = ANY($1))`, admins)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_customers WHERE name LIKE 'Test %'`)
	})
}

func raise(t *testing.T, w *testkit.World, admin int64, body map[string]any) map[string]any {
	t.Helper()
	code, got := w.Call(admin, http.MethodPost, invoicesPath, body)
	if code != http.StatusCreated {
		t.Fatalf("raise %v: %d %v", body, code, got)
	}
	return got
}

func onInvoice(t *testing.T, w *testkit.World, admin int64, number, step string, body map[string]any) (int, map[string]any) {
	t.Helper()
	return w.Call(admin, http.MethodPost, invoicesPath+number+"/"+step+"/", body)
}

func listed(t *testing.T, w *testkit.World, admin int64, number string) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, invoicesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	for _, x := range page["invoices"].([]any) {
		if i := x.(map[string]any); i["number"] == number {
			return i
		}
	}
	t.Fatalf("%s is not listed", number)
	return nil
}

func tuition(draft bool) map[string]any {
	return map[string]any{
		"kind": "Institution", "customer": "Test Valley Academy", "place": "Kampala", "description": "Term 3 Tuition (Secondary)",
		"contact": "Bursar", "draft": draft, "discount_minor": 50_000, "tax_pct": 18,
		"lines": []map[string]any{
			{"description": "Secondary Tuition", "qty": 10, "unit_price_minor": 150_000},
			{"description": "LMS Access", "qty": 10, "unit_price_minor": 25_000},
		},
	}
}

func totals(i map[string]any) map[string]any { return i["totals"].(map[string]any) }

func TestOnlyMapleAdminsSeeOrRaiseMaplesInvoices(t *testing.T) {
	w := world(t)
	for _, role := range []string{"student", "teacher", "parent"} {
		someone := w.Person(role, "", 0)
		if code, _ := w.Call(someone, http.MethodGet, invoicesPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s reads Maple's invoices: %d", role, code)
		}
		if code, _ := w.Call(someone, http.MethodPost, invoicesPath, tuition(false)); code != http.StatusForbidden {
			t.Errorf("a %s raises an invoice: %d", role, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, invoicesPath, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}

func TestAnInvoiceIsPaidInPartsAndCredited(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	today := time.Now().In(time.FixedZone("EAT", 3*60*60))

	inv := raise(t, w, admin, tuition(false))
	number, _ := inv["number"].(string)
	if !invoiceNumber.MatchString(number) || !strings.HasPrefix(number, "INV-"+today.Format("20060102")+"-") {
		t.Fatalf("number %q is not today's", number)
	}
	// 1,750,000 less 50,000 off, then VAT at 18% on 1,700,000.
	want := map[string]float64{"subtotal_minor": 1_750_000, "discount_minor": 50_000, "tax_minor": 306_000, "total_minor": 2_006_000, "balance_minor": 2_006_000}
	for k, v := range want {
		if totals(inv)[k] != v {
			t.Errorf("%s = %v, want %v", k, totals(inv)[k], v)
		}
	}
	if inv["status"] != "Pending" || inv["due_on"] != today.AddDate(0, 0, 14).Format(time.DateOnly) {
		t.Errorf("a new invoice: %v due %v", inv["status"], inv["due_on"])
	}

	code, got := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 1_000_000, "method": "Bank Transfer"})
	if code != http.StatusOK || got["status"] != "Partially Paid" || totals(got)["balance_minor"] != float64(1_006_000) {
		t.Fatalf("part payment: %d %v", code, got)
	}
	receipt := got["payments"].([]any)[0].(map[string]any)["receipt"]
	if receipt != "RCT-"+strings.TrimPrefix(number, "INV-")+"-1" {
		t.Errorf("receipt %v", receipt)
	}
	if code, _ := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 2_000_000, "method": "Bank Transfer"}); code != http.StatusConflict {
		t.Errorf("paying more than the balance: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 0, "method": "Bank Transfer"}); code != http.StatusBadRequest {
		t.Errorf("paying nothing: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 1000, "method": "Barter"}); code != http.StatusBadRequest {
		t.Errorf("an unknown method: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, number, "credits", map[string]any{"amount_minor": 6_000, "reason": "  "}); code != http.StatusBadRequest {
		t.Errorf("a credit note with no reason: %d", code)
	}
	code, got = onInvoice(t, w, admin, number, "credits", map[string]any{"amount_minor": 6_000, "reason": "Two learners left in week one"})
	if code != http.StatusOK || totals(got)["balance_minor"] != float64(1_000_000) || totals(got)["credited_minor"] != float64(6_000) {
		t.Fatalf("credit note: %d %v", code, got)
	}
	if n := got["credits"].([]any)[0].(map[string]any)["number"]; n != "CN-"+strings.TrimPrefix(number, "INV-")+"-1" {
		t.Errorf("credit note number %v", n)
	}
	code, got = onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 1_000_000, "method": "Mobile Money (MoMo)"})
	if code != http.StatusOK || got["status"] != "Paid" || totals(got)["balance_minor"] != float64(0) {
		t.Fatalf("paid in full: %d %v", code, got)
	}
	if events := listed(t, w, admin, number)["events"].([]any); len(events) != 4 {
		t.Errorf("the invoice's history has %d entries, want created, two payments and a credit note: %v", len(events), events)
	}
}

func TestADraftIsIssuedBeforeItIsPaid(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)

	inv := raise(t, w, admin, tuition(true))
	number := inv["number"].(string)
	if inv["status"] != "Draft" {
		t.Fatalf("a draft is %v", inv["status"])
	}
	if code, _ := onInvoice(t, w, admin, number, "payments", map[string]any{"amount_minor": 1000, "method": "Bank Transfer"}); code != http.StatusConflict {
		t.Errorf("paying a draft: %d", code)
	}
	code, got := onInvoice(t, w, admin, number, "issue", nil)
	if code != http.StatusOK || got["status"] != "Pending" {
		t.Fatalf("issue: %d %v", code, got)
	}
	if code, _ := onInvoice(t, w, admin, number, "issue", nil); code != http.StatusConflict {
		t.Errorf("issuing twice: %d", code)
	}
	if code, _ := onInvoice(t, w, admin, "INV-20000101-999", "issue", nil); code != http.StatusNotFound {
		t.Errorf("an invoice that isn't there: %d", code)
	}
}

func TestALearnerUnder18IsBilledToTheirGuardian(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)
	// A name of its own, so a customer an earlier run left can't fill in the guardian.
	name := "Test Learner " + strconv.FormatInt(time.Now().UnixNano(), 36)
	learner := func(age int, guardian string) map[string]any {
		return map[string]any{
			"kind": "Student", "customer": name, "description": "Math Mastery Subject", "learner_age": age, "guardian": guardian,
			"lines": []map[string]any{{"description": "Math Mastery Subject", "qty": 1, "unit_price_minor": 250_000}},
		}
	}
	if code, got := w.Call(admin, http.MethodPost, invoicesPath, learner(15, "")); code != http.StatusBadRequest {
		t.Errorf("a 15-year-old with no guardian: %d %v", code, got)
	}
	inv := raise(t, w, admin, learner(15, "Test Guardian"))
	if inv["guardian"] != "Test Guardian" || inv["kind"] != "Student" {
		t.Errorf("billed to %v", inv["guardian"])
	}
	raise(t, w, admin, learner(19, ""))

	empty := learner(19, "")
	empty["lines"] = []map[string]any{}
	if code, _ := w.Call(admin, http.MethodPost, invoicesPath, empty); code != http.StatusBadRequest {
		t.Errorf("an invoice with no items: %d", code)
	}
}

func TestAnUnpaidInvoicePastItsDueDateIsOverdue(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanInvoices(t, w, admin)

	first := raise(t, w, admin, tuition(false))["number"].(string)
	second := raise(t, w, admin, tuition(false))["number"].(string)
	if second <= first {
		t.Errorf("numbers run on: %s then %s", first, second)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_invoices SET issued_on = current_date - 1, due_on = current_date - 1 WHERE number = $1`, first); err != nil {
		t.Fatal(err)
	}
	if got := listed(t, w, admin, first)["status"]; got != "Overdue" {
		t.Errorf("past its due date: %v", got)
	}
	code, page := w.Call(admin, http.MethodGet, invoicesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d", code)
	}
	today := time.Now().In(time.FixedZone("EAT", 3*60*60))
	if newest := page["months"].([]any)[0].(map[string]any)["month"]; newest != today.Format("2006-01") {
		t.Fatalf("the newest month is %v", newest)
	}
	month := monthOf(t, page, today.AddDate(0, 0, -1).Format("2006-01"))
	if month["overdue_ugx"].(float64) < 2_006_000 || month["institutions"].(float64) < 1 {
		t.Errorf("this month's figures %v", month)
	}
	if page["tabs"].(map[string]any)["overdue"].(float64) < 1 {
		t.Errorf("the Overdue tab counts %v", page["tabs"])
	}
}

// monthOf is the page's figures for one month (YYYY-MM).
func monthOf(t *testing.T, page map[string]any, key string) map[string]any {
	t.Helper()
	for _, x := range page["months"].([]any) {
		if m := x.(map[string]any); m["month"] == key {
			return m
		}
	}
	t.Fatalf("no figures for %s in %v", key, page["months"])
	return nil
}
