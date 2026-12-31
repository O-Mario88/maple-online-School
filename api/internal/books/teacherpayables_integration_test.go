package books_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const teacherPayablesPath = "/api/v1/command/teacher-payables/"

func payablesPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, teacherPayablesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("teacher payables: %d %v", code, page)
	}
	return page
}

// payablesTeacher is one teacher's row on the register.
func payablesTeacher(t *testing.T, w *testkit.World, admin, teacher int64) map[string]any {
	t.Helper()
	for _, r := range payablesPage(t, w, admin)["teachers"].([]any) {
		if r := r.(map[string]any); int64(r["id"].(float64)) == teacher {
			return r
		}
	}
	t.Fatalf("teacher %d isn't on the register", teacher)
	return nil
}

// kampalaNow is the time in Uganda, whose days, months and years the books keep.
func kampalaNow() time.Time { return time.Now().In(time.FixedZone("EAT", 3*3600)) }

// yesterdayThisYear is a day ago or, on New Year's Day, the start of the year: this year's figures count it.
func yesterdayThisYear() time.Time {
	now := kampalaNow()
	newYear := time.Date(now.Year(), time.January, 1, 0, 0, 0, 0, now.Location())
	if day := now.AddDate(0, 0, -1); day.After(newYear) {
		return day
	}
	return newYear
}

// payableTeacher is a teacher who earned the amounts given (yesterday), was paid paid, and is paid by method
// (mtn or bank, or none).
func payableTeacher(t *testing.T, w *testkit.World, earned []int64, paid int64, method string) int64 {
	t.Helper()
	teacher := w.Person("teacher", "", 0)
	t.Cleanup(func() { purgeTeacherPayouts(t, w, teacher) })
	verifiedTaxProfile(t, w, teacher)
	ctx := t.Context()
	for _, n := range earned {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status, earned_at)
			VALUES ($1, 'marketplace_class', 'Algebra class', $2, 'completed', $3)`, teacher, n, yesterdayThisYear()); err != nil {
			t.Fatal(err)
		}
	}
	if paid > 0 {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_payout_requests (teacher_id, provider, destination, amount_minor, reference, created_at)
			VALUES ($1, 'mtn', '+256700000009', $2, 'PAY-TEST', $3)`, teacher, paid, yesterdayThisYear()); err != nil {
			t.Fatal(err)
		}
	}
	if method != "" {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_payout_methods (teacher_id, provider, label, account_detail, is_primary)
			VALUES ($1, $2, 'Main', '+256700000009', true)`, teacher, method); err != nil {
			t.Fatal(err)
		}
	}
	return teacher
}

func holdBack(t *testing.T, w *testkit.World, teacher, reserve, dispute int64, hold string) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO teacher_payable_accounts (teacher_id, code, subject, reserve_ugx, dispute_ugx, hold)
		VALUES ($1::bigint, 'TCH-' || lpad($1::bigint::text, 6, '0'), 'Mathematics', $2, $3, $4)
		ON CONFLICT (teacher_id) DO UPDATE SET reserve_ugx = EXCLUDED.reserve_ugx, dispute_ugx = EXCLUDED.dispute_ugx, hold = EXCLUDED.hold`,
		teacher, reserve, dispute, hold); err != nil {
		t.Fatal(err)
	}
}

func payableRow(t *testing.T, page map[string]any, teacher int64) map[string]any {
	t.Helper()
	for _, x := range page["teachers"].([]any) {
		if x := x.(map[string]any); int64(x["id"].(float64)) == teacher {
			return x
		}
	}
	t.Fatalf("teacher %d is not on the register", teacher)
	return nil
}

func payableFigure(page map[string]any, name string) int64 {
	return int64(page["figures"].(map[string]any)[name].(float64))
}

func onTeacher(w *testkit.World, admin, teacher int64, step string, body any) (int, map[string]any) {
	return w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/%s", teacherPayablesPath, teacher, step), body)
}

