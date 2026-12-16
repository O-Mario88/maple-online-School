package books_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const transactionsPath = "/api/v1/command/transactions/"

func transactionsPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, transactionsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("transactions: %d %v", code, page)
	}
	return page
}

// transactionsForward brings figures forward on the Transactions page for the test.
func transactionsForward(t *testing.T, w *testkit.World, rows map[[2]string]int64) {
	t.Helper()
	t.Cleanup(func() {
		for k := range rows {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'transactions' AND measure = $1 AND period = $2`, k[0], k[1])
		}
	})
	for k, amount := range rows {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('transactions', $1, $2, $3)
			ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, k[0], k[1], amount); err != nil {
			t.Fatalf("bring forward %v: %v", k, err)
		}
	}
}

// payment stores one of Maple's payments for the test and returns its id.
func payment(t *testing.T, w *testkit.World, status, method, email string, amount int64) int64 {
	t.Helper()
	ref := fmt.Sprintf("TRX-T%09d", time.Now().UnixNano()%1_000_000_000)
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO maple_payments (reference, customer, customer_kind, customer_ref, email, type, provider, gateway,
		  gateway_ref, method, phone, amount_ugx, status, settled)
		VALUES ($1, 'Test Learner', 'Learner', 'LRN-000001', $2, 'Learner Plan', 'Paystack', 'sandbox', $3, $4, '+256700000001', $5, $6, $6 = 'Successful')
		RETURNING id`, ref, email, "sbx_"+ref, method, amount, status).Scan(&id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_payments WHERE id = $1`, id) })
	return id
}

func txnRow(page map[string]any, key string) map[string]any {
	for _, x := range page["transactions"].([]any) {
		if x := x.(map[string]any); x["key"] == key {
			return x
		}
	}
	return nil
}

func onPayment(w *testkit.World, admin, id int64, step string, body any) (int, map[string]any) {
	return w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/%s/", transactionsPath, id, step), body)
}

func manualPayment(t *testing.T, w *testkit.World, admin int64, ref string, amount int64) map[string]any {
	t.Helper()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_payments WHERE reference = $1`, ref)
	})
	code, out := w.Call(admin, http.MethodPost, transactionsPath, map[string]any{"reference": ref, "customer": "Hope Primary School", "amount_ugx": amount, "provider": "Bank Transfer"})
	if code != http.StatusCreated {
		t.Fatalf("manual payment: %d %v", code, out)
	}
	return out["transaction"].(map[string]any)
}

func TestTheTransactionsPageBringsTheWindowsFiguresForward(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	transactionsForward(t, w, map[[2]string]int64{
		{"value", "all"}: 4_000_000_000, {"count", "all"}: 4_000, {"successful", "all"}: 3_900, {"pending", "all"}: 60, {"failed", "all"}: 40,
		{"refunded", "all"}: 20, {"refunded_value", "all"}: 10_000_000, {"chargebacks", "all"}: 5, {"chargeback_value", "all"}: 3_000_000,
		{"previous:value", "all"}: 3_500_000_000, {"previous:count", "all"}: 3_600, {"previous:successful", "all"}: 3_480,
		{"chart:30:value", "all"}: 100_000_000, {"chart:30:count", "all"}: 300, {"chart:30:label", "all"}: 1,
		{"chart:00:value", "all"}: 200_000_000, {"chart:00:count", "all"}: 400, {"chart:00:label", "all"}: 1,
		{"provider:bank-transfer", "all"}: 300_000_000,
	})
	before := transactionsPage(t, w, admin)
	ref := fmt.Sprintf("BNK-T%08d", time.Now().UnixNano()%100_000_000)
	manualPayment(t, w, admin, ref, 2_500_000)
	after := transactionsPage(t, w, admin)

	for key, want := range map[string]float64{"value_ugx": 2_500_000, "count": 1, "successful": 1, "pending": 0} {
		if got := figure(after, key) - figure(before, key); got != want {
			t.Errorf("%s went up by %v, want %v", key, got, want)
		}
	}
	if figure(after, "value_ugx") < 4_000_000_000 || figure(after, "refunded_ugx") < 10_000_000 || figure(after, "chargeback_ugx") < 3_000_000 {
		t.Errorf("the month's figures weren't brought forward: %v", after["figures"])
	}
	prev := after["figures"].(map[string]any)["previous"].(map[string]any)
	if prev["value_ugx"].(float64) < 3_500_000_000 || prev["count"].(float64) < 3_600 {
		t.Errorf("last month's figures: %v", prev)
	}
	volume := after["volume"].([]any)
	first, last := volume[0].(map[string]any), volume[len(volume)-1].(map[string]any)
	today := eatToday()
	if len(volume) != 2 || first["day"] != today.AddDate(0, 0, -30).Format(time.DateOnly) || first["label"] != true || first["count"].(float64) != 300 {
		t.Errorf("the chart's first point: %d points, %v", len(volume), first)
	}
	if last["day"] != today.Format(time.DateOnly) || last["value_ugx"].(float64) < 202_500_000 || last["count"].(float64) < 401 {
		t.Errorf("today's point: %v", last)
	}
	var bank float64
	for _, p := range after["by_provider"].([]any) {
		if p := p.(map[string]any); p["provider"] == "Bank Transfer" {
			bank = p["value_ugx"].(float64)
		}
	}
	if bank < 302_500_000 {
		t.Errorf("Bank Transfer's value: %v", bank)
	}
	if _, ok := after["mrr"].(map[string]any)["mrr_ugx"]; !ok {
		t.Errorf("the subscriptions' MRR is missing: %v", after["mrr"])
	}
}

