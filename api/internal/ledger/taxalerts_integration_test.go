package ledger

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// An obligation due today or overdue and not verified is a P1 for the nightly audit, which freezes payouts until it
// is resolved (the tax alerts spec, section 3); one verified, or not yet due, is not.
func TestAMissedTaxDeadlineIsAP1(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	rollback := errors.New("roll back")
	err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		day := time.Date(3950, time.December, 15, 0, 0, 0, 0, time.UTC)
		if _, err := tx.Exec(ctx, `INSERT INTO tax_obligations (obligation_type, period, statutory_due, effective_due, alert_start, roles, liability_ugx)
			VALUES ('WHT_MONTHLY', '3950-12', $1::date + 31, $1::date + 31, $1::date + 1, '{ACCOUNTANT}', 10)`, day); err != nil {
			return err
		}
		if found, err := taxDeadlineFindings(ctx, tx, day); err != nil || len(found) != 0 {
			t.Errorf("an obligation not yet due: %v %v", found, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO tax_obligations (obligation_type, period, statutory_due, effective_due, alert_start, roles, liability_ugx)
			VALUES ('WHT_MONTHLY', '3950-11', $1, $1, $1::date - 30, '{ACCOUNTANT}', 70000)`, day); err != nil {
			return err
		}
		found, err := taxDeadlineFindings(ctx, tx, day)
		if err != nil || len(found) != 1 || found[0].Severity != SeverityP1 || found[0].Variance != 70000 {
			t.Errorf("an obligation due today: %+v %v", found, err)
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
}