func payablesForward(t *testing.T, w *testkit.World, rows map[string]int64) {
	t.Helper()
	t.Cleanup(func() {
		for m := range rows {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'teacher-payables' AND measure = $1`, m)
		}
	})
	for m, amount := range rows {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('teacher-payables', $1, 'all', $2)
			ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, m, amount); err != nil {
			t.Fatal(err)
		}
	}
}

func TestTheRegisterKeepsWhatIsOwedApartFromWhatCanBeWithdrawn(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	before := payablesPage(t, w, admin)
	ok := payableTeacher(t, w, []int64{3_000_000, 2_000_000}, 1_000_000, "mtn")
	holdBack(t, w, ok, 200_000, 0, "")
	held := payableTeacher(t, w, []int64{900_000}, 0, "mtn")
	holdBack(t, w, held, 0, 0, "Tax ID (TIN) not on file")
	disputed := payableTeacher(t, w, []int64{800_000}, 0, "")
	holdBack(t, w, disputed, 0, 300_000, "")
	small := payableTeacher(t, w, []int64{40_000}, 0, "mtn")
	page := payablesPage(t, w, admin)

	r := payableRow(t, page, ok)
	if r["earned_ugx"].(float64) != 5_000_000 || r["paid_ugx"].(float64) != 1_000_000 || r["owed_ugx"].(float64) != 4_000_000 ||
		r["awaiting_ugx"].(float64) != 3_800_000 || r["withdrawable_ugx"].(float64) != 3_800_000 || r["status"] != "Eligible" ||
		r["sessions"].(float64) != 2 || r["subject"] != "Mathematics" || r["method"] != "Mobile Money" || !strings.HasPrefix(r["code"].(string), "TCH-") {
		t.Errorf("an eligible teacher: %v", r)
	}
	if r := payableRow(t, page, held); r["status"] != "On Hold" || r["withdrawable_ugx"].(float64) != 0 || r["hold"] != "Tax ID (TIN) not on file" {
		t.Errorf("a teacher on hold: %v", r)
	}
	if r := payableRow(t, page, disputed); r["status"] != "Dispute" || r["awaiting_ugx"].(float64) != 500_000 || r["method"] != "" {
		t.Errorf("a teacher with a dispute: %v", r)
	}
	if r := payableRow(t, page, small); r["status"] != "Below Minimum" {
		t.Errorf("a teacher below the minimum payout: %v", r)
	}
	for name, want := range map[string]int64{
		"earned_ugx": 5_000_000 + 900_000 + 800_000 + 40_000, "paid_ugx": 1_000_000, "awaiting_ugx": 3_800_000 + 900_000 + 500_000 + 40_000,
		"reserve_ugx": 200_000, "dispute_ugx": 300_000, "teachers": 4, "eligible": 1, "pending": 1, "on_hold": 2,
	} {
		if got := payableFigure(page, name) - payableFigure(before, name); got != want {
			t.Errorf("%s rose by %d, want %d", name, got, want)
		}
	}
	if payableFigure(page, "liability_ugx") != payableFigure(page, "awaiting_ugx")+payableFigure(page, "reserve_ugx")+payableFigure(page, "dispute_ugx") {
		t.Errorf("the liability is what is awaiting, reserved and disputed: %v", page["figures"])
	}
	trend := page["trend"].([]any)
	last := trend[len(trend)-1].(map[string]any)
	if len(trend) != 12 || last["month"] != time.Now().In(time.FixedZone("EAT", 3*3600)).Format("2006-01") {
		t.Errorf("the trend is the twelve months to this one: %d, ends %v", len(trend), last["month"])
	}
	if page["min_payout_ugx"].(float64) != 50_000 || page["dual_approval_above_ugx"].(float64) != 2_000_000 || page["reserve_rate"].(float64) != 0.05 {
		t.Errorf("the register's rules: %v %v %v", page["min_payout_ugx"], page["dual_approval_above_ugx"], page["reserve_rate"])
	}
}

func TestTheRegistersFiguresBringTheirPastForward(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	before := payablesPage(t, w, admin)
	payablesForward(t, w, map[string]int64{
		"earned": 3_000_000_000, "paid": 2_000_000_000, "previous:earned": 2_500_000_000, "previous:paid": 1_700_000_000,
		"awaiting": 300_000_000, "reserve": 100_000_000, "dispute": 20_000_000, "teachers": 1000, "eligible": 400, "pending": 30, "on_hold": 10,
		"trend:00:earnings": 360_000_000, "trend:11:payouts": 120_000_000, "trend:00:outstanding": 350_000_000,
	})
	page := payablesPage(t, w, admin)
	for name, want := range map[string]int64{
		"earned_ugx": 3_000_000_000, "paid_ugx": 2_000_000_000, "previous_earned_ugx": 2_500_000_000, "previous_paid_ugx": 1_700_000_000,
		"awaiting_ugx": 300_000_000, "reserve_ugx": 100_000_000, "dispute_ugx": 20_000_000, "liability_ugx": 420_000_000,
		"teachers": 1000, "eligible": 400, "pending": 30, "on_hold": 10,
	} {
		if got := payableFigure(page, name) - payableFigure(before, name); got != want {
			t.Errorf("%s brought forward %d, want %d", name, got, want)
		}
	}
	month := func(p map[string]any, i int, measure string) int64 {
		return int64(p["trend"].([]any)[i].(map[string]any)[measure].(float64))
	}
	if month(page, 11, "earnings_ugx")-month(before, 11, "earnings_ugx") != 360_000_000 ||
		month(page, 0, "payouts_ugx")-month(before, 0, "payouts_ugx") != 120_000_000 ||
		month(page, 11, "outstanding_ugx")-month(before, 11, "outstanding_ugx") != 350_000_000 {
		t.Errorf("the trend's months brought forward: %v", page["trend"])
	}
}

func TestAnEarningHoldsBackItsReserveAndAnAdjustmentNeedsAReason(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	teacher := payableTeacher(t, w, []int64{1_000_000}, 0, "mtn")
	code, out := onTeacher(w, admin, teacher, "earnings/", map[string]any{"amount_ugx": 600_000})
	r, _ := out["teacher"].(map[string]any)
	if code != http.StatusOK || r["earned_ugx"].(float64) != 1_600_000 || r["reserve_ugx"].(float64) != 30_000 || r["sessions"].(float64) != 2 {
		t.Fatalf("an earning: %d %v", code, out)
	}
	if j := fmt.Sprint(out["journal"]); !strings.Contains(j, "5100 Teacher Earnings") || !strings.Contains(j, "2300 Teacher Payables") {
		t.Errorf("an earning's journal: %v", j)
	}
	// Maple's ledger owes the teacher the earning in 2120, against 5120 (earnings recorded by hand).
	if got := ledgerOwes(t, w, teacher); got != [2]int64{600_000, 600_000} {
		t.Errorf("2120 and 5120 after the earning: %v", got)
	}
	if code, out := onTeacher(w, admin, teacher, "adjustments/", map[string]any{"amount_ugx": -100_000, "reason": ""}); code != http.StatusBadRequest {
		t.Errorf("an adjustment without a reason: %d %v", code, out)
	}
	if code, out := onTeacher(w, admin, teacher, "adjustments/", map[string]any{"amount_ugx": -2_000_000, "reason": "Class refunded"}); code != http.StatusBadRequest {
		t.Errorf("an adjustment below what is awaiting: %d %v", code, out)
	}
	code, out = onTeacher(w, admin, teacher, "adjustments/", map[string]any{"amount_ugx": -600_000, "reason": "Class refunded to the parent"})
	if code != http.StatusOK || out["teacher"].(map[string]any)["earned_ugx"].(float64) != 1_000_000 {
		t.Fatalf("an adjustment: %d %v", code, out)
	}
	if got := ledgerOwes(t, w, teacher); got != [2]int64{0, 0} {
		t.Errorf("2120 and 5120 after the adjustment takes it back: %v", got)
	}
	var entries int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM teacher_payable_entries WHERE teacher_id = $1 AND by_user = $2`, teacher, admin).Scan(&entries); err != nil || entries != 3 {
		t.Errorf("the journal's entries (earning, reserve, adjustment): %d %v", entries, err)
	}
}

func TestAPayoutGoesOnlyToATeacherWhoCanWithdraw(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	held := payableTeacher(t, w, []int64{900_000}, 0, "mtn")
	holdBack(t, w, held, 0, 0, "Tax ID (TIN) not on file")
	if code, out := onTeacher(w, admin, held, "payouts/", map[string]any{"amount_ugx": 100_000}); code != http.StatusConflict || !strings.Contains(fmt.Sprint(out["detail"]), "Tax ID") {
		t.Errorf("paying a teacher on hold: %d %v", code, out)
	}
	code, out := onTeacher(w, admin, held, "hold/clear/", nil)
	if code != http.StatusOK || out["teacher"].(map[string]any)["status"] != "Eligible" {
		t.Fatalf("clearing a hold: %d %v", code, out)
	}
	if code, out := onTeacher(w, admin, held, "payouts/", map[string]any{"amount_ugx": 950_000}); code != http.StatusBadRequest {
		t.Errorf("paying more than can be withdrawn: %d %v", code, out)
	}
	code, out = onTeacher(w, admin, held, "payouts/", map[string]any{"amount_ugx": 0})
	if code != http.StatusOK || out["teacher"].(map[string]any)["paid_ugx"].(float64) != 900_000 || out["teacher"].(map[string]any)["owed_ugx"].(float64) != 0 {
		t.Fatalf("paying out everything that can be withdrawn: %d %v", code, out)
	}
	var ref string
	if err := w.Pool.QueryRow(t.Context(), `SELECT reference FROM teacher_payout_requests WHERE teacher_id = $1 AND paid_by = $2`, held, admin).Scan(&ref); err != nil || ref == "" {
		t.Errorf("the payout is recorded with who sent it: %q %v", ref, err)
	}
	// Maple's ledger takes the whole payout out of the teacher's 2120; 6% of it waits in 2300 for URA, below UGX 1M too
	// (Edwin, 12 Dec 2026: no threshold).
	var payable, tax int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT
		COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code = '2120' AND l.entity_id = $2), 0)::bigint,
		COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code = '2300'), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE e.idempotency_key = $1`, "payout:"+ref, held).Scan(&payable, &tax); err != nil ||
		payable != 900_000 || tax != 54_000 {
		t.Errorf("the payout in the ledger: 2120 %d, withholding %d %v", payable, tax, err)
	}
	// The teacher hears their payout was sent, unless they switched payout alerts off (Edwin, 17 Dec 2026).
	if w.Notes(held, "teacher_payout") != 1 {
		t.Errorf("the paid teacher should get a payout note")
	}
	quiet := payableTeacher(t, w, []int64{300_000}, 0, "mtn")
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO teacher_earnings_settings (teacher_id, payout_alerts) VALUES ($1, false)`, quiet); err != nil {
		t.Fatal(err)
	}
	if code, out := onTeacher(w, admin, quiet, "payouts/", map[string]any{"amount_ugx": 0}); code != http.StatusOK {
		t.Fatalf("paying a teacher with alerts off: %d %v", code, out)
	}
	if w.Notes(quiet, "teacher_payout") != 0 {
		t.Errorf("a teacher with payout alerts off got a payout note")
	}
	none := payableTeacher(t, w, []int64{500_000}, 0, "")
	if code, out := onTeacher(w, admin, none, "payouts/", map[string]any{"amount_ugx": 100_000}); code != http.StatusConflict || !strings.Contains(fmt.Sprint(out["detail"]), "payout method") {
		t.Errorf("paying a teacher with no payout method: %d %v", code, out)
	}
}