func TestAManualPaymentIsRecordedOnceByItsReference(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	ref := fmt.Sprintf("BNK-M%08d", time.Now().UnixNano()%100_000_000)
	got := manualPayment(t, w, admin, ref, 1_200_000)
	if got["reference"] != ref || got["type"] != "Manual Payment" || got["provider"] != "Bank Transfer" || got["status"] != "Successful" || got["amount_ugx"].(float64) != 1_200_000 {
		t.Errorf("the manual payment: %v", got)
	}
	if code, out := w.Call(admin, http.MethodPost, transactionsPath, map[string]any{"reference": ref, "customer": "Hope Primary School", "amount_ugx": 5, "provider": "Cash"}); code != http.StatusConflict {
		t.Errorf("the same reference twice: %d %v", code, out)
	}
	for _, bad := range []map[string]any{
		{"reference": "", "customer": "Hope", "amount_ugx": 5, "provider": "Cash"},
		{"reference": "BNK-X1", "customer": "", "amount_ugx": 5, "provider": "Cash"},
		{"reference": "BNK-X2", "customer": "Hope", "amount_ugx": 0, "provider": "Cash"},
		{"reference": "BNK-X3", "customer": "Hope", "amount_ugx": 5, "provider": "Stripe"},
	} {
		if code, out := w.Call(admin, http.MethodPost, transactionsPath, bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, out)
		}
	}
}

// approveRefund has a second admin approve the refund waiting on a payment.
func approveRefund(t *testing.T, w *testkit.World, checker int64, out map[string]any, step string) (int, map[string]any) {
	t.Helper()
	pending, ok := out["transaction"].(map[string]any)["pending_refund"].(map[string]any)
	if !ok {
		t.Fatalf("no refund waiting for a second admin: %v", out)
	}
	return w.Call(checker, http.MethodPost, fmt.Sprintf("%srefunds/%d/%s/", transactionsPath, int64(pending["id"].(float64)), step), nil)
}

