package ledger

import (
	"context"
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5"
)

// forgetBroughtForward removes a teacher's brought-forward entry and the records the test gave them.
func (b book) forgetBroughtForward(teacher int64) {
	b.t.Cleanup(func() {
		ctx := context.Background()
		_ = pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			key := fmt.Sprintf(broughtForwardKey, teacher)
			_, _ = tx.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacher)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`, key)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE idempotency_key = $1`, key)
			_, _ = tx.Exec(ctx, `DELETE FROM teacher_payout_requests WHERE teacher_id = $1`, teacher)
			_, _ = tx.Exec(ctx, `DELETE FROM teacher_payable_entries WHERE teacher_id = $1`, teacher)
			return nil
		})
	})
}

func (b book) bringForward(teacher int64) Posted {
	b.t.Helper()
	var out Posted
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = BringTeacherForward(context.Background(), tx, teacher, b.month.AddDate(0, 0, 2))
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return out
}

func (b book) teacherOwed(teacher int64) int64 {
	b.t.Helper()
	var n int64
	if err := b.pool.QueryRow(context.Background(), `SELECT COALESCE(sum(credit_minor - debit_minor), 0)::bigint FROM journal_lines
		WHERE account_code = '2120' AND entity_type = 'teacher' AND entity_id = $1`, teacher).Scan(&n); err != nil {
		b.t.Fatal(err)
	}
	return n
}

func (b book) earningRecords(teacher int64) int {
	b.t.Helper()
	var n int
	if err := b.pool.QueryRow(context.Background(), `SELECT count(*) FROM teacher_earning_records WHERE teacher_id = $1`, teacher).Scan(&n); err != nil {
		b.t.Fatal(err)
	}
	return n
}

// What a teacher earned before Maple's ledger, less what was paid out of it and with Maple Command's adjustments,
// is carried into their 2120 once, against 3000 Opening Balances, without adding to their earnings page.
func TestATeachersEarningsFromBeforeTheLedgerAreBroughtForwardOnce(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	teacher := b.w.Person("teacher", "", 0)
	b.forgetBroughtForward(teacher)
	for _, q := range []string{
		`INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status) VALUES ($1, 'marketplace_class', 'Before the ledger', 100000, 'completed')`,
		`INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status) VALUES ($1, 'marketplace_class', 'Still in escrow', 40000, 'in_escrow')`,
		`INSERT INTO teacher_payout_requests (teacher_id, provider, destination, amount_minor, status, reference) VALUES ($1::bigint, 'mtn', '+256700000000', 30000, 'completed', 'old-' || $1::bigint::text)`,
		`INSERT INTO teacher_payout_requests (teacher_id, provider, destination, amount_minor, status, reference) VALUES ($1::bigint, 'mtn', '+256700000000', 10000, 'requested', 'wait-' || $1::bigint::text)`,
		`INSERT INTO teacher_payable_entries (teacher_id, kind, amount_ugx, earned_ugx, debit_account, credit_account, reason) VALUES ($1, 'adjustment', 5000, 5000, 'x', 'y', 'Bonus')`,
	} {
		if _, err := b.pool.Exec(ctx, q, teacher); err != nil {
			t.Fatal(err)
		}
	}
	records := b.earningRecords(teacher)
	first := b.bringForward(teacher)
	if !first.Created || b.teacherOwed(teacher) != 75_000 {
		t.Errorf("2120 holds the completed 100,000, plus the 5,000 adjustment, less the 30,000 paid: %d (%+v)", b.teacherOwed(teacher), first)
	}
	if b.earningRecords(teacher) != records {
		t.Error("bringing earnings forward adds nothing to the teacher's earnings page")
	}
	if again := b.bringForward(teacher); again.Created || b.teacherOwed(teacher) != 75_000 {
		t.Errorf("a second run changes nothing: %+v, %d", again, b.teacherOwed(teacher))
	}

	// A teacher whose records already match the ledger has nothing to bring forward.
	other := b.w.Person("teacher", "", 0)
	b.forgetBroughtForward(other)
	if got := b.bringForward(other); got.Created || got.ID != 0 {
		t.Errorf("nothing to bring forward: %+v", got)
	}
}
