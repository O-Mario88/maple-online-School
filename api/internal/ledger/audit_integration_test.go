package ledger

import (
	"context"
	"errors"
	"testing"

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