// A refund takes two of Maple's admins (Edwin, 12 Dec 2026; phase 27f): one requests it and it waits as
// "Awaiting 2nd"; another approves it, and only then does the provider that took the payment send it back.
func TestARefundGoesBackThroughTheProviderThatTookThePayment(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	id := payment(t, w, "Successful", "card", "", 50_000)
	if code, out := onPayment(w, admin, id, "refund", map[string]any{"amount_ugx": 20_000, "reason": ""}); code != http.StatusBadRequest {
		t.Errorf("a refund without a reason: %d %v", code, out)
	}
	if code, out := onPayment(w, admin, id, "refund", map[string]any{"amount_ugx": 60_000, "reason": "Duplicate charge"}); code != http.StatusBadRequest {
		t.Errorf("a refund above the payment: %d %v", code, out)
	}
	code, out := onPayment(w, admin, id, "refund", map[string]any{"amount_ugx": 20_000, "reason": "Duplicate charge"})
	txn := out["transaction"].(map[string]any)
	if code != http.StatusAccepted || txn["refunded_ugx"].(float64) != 0 || txn["pending_refund"].(map[string]any)["amount_ugx"].(float64) != 20_000 {
		t.Fatalf("a part refund waits for a second admin: %d %v", code, out)
	}
	if code, again := onPayment(w, checker, id, "refund", map[string]any{"amount_ugx": 5_000, "reason": "Another"}); code != http.StatusConflict {
		t.Errorf("a second refund while one waits: %d %v", code, again)
	}
	if code, mine := approveRefund(t, w, admin, out, "approve"); code != http.StatusForbidden || mine["code"] != "own_request" {
		t.Errorf("approving your own refund: %d %v", code, mine)
	}
	code, done := approveRefund(t, w, checker, out, "approve")
	if code != http.StatusOK || done["transaction"].(map[string]any)["refunded_ugx"].(float64) != 20_000 || done["transaction"].(map[string]any)["pending_refund"] != nil ||
		done["transaction"].(map[string]any)["status"] != "Successful" {
		t.Fatalf("a second admin approves the part refund: %d %v", code, done)
	}
	if code, twice := approveRefund(t, w, checker, out, "approve"); code != http.StatusConflict {
		t.Errorf("approving a refund twice: %d %v", code, twice)
	}

	code, out = onPayment(w, checker, id, "refund", map[string]any{"amount_ugx": 30_000, "reason": "Duplicate charge"})
	if code != http.StatusAccepted {
		t.Fatalf("the rest requested: %d %v", code, out)
	}
	if code, no := approveRefund(t, w, admin, out, "reject"); code != http.StatusOK || no["transaction"].(map[string]any)["pending_refund"] != nil ||
		no["transaction"].(map[string]any)["refunded_ugx"].(float64) != 20_000 {
		t.Fatalf("a second admin turns the refund down: %d %v", code, no)
	}
	code, out = onPayment(w, checker, id, "refund", map[string]any{"amount_ugx": 30_000, "reason": "Duplicate charge"})
	if code != http.StatusAccepted {
		t.Fatalf("the rest requested again: %d %v", code, out)
	}
	if code, done := approveRefund(t, w, admin, out, "approve"); code != http.StatusOK || done["transaction"].(map[string]any)["status"] != "Refunded" {
		t.Fatalf("the rest refunded: %d %v", code, done)
	}
	if code, out := onPayment(w, admin, id, "refund", map[string]any{"amount_ugx": 1, "reason": "Again"}); code != http.StatusConflict {
		t.Errorf("refunding a refunded payment: %d %v", code, out)
	}
	var refunds int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM maple_payment_refunds WHERE payment_id = $1 AND gateway_ref <> ''`, id).Scan(&refunds); err != nil || refunds != 2 {
		t.Errorf("refunds sent through the provider: %d %v", refunds, err)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_refund_requests SET decided_by = requested_by WHERE payment_id = $1`, id); err == nil {
		t.Error("the database lets the requester decide their own refund")
	}
	manual := manualPayment(t, w, admin, fmt.Sprintf("BNK-R%08d", time.Now().UnixNano()%100_000_000), 10_000)
	mid := int64(manual["id"].(float64))
	if code, out := onPayment(w, admin, mid, "refund", map[string]any{"amount_ugx": 10_000, "reason": "Paid twice"}); code != http.StatusConflict || !strings.Contains(fmt.Sprint(out["detail"]), "provider") {
		t.Errorf("refunding money received outside the gateways: %d %v", code, out)
	}
}

