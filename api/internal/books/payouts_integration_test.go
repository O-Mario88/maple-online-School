package books_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const payoutsPath = "/api/v1/command/payouts/"

// payoutRequest puts a teacher's payout in the approval queue and answers its reference.
func payoutRequest(t *testing.T, w *testkit.World, amount int64, risk, method string) string {
	t.Helper()
	teacher := w.Person("teacher", "", 0)
	ref := fmt.Sprintf("PO-9%07d", time.Now().UnixNano()%10_000_000)
	sample(t, w, `INSERT INTO command_payout_requests (reference, teacher_id, school, amount_ugx, method, destination, risk, submitted_at)
		VALUES ($1, $2, 'Green Valley Academy', $3, $4, '+256700001234', $5, now())`,
		`DELETE FROM command_payout_requests WHERE reference = $1`, ref, teacher, amount, method, risk)
	return ref
}

func payoutsPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, payoutsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("payouts: %d %v", code, page)
	}
	return page
}

func queued(t *testing.T, w *testkit.World, admin int64, ref string) map[string]any {
	t.Helper()
	for _, p := range payoutsPage(t, w, admin)["queue"].([]any) {
		if p.(map[string]any)["reference"] == ref {
			return p.(map[string]any)
		}
	}
	return nil
}

func nameOf(t *testing.T, w *testkit.World, user int64) string {
	t.Helper()
	var name string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, user).Scan(&name); err != nil {
		t.Fatal(err)
	}
	return name
}

func requestStatus(t *testing.T, w *testkit.World, ref string) string {
	t.Helper()
	var status string
	if err := w.Pool.QueryRow(t.Context(), `SELECT status FROM command_payout_requests WHERE reference = $1`, ref).Scan(&status); err != nil {
		t.Fatal(err)
	}
	return status
}

