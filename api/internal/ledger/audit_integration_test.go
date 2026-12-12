package ledger

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func (b book) audit(day int) AuditRun {
	b.t.Helper()
	var run AuditRun
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		run, err = RunDailyAudit(context.Background(), tx, b.month.AddDate(0, 0, day), Controls{}, b.prefix)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return run
}

func ruleOf(run AuditRun, rule string) *AuditException {
	for i := range run.Exceptions {
		if run.Exceptions[i].Rule == rule {
			return &run.Exceptions[i]
		}
	}
	return nil
}

// The daily audit (Edwin's audit spec, 12 Dec 2026, Tier 1) records a run and its exceptions. A P1 blocker freezes
// payouts until someone resolves it with a note, the same open problem is never raised twice, and an exception can't
// be changed except by resolving it.
func TestTheDailyAuditRaisesBlockersUntilResolved(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	admin := b.w.Person("admin", "", 0)
	teacher := &Entity{Kind: EntityTeacher, ID: 1}
	parent := &Entity{Kind: EntityParent, ID: 1}
	leaks := []Entry{
		// A school's (BYOS) money reaching a teacher's payable.
		{Key: "byos-leak", Stream: B2BInstitutional, Lines: []Line{{Account: OperatingBank, Debit: 50_000}, {Account: TeacherPayable, Credit: 50_000, Entity: teacher}}},
		// Study Credits paying for tutoring, outside the closed loop.
		{Key: "wallet-leak", Stream: WalletTreasury, Lines: []Line{{Account: WalletLiability, Debit: 10_000, Entity: parent}, {Account: TutoringEscrow, Credit: 10_000}}},
	}
	for _, e := range leaks {
		if _, err := b.post(e); err != nil {
			t.Fatalf("post %s: %v", e.Key, err)
		}
	}

	run := b.audit(1)
	if run.Status != AuditFailedP1 || !sha256Hex.MatchString(run.HeadHash) {
		t.Fatalf("a run with blockers fails and records the chain head: %+v", run)
	}
	byos, loop := ruleOf(run, RuleBYOSFence), ruleOf(run, RuleClosedLoop)
	if byos == nil || byos.Severity != SeverityP1 || byos.Variance != 50_000 {
		t.Fatalf("the BYOS fence: %+v", byos)
	}
	if loop == nil || loop.Severity != SeverityP1 || loop.Variance != 10_000 {
		t.Fatalf("the closed-loop fence: %+v", loop)
	}
	if ruleOf(run, RuleTrialBalance) != nil {
		t.Error("the trial balance balances")
	}

	frozen := func() bool {
		var f bool
		if err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) (err error) { f, err = PayoutsFrozen(ctx, tx); return }); err != nil {
			t.Fatal(err)
		}
		return f
	}
	if !frozen() {
		t.Error("an open P1 freezes payouts")
	}

	if again := b.audit(2); ruleOf(again, RuleBYOSFence) != nil {
		t.Error("a problem still open isn't raised again")
	}

	resolve := func(id int64, note string) error {
		return pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error { return ResolveException(ctx, tx, id, admin, note) })
	}
	if err := resolve(byos.ID, "  "); !errors.Is(err, ErrResolutionNote) {
		t.Errorf("a resolution needs a note: %v", err)
	}
	for _, x := range []*AuditException{byos, loop} {
		if err := resolve(x.ID, "Reversed and reposted to the school's own books"); err != nil {
			t.Fatal(err)
		}
	}
	if err := resolve(byos.ID, "again"); !errors.Is(err, ErrAlreadyResolved) {
		t.Errorf("an exception is resolved once: %v", err)
	}
	if _, err := b.pool.Exec(ctx, `UPDATE audit_exceptions SET variance_ugx = 0 WHERE id = $1`, byos.ID); err == nil {
		t.Error("an exception never changes after it is raised")
	}

	// The problem is still in the ledger, so the next day's run raises it again.
	if next := b.audit(3); ruleOf(next, RuleBYOSFence) == nil {
		t.Error("a resolved problem that persists is raised again the next day")
	}
}

