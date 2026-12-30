package reportrights

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// LockClass makes a class's mark changes, approvals and publishing wait for one another until the transaction ends, so
// a mark never slips in behind an approval.
func LockClass(ctx context.Context, tx dbgen.DBTX, class int64) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, fmt.Sprintf("report-cards:%d", class)); err != nil {
		return fmt.Errorf("lock the class's reports: %w", err)
	}
	return nil
}

// Reopen takes back the class's approvals for the term because person changed a mark after they were given. The
// approvals are kept with who took them back. It reports whether there were any.
func Reopen(ctx context.Context, tx dbgen.DBTX, class, term, person int64) (bool, error) {
	tag, err := tx.Exec(ctx, `UPDATE school_report_signoffs SET reopened_at = now(), reopened_by = $3
		WHERE class_id = $1 AND term_id = $2 AND reopened_at IS NULL`, class, term, person)
	if err != nil {
		return false, fmt.Errorf("take the approvals back: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}