func TestThePayoutsPageListsTheQueueWithWhatWasBroughtForward(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := payoutRequest(t, w, 3_250_000, "High", "MoMo")
	before := payoutsPage(t, w, admin)["figures"].(map[string]any)
	sample(t, w, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('payouts', 'teachers', 'all', 12000)
		ON CONFLICT (page, measure, period) DO UPDATE SET amount = maple_brought_forward.amount + 12000`,
		`UPDATE maple_brought_forward SET amount = amount - 12000 WHERE page = 'payouts' AND measure = 'teachers' AND period = 'all'`)
	page := payoutsPage(t, w, admin)
	p := queued(t, w, admin, ref)
	if p == nil || p["amount_ugx"].(float64) != 3_250_000 || p["risk"] != "High" || p["method"] != "MoMo" || p["status"] != "Pending" ||
		p["school"] != "Green Valley Academy" || len(p["approvals"].([]any)) != 0 {
		t.Fatalf("the payout in the queue: %v", p)
	}
	if got := page["figures"].(map[string]any)["teachers"].(float64); got != before["teachers"].(float64)+12000 {
		t.Errorf("the teachers figure adds what was brought forward: %v, before %v", got, before["teachers"])
	}
	if page["me"] != nameOf(t, w, admin) || page["admins"].([]any)[0] != page["me"] {
		t.Errorf("the admin approving is listed first: %v %v", page["me"], page["admins"])
	}
}

func TestAHighValuePayoutNeedsTwoDifferentAdmins(t *testing.T) {
	w, _, _ := payWorld(t)
	first, second := w.Person("admin", "", 0), w.Person("admin", "", 0)
	ref := payoutRequest(t, w, 3_250_000, "Low", "MoMo")
	if code, out := w.Call(first, http.MethodPost, payoutsPath+ref+"/approve/", map[string]any{"as": nameOf(t, w, second)}); code != http.StatusForbidden {
		t.Errorf("approving in another admin's name: %d %v", code, out)
	}
	code, out := w.Call(first, http.MethodPost, payoutsPath+ref+"/approve/", map[string]any{"as": nameOf(t, w, first)})
	if code != http.StatusOK || out["payout"].(map[string]any)["status"] != "Awaiting 2nd" {
		t.Fatalf("the first approval: %d %v", code, out)
	}
	if code, out := w.Call(first, http.MethodPost, payoutsPath+ref+"/approve/", map[string]any{"as": nameOf(t, w, first)}); code != http.StatusConflict ||
		!strings.Contains(fmt.Sprint(out["detail"]), "different admin") {
		t.Errorf("the same admin twice: %d %v", code, out)
	}
	code, out = w.Call(second, http.MethodPost, payoutsPath+ref+"/approve/", map[string]any{"as": nameOf(t, w, second)})
	p := out["payout"].(map[string]any)
	if code != http.StatusOK || p["status"] != "Approved" || len(p["approvals"].([]any)) != 2 {
		t.Fatalf("the second approval: %d %v", code, out)
	}
	if code, out := w.Call(second, http.MethodPost, payoutsPath+ref+"/approve/", nil); code != http.StatusConflict ||
		!strings.Contains(fmt.Sprint(out["detail"]), "already approved") {
		t.Errorf("approving an approved payout: %d %v", code, out)
	}
	small := payoutRequest(t, w, 950_000, "Low", "Stripe")
	if code, out := w.Call(first, http.MethodPost, payoutsPath+small+"/approve/", nil); code != http.StatusOK || out["payout"].(map[string]any)["status"] != "Approved" {
		t.Errorf("one approval is enough for a small, low-risk payout: %d %v", code, out)
	}
}

func TestHoldingOrRejectingAPayoutTakesItOutOfTheQueue(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	held, rejected := payoutRequest(t, w, 1_200_000, "Med", "Mobile Money"), payoutRequest(t, w, 1_600_000, "Low", "Bank Transfer")
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+held+"/hold/", nil); code != http.StatusOK || out["payout"].(map[string]any)["status"] != "Held" {
		t.Errorf("hold: %d %v", code, out)
	}
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+rejected+"/reject/", nil); code != http.StatusOK || out["payout"].(map[string]any)["status"] != "Rejected" {
		t.Errorf("reject: %d %v", code, out)
	}
	if queued(t, w, admin, held) != nil || queued(t, w, admin, rejected) != nil {
		t.Error("a held or rejected payout leaves the queue")
	}
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+rejected+"/approve/", nil); code != http.StatusConflict || !strings.Contains(fmt.Sprint(out["detail"]), "was rejected") {
		t.Errorf("approving a rejected payout: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, payoutsPath+"PO-0000001/hold/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown payout: %d", code)
	}
}

func TestApprovingSeveralPayoutsAtOnce(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	small, big := payoutRequest(t, w, 950_000, "Low", "Stripe"), payoutRequest(t, w, 2_750_000, "High", "MoMo")
	code, out := w.Call(admin, http.MethodPost, payoutsPath+"approve/", map[string]any{"references": []string{small, big}, "as": nameOf(t, w, admin)})
	if code != http.StatusOK || out["approved"].(float64) != 1 || out["waiting"].(float64) != 1 || out["skipped"].(float64) != 0 {
		t.Fatalf("approving two: %d %v", code, out)
	}
	code, out = w.Call(admin, http.MethodPost, payoutsPath+"approve/", map[string]any{"references": []string{big}})
	if code != http.StatusOK || out["skipped"].(float64) != 1 {
		t.Errorf("one the admin already approved is skipped: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, payoutsPath+"approve/", map[string]any{"references": []string{}}); code != http.StatusBadRequest {
		t.Errorf("approving nothing: %d", code)
	}
}

func TestApprovedPayoutsGoInTheEveningRunWhichPaysThem(t *testing.T) {
	w, h, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := payoutRequest(t, w, 950_000, "Low", "MoMo")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_payout_transfers WHERE request_id = (SELECT id FROM command_payout_requests WHERE reference = $1)`, ref)
	})
	t.Cleanup(func() {
		var txn string
		if err := w.Pool.QueryRow(context.Background(), `SELECT t.txn FROM command_payout_transfers t JOIN command_payout_requests p ON p.id = t.request_id
			WHERE p.reference = $1`, ref).Scan(&txn); err == nil {
			purgePayout(t, w, "payout:"+txn)
		}
	})
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+ref+"/approve/", nil); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, out)
	}
	code, out := w.Call(admin, http.MethodPost, payoutsPath+"disburse/", nil)
	if code != http.StatusOK || out["scheduled"].(float64) < 1 {
		t.Fatalf("schedule the disbursement: %d %v", code, out)
	}
	runAt, err := time.Parse(time.RFC3339, out["run_at"].(string))
	if err != nil || runAt.In(time.FixedZone("EAT", 3*3600)).Hour() != 18 {
		t.Errorf("the run is at 6 PM in Kampala: %v %v", out["run_at"], err)
	}
	if requestStatus(t, w, ref) != "Scheduled" || queued(t, w, admin, ref) != nil {
		t.Errorf("a scheduled payout leaves the queue: %s", requestStatus(t, w, ref))
	}
	if n, err := h.RunDuePayouts(t.Context(), runAt.Add(-time.Minute)); err != nil || n != 0 {
		t.Errorf("nothing is paid before the run: %d %v", n, err)
	}
	// A failed treasury control freezes automated payouts (docs/maple-wallet-ledger-spec.md, section 4) until a
	// later run passes.
	frozenDay := "2999-12-31"
	unfreeze := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM ledger_control_runs WHERE day = $1`, frozenDay)
	}
	t.Cleanup(unfreeze)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO ledger_control_runs (day, control, passed, variance, detail)
		VALUES ($1, 'trust', false, 1, 'test: the wallet bank is short')`, frozenDay); err != nil {
		t.Fatal(err)
	}
	if n, err := h.RunDuePayouts(t.Context(), runAt.Add(time.Minute)); err != nil || n != 0 {
		t.Errorf("nothing is paid while payouts are frozen: %d %v", n, err)
	}
	unfreeze()
	verifiedTaxProfile(t, w, requestTeacher(t, w, ref))
	if n, err := h.RunDuePayouts(t.Context(), runAt.Add(time.Minute)); err != nil || n < 1 {
		t.Fatalf("the run pays: %d %v", n, err)
	}
	var status, providerRef string
	if err := w.Pool.QueryRow(t.Context(), `SELECT t.status, t.provider_ref FROM command_payout_transfers t
		JOIN command_payout_requests p ON p.id = t.request_id WHERE p.reference = $1`, ref).Scan(&status, &providerRef); err != nil ||
		status != "Completed" || !strings.HasPrefix(providerRef, "sbx_po_") {
		t.Errorf("the transfer went through the provider: %s %s %v", status, providerRef, err)
	}
	if requestStatus(t, w, ref) != "Disbursed" {
		t.Errorf("the payout is disbursed: %s", requestStatus(t, w, ref))
	}
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+"disburse/", nil); code != http.StatusConflict ||
		!strings.Contains(fmt.Sprint(out["detail"]), "Nothing approved") {
		t.Errorf("a run with nothing approved: %d %v", code, out)
	}
}