func TestADisputeHoldsEarningsUntilItIsResolved(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	teacher := payableTeacher(t, w, []int64{1_000_000}, 0, "mtn")
	if code, out := onTeacher(w, admin, teacher, "disputes/", map[string]any{"amount_ugx": 1_200_000}); code != http.StatusBadRequest {
		t.Errorf("a dispute above what is awaiting: %d %v", code, out)
	}
	code, out := onTeacher(w, admin, teacher, "disputes/", map[string]any{"amount_ugx": 400_000})
	if code != http.StatusOK || out["teacher"].(map[string]any)["status"] != "Dispute" || out["teacher"].(map[string]any)["dispute_ugx"].(float64) != 400_000 {
		t.Fatalf("opening a dispute: %d %v", code, out)
	}
	code, out = onTeacher(w, admin, teacher, "disputes/resolve/", map[string]any{"teacher_wins": false})
	r := out["teacher"].(map[string]any)
	if code != http.StatusOK || r["dispute_ugx"].(float64) != 0 || r["earned_ugx"].(float64) != 600_000 {
		t.Fatalf("a dispute decided against the teacher reverses the earnings: %d %v", code, out)
	}
	onTeacher(w, admin, teacher, "disputes/", map[string]any{"amount_ugx": 100_000})
	code, out = onTeacher(w, admin, teacher, "disputes/resolve/", map[string]any{"teacher_wins": true})
	if r := out["teacher"].(map[string]any); code != http.StatusOK || r["dispute_ugx"].(float64) != 0 || r["earned_ugx"].(float64) != 600_000 || r["status"] != "Eligible" {
		t.Fatalf("a dispute decided for the teacher makes it payable again: %d %v", code, out)
	}
	holdBack(t, w, teacher, 50_000, 0, "")
	code, out = onTeacher(w, admin, teacher, "reserve/release/", map[string]any{"amount_ugx": 0})
	if code != http.StatusOK || out["teacher"].(map[string]any)["reserve_ugx"].(float64) != 0 {
		t.Fatalf("releasing the reserve: %d %v", code, out)
	}
}

