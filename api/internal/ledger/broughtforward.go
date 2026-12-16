package ledger

// Phase 23f: a teacher can withdraw only what 2120 holds for them, so 2120 must hold everything Maple owes them.
// What their records said they were owed before the ledger (completed earnings and Maple Command's adjustments,
// less what was already paid out, with what teacher_brought_forward holds from before the records) is brought forward once, against 3000 Opening Balances. The difference is worked
// out against what 2120 already holds, so earnings and payouts the ledger posted count once.

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const broughtForwardKey = "brought-forward:teacher:%d"

// owedOutsideLedger is what a teacher's records say they are owed that 2120 doesn't hold yet. Withdrawals still
// waiting aren't taken off: their payout takes them out of 2120 when the money goes.
func owedOutsideLedger(ctx context.Context, tx pgx.Tx, teacher int64) (int64, error) {
	var n int64
	err := tx.QueryRow(ctx, `SELECT
		(SELECT COALESCE(sum(amount_minor), 0) FROM teacher_earning_records WHERE teacher_id = $1 AND status = 'completed')
		+ (SELECT COALESCE(sum(earned_ugx), 0) FROM teacher_payable_entries WHERE teacher_id = $1)
		+ (SELECT COALESCE(sum(earned_minor - paid_out_minor), 0) FROM teacher_earnings_brought_forward WHERE teacher_id = $1)
		- (SELECT COALESCE(sum(amount_minor), 0) FROM teacher_payout_requests WHERE teacher_id = $1 AND status = 'completed')
		- (SELECT COALESCE(sum(credit_minor - debit_minor), 0) FROM journal_lines
		   WHERE account_code = $2 AND entity_type = 'teacher' AND entity_id = $1)`, teacher, TeacherPayable).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("what teacher %d is owed outside the ledger: %w", teacher, err)
	}
	return n, nil
}

// BringTeacherForward posts, once, what a teacher was owed before the ledger into their 2120. A teacher with
// nothing outside the ledger gets no entry; a second run changes nothing.
func BringTeacherForward(ctx context.Context, tx pgx.Tx, teacher int64, date time.Time) (Posted, error) {
	key := fmt.Sprintf(broughtForwardKey, teacher)
	if id, ok, err := byKey(ctx, tx, key); err != nil || ok {
		return Posted{ID: id}, err
	}
	owed, err := owedOutsideLedger(ctx, tx, teacher)
	if err != nil || owed == 0 {
		return Posted{}, err
	}
	who := &Entity{Kind: EntityTeacher, ID: teacher}
	payable, opening := Line{Account: TeacherPayable, Credit: owed, Entity: who}, Line{Account: OpeningBalances, Debit: owed}
	if owed < 0 {
		payable, opening = Line{Account: TeacherPayable, Debit: -owed, Entity: who}, Line{Account: OpeningBalances, Credit: -owed}
	}
	return Post(ctx, tx, Entry{Key: key, Stream: Settlement, Date: date, Description: "Earnings brought forward from before the ledger",
		SourceType: "teacher_brought_forward", SourceID: fmt.Sprint(teacher), Lines: []Line{opening, payable}})
}

// BringTeachersForward brings forward every teacher with earnings, payouts or adjustments recorded, and answers
// how many entries it posted.
func BringTeachersForward(ctx context.Context, tx pgx.Tx, date time.Time) (int, error) {
	rows, err := tx.Query(ctx, `SELECT teacher_id FROM teacher_earning_records
		UNION SELECT teacher_id FROM teacher_payout_requests UNION SELECT teacher_id FROM teacher_payable_entries`)
	if err != nil {
		return 0, fmt.Errorf("teachers with records: %w", err)
	}
	teachers, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return 0, fmt.Errorf("teachers with records: %w", err)
	}
	posted := 0
	for _, id := range teachers {
		p, err := BringTeacherForward(ctx, tx, id, date)
		if err != nil {
			return posted, err
		}
		if p.Created {
			posted++
		}
	}
	return posted, nil
}

// Querier runs one query: a pool or a transaction.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// TeacherWithdrawable is what 2120 holds for a teacher less the withdrawals still waiting to be paid.
func TeacherWithdrawable(ctx context.Context, db Querier, teacher int64) (int64, error) {
	var n int64
	err := db.QueryRow(ctx, `SELECT
		(SELECT COALESCE(sum(credit_minor - debit_minor), 0) FROM journal_lines
		 WHERE account_code = $2 AND entity_type = 'teacher' AND entity_id = $1)
		- (SELECT COALESCE(sum(amount_minor), 0) FROM teacher_payout_requests WHERE teacher_id = $1 AND status IN ('requested', 'processing'))`,
		teacher, TeacherPayable).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("what 2120 holds for teacher %d: %w", teacher, err)
	}
	return max(0, n), nil
}