func TestAFailedTransferIsRetriedLaterEachTimeThenTakenOverByAPerson(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	txn := fmt.Sprintf("TXN-9%06d", time.Now().UnixNano()%1_000_000)
	sample(t, w, `INSERT INTO command_payout_transfers (txn, reference, amount_ugx, method, destination, status, attempts, run_at)
		VALUES ($1, 'PAY-20991231-' || substring($1 FROM 5), 950000, 'MoMo', '+256700001234', 'Retrying', 2, now() + interval '1 hour')`,
		`DELETE FROM command_payout_transfers WHERE txn = $1`, txn)
	code, out := w.Call(admin, http.MethodPost, payoutsPath+"retries/"+txn+"/", nil)
	if code != http.StatusOK || out["attempts"].(float64) != 3 || out["status"] != "Retrying" || out["wait_minutes"].(float64) != 30 {
		t.Fatalf("the third try waits twice as long: %d %v", code, out)
	}
	code, out = w.Call(admin, http.MethodPost, payoutsPath+"retries/"+txn+"/", nil)
	if code != http.StatusOK || out["status"] != "Manual Review" {
		t.Fatalf("after three tries a person takes over: %d %v", code, out)
	}
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+"retries/"+txn+"/", nil); code != http.StatusConflict {
		t.Errorf("retrying one in manual review: %d %v", code, out)
	}
}

func TestAPayoutDisputeMovesThroughReviewToResolution(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := fmt.Sprintf("DS-20991231-%03d", time.Now().UnixNano()%1000)
	sample(t, w, `INSERT INTO command_payout_disputes (reference, issue, status) VALUES ($1, 'Payment not received', 'Open')`,
		`DELETE FROM command_payout_disputes WHERE reference = $1`, ref)
	for _, want := range []string{"Under Review", "Investigating", "Resolved"} {
		code, out := w.Call(admin, http.MethodPost, payoutsPath+"disputes/"+ref+"/advance/", nil)
		if code != http.StatusOK || out["status"] != want {
			t.Fatalf("the dispute moves to %s: %d %v", want, code, out)
		}
	}
	if code, out := w.Call(admin, http.MethodPost, payoutsPath+"disputes/"+ref+"/advance/", nil); code != http.StatusConflict {
		t.Errorf("advancing a resolved dispute: %d %v", code, out)
	}
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, payoutsPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher opening Maple's payouts: %d", code)
	}
}