func TestABatchPaysEveryoneWhoCanWithdrawWithASecondApproverAboveTheLimit(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, second := w.Person("admin", "", 0), w.Person("admin", "", 0)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM teacher_payout_confirmations WHERE requested_by = $1`, admin)
	})
	big := payableTeacher(t, w, []int64{2_500_000}, 0, "mtn")
	bank := payableTeacher(t, w, []int64{700_000}, 0, "bank")
	held := payableTeacher(t, w, []int64{900_000}, 0, "mtn")
	holdBack(t, w, held, 0, 0, "Tax ID (TIN) not on file")
	ref := fmt.Sprintf("PB-2099-%03d", time.Now().UnixNano()%1000)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO teacher_payout_batches (reference, scheduled_on, status, teachers, amount_ugx) VALUES ($1, current_date + 5, 'Scheduled', 3, 4100000)`, ref); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM teacher_payout_batches WHERE reference = $1`, ref)
	})
	ids := []int64{big, bank, held}
	if code, out := w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": ids, "channel": "Mobile Money", "batch": ref}); code != http.StatusBadRequest ||
		!strings.Contains(fmt.Sprint(out["detail"]), "second approver") {
		t.Errorf("a batch above the limit with no second approver: %d %v", code, out)
	}
	var me string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, admin).Scan(&me); err != nil {
		t.Fatal(err)
	}
	if code, out := w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": ids, "channel": "Mobile Money", "batch": ref, "second_approver": me}); code != http.StatusBadRequest {
		t.Errorf("approving a batch twice yourself: %d %v", code, out)
	}
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_officer_titles (user_id, title) VALUES ($1, 'CFO')`, second); err != nil {
		t.Fatal(err)
	}
	page := payablesPage(t, w, admin)
	var names []string
	for _, a := range page["approvers"].([]any) {
		names = append(names, a.(string))
	}
	var other string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name || ' (CFO)' FROM accounts_user WHERE id = $1`, second).Scan(&other); err != nil || !slices.Contains(names, other) || strings.Contains(strings.Join(names, "|"), me) {
		t.Fatalf("the approvers are the other admins, with their titles: %v (want %q, not %q) %v", names, other, me, err)
	}
	// Above the limit the batch waits for the second approver it names (Edwin, 12 Dec 2026; phase 27f): nothing is
	// paid until they confirm it, and nobody else can.
	code, out := w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": ids, "channel": "Mobile Money", "batch": ref, "second_approver": other})
	waiting, _ := out["awaiting"].(map[string]any)
	if code != http.StatusAccepted || waiting == nil || out["paid_teachers"].(float64) != 0 || waiting["total_ugx"].(float64) != 2_500_000 || waiting["second_approver"] != other {
		t.Fatalf("a batch above the limit waits for its second approver: %d %v", code, out)
	}
	if r := payablesTeacher(t, w, admin, big); r["paid_ugx"].(float64) != 0 {
		t.Fatalf("nothing is paid before the second approver confirms: %v", r)
	}
	if code, again := w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": ids, "channel": "Mobile Money", "batch": ref, "second_approver": other}); code != http.StatusConflict {
		t.Errorf("a second request for a batch already waiting: %d %v", code, again)
	}
	confirm := fmt.Sprintf("%spayouts/awaiting/%d/", teacherPayablesPath, int64(waiting["id"].(float64)))
	seen := false
	for _, a := range payablesPage(t, w, second)["awaiting_batches"].([]any) {
		if a := a.(map[string]any); a["id"] == waiting["id"] && a["for_me"] == true && a["total_ugx"].(float64) == 2_500_000 {
			seen = true
		}
	}
	if !seen {
		t.Errorf("the second approver sees the batch waiting for them")
	}
	outsider := w.Person("admin", "", 0)
	for _, who := range []int64{admin, outsider} {
		if code, no := w.Call(who, http.MethodPost, confirm+"confirm/", nil); code != http.StatusForbidden || no["code"] != "not_second_approver" {
			t.Errorf("confirming a batch named for someone else: %d %v", code, no)
		}
	}
	code, out = w.Call(second, http.MethodPost, confirm+"confirm/", nil)
	if code != http.StatusOK || out["paid_teachers"].(float64) != 1 || out["paid_ugx"].(float64) != 2_500_000 || out["skipped"].(float64) != 2 {
		t.Fatalf("a mobile money batch pays only the teachers paid by mobile money who can withdraw: %d %v", code, out)
	}
	if code, twice := w.Call(second, http.MethodPost, confirm+"confirm/", nil); code != http.StatusConflict {
		t.Errorf("confirming a batch twice: %d %v", code, twice)
	}
	var status, approver string
	var approverID int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT status, second_approver, COALESCE(second_approver_id, 0) FROM teacher_payout_batches WHERE reference = $1`, ref).
		Scan(&status, &approver, &approverID); err != nil || status != "Paid" || approver != other || approverID != second {
		t.Errorf("the batch is paid with its second approver: %s %s %d %v", status, approver, approverID, err)
	}
	// Maker-checker in the database (phase 27f): the batch's payer can't also be its second approver.
	if _, err := w.Pool.Exec(t.Context(), `UPDATE teacher_payout_batches SET second_approver_id = approved_by WHERE reference = $1`, ref); err == nil {
		t.Error("the database lets the batch's payer be its second approver")
	}
	if code, out := w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": []int64{bank}, "channel": "Bank Transfer"}); code != http.StatusOK || out["paid_ugx"].(float64) != 700_000 {
		t.Errorf("a bank transfer below the limit: %d %v", code, out)
	}
	// The second approver may turn a batch down instead; it then pays nobody.
	more := payableTeacher(t, w, []int64{2_200_000}, 0, "mtn")
	code, out = w.Call(admin, http.MethodPost, teacherPayablesPath+"payouts/", map[string]any{"teachers": []int64{more}, "channel": "Mobile Money", "second_approver": other})
	if code != http.StatusAccepted {
		t.Fatalf("another batch above the limit: %d %v", code, out)
	}
	reject := fmt.Sprintf("%spayouts/awaiting/%d/reject/", teacherPayablesPath, int64(out["awaiting"].(map[string]any)["id"].(float64)))
	if code, no := w.Call(second, http.MethodPost, reject, nil); code != http.StatusOK || no["paid_teachers"].(float64) != 0 {
		t.Fatalf("the second approver turns the batch down: %d %v", code, no)
	}
	if r := payablesTeacher(t, w, admin, more); r["paid_ugx"].(float64) != 0 {
		t.Errorf("a batch turned down pays nobody: %v", r)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE teacher_payout_confirmations SET second_approver_id = requested_by WHERE requested_by = $1`, admin); err == nil {
		t.Error("the database lets a batch's requester be its second approver")
	}
}

func TestOnlyAdminsSeeTheTeacherPayables(t *testing.T) {
	w, _, _ := payWorld(t)
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, teacherPayablesPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher opening the register: %d", code)
	}
}

// purgeTeacherPayouts removes the ledger entries of a test teacher's payouts.
func purgeTeacherPayouts(t *testing.T, w *testkit.World, teacher int64) {
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1::bigint > 0`,
			`DELETE FROM wht_ledgers WHERE teacher_id = $1::bigint`,
			`CREATE TEMP TABLE purged ON COMMIT DROP AS SELECT DISTINCT e.id FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
				WHERE e.idempotency_key LIKE 'payout:%' AND l.account_code = '2120' AND l.entity_id = $1::bigint`,
			`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM purged) AND $1::bigint > 0`,
			`DELETE FROM journal_entries WHERE id IN (SELECT id FROM purged) AND $1::bigint > 0`,
		} {
			if _, err := tx.Exec(ctx, q, teacher); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Errorf("remove the teacher's payouts from the ledger: %v", err)
	}
}