// The rest of Tier 1 (Edwin's audit spec, 12 Dec 2026; phase 27i) looks at what happened since the last run: a paid
// subscription the ledger never recorded (P1), an App Store payout without its FX difference, a second payout of the
// same amount to one teacher within 7 days, a journal someone posted out of hours, an expense over twice its
// category's 3-month average and a paid voucher of UGX 500,000 or more without its receipt (all P2).
func TestTheDailyAuditLooksForUnrecordedRevenueAndAnomalies(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	admin := b.w.Person("admin", "", 0)
	day := b.month.AddDate(0, 0, 6)
	tag := b.prefix[5:13]
	t.Cleanup(func() {
		_, _ = b.pool.Exec(ctx, `DELETE FROM maple_payments WHERE gateway = $1`, "gw-"+tag)
		_, _ = b.pool.Exec(ctx, `DELETE FROM maple_expenses WHERE vendor = $1`, "Vendor "+tag)
	})
	saved := businessHours
	t.Cleanup(func() { businessHours = saved })

	teacher := &Entity{Kind: EntityTeacher, ID: 1}
	payout := func(key string, date time.Time) Entry {
		return Entry{Key: key, Stream: Settlement, Date: date, SourceType: "teacher_payout",
			Lines: []Line{{Account: TeacherPayable, Debit: 100_000, Entity: teacher}, {Account: OperatingBank, Credit: 100_000}}}
	}
	usd := func(rate int64) *Foreign { return &Foreign{Currency: "USD", AmountMinor: 10_000, RateMicros: rate} }
	for _, e := range []Entry{
		payout("payout-1", b.month.AddDate(0, 0, 2)),
		payout("payout-2", day),
		{Key: "manual", Stream: Settlement, Date: day, Description: "Manual journal", PostedBy: &admin,
			Lines: []Line{{Account: OperatingBank, Debit: 5_000}, {Account: OpeningBalances, Credit: 5_000}}},
		// $100 booked at 3,700 and received at 3,800: one payout books its UGX 10,000 gain, the other doesn't.
		{Key: "apple-ok", Stream: Settlement, Date: day, Lines: []Line{{Account: USDBank, Debit: 380_000, Foreign: usd(3_800_000_000)},
			{Account: AppleReceivable, Credit: 370_000, Foreign: usd(3_700_000_000)}, {Account: RealizedFX, Credit: 10_000}}},
		{Key: "apple-no-fx", Stream: Settlement, Date: day, Lines: []Line{{Account: USDBank, Debit: 370_000, Foreign: usd(3_800_000_000)},
			{Account: AppleReceivable, Credit: 370_000, Foreign: usd(3_700_000_000)}}},
	} {
		if _, err := b.post(e); err != nil {
			t.Fatalf("post %s: %v", e.Key, err)
		}
	}
	eat := time.FixedZone("EAT", 3*60*60)
	noon := time.Date(day.Year(), day.Month(), day.Day(), 12, 0, 0, 0, eat)
	if _, err := b.pool.Exec(ctx, `INSERT INTO maple_payments (reference, at, customer, customer_kind, type, provider, gateway, gateway_ref, amount_ugx, status)
		VALUES ($1, $2, 'Test learner', 'Learner', 'Subscription', 'Card', $3, $4, 50000, 'Successful')`, "TST-"+tag, noon, "gw-"+tag, "ref-"+tag); err != nil {
		t.Fatal(err)
	}
	expense := func(n int, on time.Time, category string, amount int64, status string) {
		t.Helper()
		var id int64
		if err := b.pool.QueryRow(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, status)
			VALUES ($1, $2, 'Test bill', $3, $4, 'Ops', $5, $2, $6) RETURNING id`, fmt.Sprintf("EXP-%d-%06d", on.Year()%10000, 900000+n), on, category,
			"Vendor "+tag, amount, status).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if status == "paid" {
			if _, err := b.pool.Exec(ctx, `INSERT INTO maple_expense_steps (expense_id, by_name, action, at) VALUES ($1, 'Test', 'paid', $2)`,
				id, time.Date(on.Year(), on.Month(), on.Day(), 12, 0, 0, 0, eat)); err != nil {
				t.Fatal(err)
			}
		}
	}
	for i, ago := range []int{10, 30, 50} {
		expense(i, day.AddDate(0, 0, -ago), "Cloud & Infra", 100_000, "approved")
	}
	expense(3, day, "Cloud & Infra", 250_000, "approved")
	expense(4, day, "Admin & Operations", 600_000, "paid")

	// Open all week, the manual journal is in hours.
	businessHours = officeHours{open: 0, close: 24, weekends: true}
	run := b.audit(7)
	if run.Status != AuditFailedP1 {
		t.Errorf("an unrecorded payment is a blocker: %s", run.Status)
	}
	for rule, want := range map[string]struct {
		severity string
		variance int64
	}{
		RuleRevenueSync:     {SeverityP1, 50_000},
		RuleAppleFX:         {SeverityP2, 10_000},
		RuleDuplicatePayout: {SeverityP2, 100_000},
		RuleExpenseSpike:    {SeverityP2, 250_000},
		RuleUnreceipted:     {SeverityP2, 600_000},
	} {
		x := ruleOf(run, rule)
		if x == nil || x.Severity != want.severity || x.Variance != want.variance {
			t.Errorf("%s: want %v, got %+v", rule, want, x)
		}
	}
	if ruleOf(run, RuleOffHours) != nil {
		t.Error("a journal posted in business hours")
	}
	// The next day's run looks only at the day since: nothing new.
	for _, x := range run.Exceptions {
		if err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error { return ResolveException(ctx, tx, x.ID, admin, "Looked into it") }); err != nil {
			t.Fatal(err)
		}
	}
	// A journal posted by hand when the office is closed.
	if _, err := b.post(Entry{Key: "manual-2", Stream: Settlement, Date: day.AddDate(0, 0, 1), PostedBy: &admin,
		Lines: []Line{{Account: OperatingBank, Debit: 7_000}, {Account: OpeningBalances, Credit: 7_000}}}); err != nil {
		t.Fatal(err)
	}
	businessHours = officeHours{open: 0, close: 0}
	next := b.audit(8)
	if ruleOf(next, RuleRevenueSync) != nil || ruleOf(next, RuleDuplicatePayout) != nil || ruleOf(next, RuleExpenseSpike) != nil {
		t.Errorf("yesterday's findings aren't raised again: %+v", next.Exceptions)
	}
	if x := ruleOf(next, RuleOffHours); x == nil || x.Severity != SeverityP2 || x.Variance != 7_000 {
		t.Errorf("a journal posted out of hours: %+v", x)
	}
}