// failingPayer is a provider whose payouts never go through.
type failingPayer struct{ finance.Sandbox }

func (failingPayer) Payout(context.Context, string, int64, string) (string, error) {
	return "", errors.New("the provider is down")
}

func TestARunWhoseTransferFailsTriesAgainLaterThenStops(t *testing.T) {
	w := testkit.New(t)
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithPayments(map[string]finance.Provider{"mtn_momo": failingPayer{}}))
	txn := fmt.Sprintf("TXN-8%06d", time.Now().UnixNano()%1_000_000)
	now := time.Now()
	sample(t, w, `INSERT INTO command_payout_transfers (txn, reference, amount_ugx, method, destination, status, attempts, run_at)
		VALUES ($1, 'PAY-20991230-' || substring($1 FROM 5), 750000, 'MoMo', '+256700001234', 'Processing', 0, now() - interval '1 minute')`,
		`DELETE FROM command_payout_transfers WHERE txn = $1`, txn)
	state := func() (string, int, time.Time) {
		var status string
		var attempts int
		var at time.Time
		if err := w.Pool.QueryRow(t.Context(), `SELECT status, attempts, run_at FROM command_payout_transfers WHERE txn = $1`, txn).Scan(&status, &attempts, &at); err != nil {
			t.Fatal(err)
		}
		return status, attempts, at
	}
	for i, want := range []struct {
		status   string
		attempts int
		wait     time.Duration
	}{{"Retrying", 1, 15 * time.Minute}, {"Retrying", 2, 30 * time.Minute}, {"Manual Review", 3, 0}} {
		if n, err := h.RunDuePayouts(t.Context(), now); err != nil || n != 0 {
			t.Fatalf("run %d paid %d: %v", i+1, n, err)
		}
		status, attempts, at := state()
		if status != want.status || attempts != want.attempts || at.Sub(now).Round(time.Minute) != want.wait {
			t.Fatalf("after failed try %d: %s, %d tries, next in %v", i+1, status, attempts, at.Sub(now))
		}
		now = at
	}
}

// recordingPayer is a sandbox provider that remembers what each payout sent.
type recordingPayer struct {
	finance.Sandbox
	sent map[string]int64
}

func (r *recordingPayer) Payout(ctx context.Context, destination string, amountMinor int64, currency string) (string, error) {
	r.sent[destination] = amountMinor
	return r.Sandbox.Payout(ctx, destination, amountMinor, currency)
}

// payoutLedger removes the ledger entry a test's payout posted, when the test ends.
func payoutLedger(t *testing.T, w *testkit.World, key string) {
	t.Cleanup(func() { purgePayout(t, w, key) })
}

// purgePayout removes a payout's ledger entry.
func purgePayout(t *testing.T, w *testkit.World, key string) {
	{
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> ''`,
				`DELETE FROM wht_ledgers WHERE entry_key = $1`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`,
				`DELETE FROM journal_entries WHERE idempotency_key = $1`,
			} {
				if _, err := tx.Exec(ctx, q, key); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("remove the payout's ledger entry: %v", err)
		}
	}
}