func TestAFailedPaymentIsChargedAgainAndCountsOnceConfirmed(t *testing.T) {
	w, h, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	paid := payment(t, w, "Successful", "mtn_momo", "", 30_000)
	if code, out := onPayment(w, admin, paid, "retry", nil); code != http.StatusConflict {
		t.Errorf("retrying a successful payment: %d %v", code, out)
	}
	id := payment(t, w, "Failed", "airtel_money", "", 30_000)
	code, out := onPayment(w, admin, id, "retry", nil)
	if code != http.StatusAccepted || out["transaction"].(map[string]any)["status"] != "Pending" {
		t.Fatalf("retry: %d %v", code, out)
	}
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT gateway_ref FROM maple_payments WHERE id = $1`, id).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 29_000, "UGX", ""); err == nil {
		t.Error("a confirmation for the wrong amount was accepted")
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 30_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := w.Pool.QueryRow(t.Context(), `SELECT status FROM maple_payments WHERE id = $1`, id).Scan(&status); err != nil || status != "Successful" {
		t.Errorf("after the provider confirmed: %s %v", status, err)
	}
}

func TestAReceiptIsEmailedToThePayer(t *testing.T) {
	w, _, mail := payWorld(t)
	admin := w.Person("admin", "", 0)
	id := payment(t, w, "Successful", "card", "payer@maple.test", 75_000)
	if code, out := onPayment(w, admin, id, "receipt", nil); code != http.StatusOK {
		t.Fatalf("receipt: %d %v", code, out)
	}
	last := mail.sent[len(mail.sent)-1]
	if last.To != "payer@maple.test" || !strings.Contains(last.Body, "UGX 75,000") {
		t.Errorf("the receipt: %+v", last)
	}
	none := payment(t, w, "Successful", "card", "", 75_000)
	if code, out := onPayment(w, admin, none, "receipt", nil); code != http.StatusConflict {
		t.Errorf("a receipt with no email: %d %v", code, out)
	}
}

func TestSchoolFeesShowBesideMaplesPayments(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	school := w.School("Fee School")
	learner := w.Person("student", "", school)
	var fee int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO fin_payments (school_id, student_id, amount_minor, currency, method, status, provider, receipt_number)
		VALUES ($1, $2, 450000, 'UGX', 'mtn_momo', 'successful', 'sandbox', 'RCPT-FEE-1') RETURNING id`, school, learner).Scan(&fee); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM fin_payments WHERE id = $1`, fee) })
	row := txnRow(transactionsPage(t, w, admin), fmt.Sprintf("fee-%d", fee))
	if row == nil || row["type"] != "School Fee" || row["provider"] != "Mobile Money" || row["status"] != "Successful" || row["source"] != "school" || row["amount_ugx"].(float64) != 450_000 {
		t.Errorf("the school fee: %v", row)
	}
}

func TestAConfirmedSubscriptionRetryIsRecordedAsAPayment(t *testing.T) {
	w, h, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	plan := testPlan(t, w, "school", 400_000)
	_, out := subscribedSchool(t, w, admin, plan, "Monthly", false)
	s := out["subscription"].(map[string]any)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE access_subscriptions SET failed_attempts = 1 WHERE id = $1`, int64(s["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	if code, started := onSubscription(w, admin, s, "retry", nil); code != http.StatusAccepted {
		t.Fatalf("retry: %d %v", code, started)
	}
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT provider_ref FROM access_payment_retries WHERE subscription_id = $1`, int64(s["id"].(float64))).Scan(&ref); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_payments WHERE gateway_ref = $1`, ref)
	})
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 400_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	var kind, status, customer string
	var amount int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT type, status, customer, amount_ugx FROM maple_payments WHERE gateway_ref = $1`, ref).Scan(&kind, &status, &customer, &amount); err != nil {
		t.Fatal(err)
	}
	if kind != "Subscription" || status != "Successful" || customer != s["name"] || amount != 400_000 {
		t.Errorf("the recorded payment: %s %s %s %d", kind, status, customer, amount)
	}
	// Maple's ledger earns the school's month as B2B revenue, and none of it reaches the teacher pools.
	var b2b, pools int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT
		COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE l.account_code = '4020'), 0)::bigint,
		count(*) FILTER (WHERE l.account_code IN ('2100', '2110', '5100', '5110'))
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.source_type = 'access_subscription' AND e.source_id = $1`, fmt.Sprint(int64(s["id"].(float64)))).Scan(&b2b, &pools); err != nil {
		t.Fatal(err)
	}
	if b2b != 400_000 || pools != 0 {
		t.Errorf("the ledger: B2B revenue %d, pool lines %d", b2b, pools)
	}
	if err := h.Confirm(t.Context(), "sandbox", ref, true, 400_000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	var entries int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM journal_entries WHERE source_type = 'access_subscription' AND source_id = $1`,
		fmt.Sprint(int64(s["id"].(float64)))).Scan(&entries); err != nil || entries != 2 {
		t.Errorf("a repeated webhook posts nothing more: %d entries, %v", entries, err)
	}
}

func TestOnlyMaplesAdminsSeeTransactions(t *testing.T) {
	w := world(t)
	school := w.School("Not Maple")
	head := w.Person("headteacher", "", school)
	if code, _ := w.Call(head, http.MethodGet, transactionsPath, nil); code != http.StatusForbidden {
		t.Errorf("a headteacher: %d", code)
	}
	if code, _ := w.Call(head, http.MethodPost, transactionsPath, map[string]any{}); code != http.StatusForbidden {
		t.Errorf("a headteacher recording a payment: %d", code)
	}
}