// ledgerOwes is what Maple's ledger owes a teacher in 2120 and what 5120 holds for their hand-recorded earnings.
func ledgerOwes(t *testing.T, w *testkit.World, teacher int64) [2]int64 {
	t.Helper()
	var out [2]int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT
		COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE l.account_code = '2120' AND l.entity_id = $1), 0)::bigint,
		COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code = '5120'), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE e.source_id = $1::bigint::text
		  AND e.source_type IN ('teacher_earning', 'teacher_adjustment')`, teacher).Scan(&out[0], &out[1]); err != nil {
		t.Fatal(err)
	}
	return out
}

// No money goes to a teacher whose tax profile isn't verified (phase 27d's gate): paying them by hand is refused,
// and paying them resumes once the profile is verified.
func TestATeacherWithoutAVerifiedTaxProfileIsNotPaid(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	teacher := payableTeacher(t, w, []int64{600_000}, 0, "mtn")
	if _, err := w.Pool.Exec(t.Context(), `UPDATE teacher_tax_profiles SET verified_by = NULL, verified_at = NULL WHERE teacher_id = $1`, teacher); err != nil {
		t.Fatal(err)
	}
	code, out := onTeacher(w, admin, teacher, "payouts/", map[string]any{"amount_ugx": 0})
	if code != http.StatusConflict || out["code"] != "tax_profile" {
		t.Fatalf("paying a teacher whose profile waits for verification: %d %v", code, out)
	}
	verifiedTaxProfile(t, w, teacher)
	if code, out := onTeacher(w, admin, teacher, "payouts/", map[string]any{"amount_ugx": 0}); code != http.StatusOK {
		t.Errorf("once verified, the teacher is paid: %d %v", code, out)
	}
}