// A teacher's payout leaves 2120 in Maple's ledger when its transfer goes through; above UGX 1,000,000 the teacher
// is sent the payout less 6% withholding tax, which waits in 2300 for URA.
func TestAPaidPayoutLeavesTheTeachersPayableLessWithholdingTax(t *testing.T) {
	w := testkit.New(t)
	payer := &recordingPayer{sent: map[string]int64{}}
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithPayments(map[string]finance.Provider{"mtn_momo": payer}))
	teacher := w.Person("teacher", "", 0)
	stamp := time.Now().UnixNano() % 1_000_000
	ref, txn, phone := fmt.Sprintf("PO-7%07d", stamp), fmt.Sprintf("TXN-7%06d", stamp), fmt.Sprintf("+2567%08d", stamp)
	sample(t, w, `INSERT INTO command_payout_requests (reference, teacher_id, amount_ugx, method, destination, risk, status)
		VALUES ($1, $2, 1500000, 'MoMo', $3, 'Low', 'Scheduled')`, `DELETE FROM command_payout_requests WHERE reference = $1 AND $2 > 0 AND $3 <> ''`, ref, teacher, phone)
	sample(t, w, `INSERT INTO command_payout_transfers (txn, reference, request_id, amount_ugx, method, destination, status, attempts, run_at)
		VALUES ($1, 'PAY-20991229-' || substring($1 FROM 5), (SELECT id FROM command_payout_requests WHERE reference = $2), 1500000, 'MoMo', $3,
		'Processing', 0, now() - interval '1 minute')`, `DELETE FROM command_payout_transfers WHERE txn = $1 AND $2 <> '' AND $3 <> ''`, txn, ref, phone)
	payoutLedger(t, w, "payout:"+txn)
	if n, err := h.RunDuePayouts(t.Context(), time.Now()); err != nil || payer.sent[phone] != 0 {
		t.Fatalf("a teacher without a verified tax profile waits: %d %v", n, err)
	}
	verifiedTaxProfile(t, w, teacher)
	if n, err := h.RunDuePayouts(t.Context(), time.Now()); err != nil || n < 1 {
		t.Fatalf("the run pays: %d %v", n, err)
	}
	if payer.sent[phone] != 1_410_000 {
		t.Errorf("the teacher is sent %d, want 1,410,000 (1,500,000 less 90,000 withholding)", payer.sent[phone])
	}
	// Each payout's withholding is one row of the WHT ledger, for the month's URA return (phase 27e).
	var tin string
	var gross, base, rate, wht, net int64
	var account string
	if err := w.Pool.QueryRow(t.Context(), `SELECT tin, gross_ugx, base_ugx, rate_bp, wht_ugx, net_ugx, account_code FROM wht_ledgers
		WHERE entry_key = $1`, "payout:"+txn).Scan(&tin, &gross, &base, &rate, &wht, &net, &account); err != nil {
		t.Fatalf("the payout's WHT ledger row: %v", err)
	}
	if tin != "1000000001" || gross != 1_500_000 || base != 1_500_000 || rate != 600 || wht != 90_000 || net != 1_410_000 || account != "2300" {
		t.Errorf("the WHT ledger row: %s %d %d %d %d %d %s", tin, gross, base, rate, wht, net, account)
	}
	lines := map[string]int64{}
	rows, err := w.Pool.Query(t.Context(), `SELECT l.account_code, l.debit_minor - l.credit_minor, COALESCE(l.entity_id, 0)
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE e.idempotency_key = $1`, "payout:"+txn)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var account string
		var net, entity int64
		if err := rows.Scan(&account, &net, &entity); err != nil {
			t.Fatal(err)
		}
		if account == "2120" && entity != teacher {
			t.Errorf("2120 is the teacher's: entity %d", entity)
		}
		lines[account] += net
	}
	if lines["2120"] != 1_500_000 || lines["2300"] != -90_000 || lines["1010"] != -1_410_000 {
		t.Errorf("the payout's entry: %v", lines)
	}
}

// verifiedTaxProfile gives a teacher a resident tax profile verified by someone else, so their payouts can go
// (phase 27d). The profile goes when the teacher does.
func verifiedTaxProfile(t *testing.T, w *testkit.World, teacher int64) {
	t.Helper()
	verifier := w.Person("admin", "", 0)
	t.Cleanup(func() { forgetTaxProfiles(w, teacher) })
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO teacher_tax_profiles (teacher_id, classification, tin, wht_rate_bp, verified_by, verified_at)
		VALUES ($1, 'RESIDENT_INDIVIDUAL', '1000000001', 600, $2, now())
		ON CONFLICT (teacher_id) DO UPDATE SET verified_by = $2, verified_at = now()`, teacher, verifier); err != nil {
		t.Fatal(err)
	}
}

func requestTeacher(t *testing.T, w *testkit.World, ref string) int64 {
	t.Helper()
	var teacher int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT teacher_id FROM command_payout_requests WHERE reference = $1`, ref).Scan(&teacher); err != nil {
		t.Fatal(err)
	}
	return teacher
}
