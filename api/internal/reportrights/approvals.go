package reportrights

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// LockClass makes a class's mark changes, approvals and publishing wait for one another until the transaction ends, so
// a mark never slips in behind an approval. A learner's card gathers marks from several classes, so the classes its
// learners are in wait too. The locks are taken in one order, so two people never hold each other up.
func LockClass(ctx context.Context, tx dbgen.DBTX, classes ...int64) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('report-cards:' || c.id, 0)) FROM (
		SELECT id FROM unnest($1::bigint[]) AS asked(id)
		UNION
		SELECT other.enrolled_class_id FROM classes_classenrollment e
		JOIN classes_classenrollment other ON other.student_id = e.student_id AND other.status = 'active'
		JOIN classes_class k ON k.id = other.enrolled_class_id
		JOIN classes_class a ON a.id = e.enrolled_class_id AND a.institution_id = k.institution_id
		WHERE e.enrolled_class_id = ANY($1) AND e.status = 'active'
		ORDER BY 1 OFFSET 0) c`, classes); err != nil {
		return fmt.Errorf("lock the class's reports: %w", err)
	}
	return nil
}

// Change is a change By a person to marks in a class for a term, and the learners it is about.
type Change struct {
	Class, Term, By int64
	Learners        []int64
}

// Reopen takes back the approvals the change was made after: the class's own, and those of any other class the learners
// are in, whose cards carry the mark. The approvals are kept with who took them back. It reports whether there were any.
func Reopen(ctx context.Context, tx dbgen.DBTX, c Change) (bool, error) {
	tag, err := tx.Exec(ctx, `UPDATE school_report_signoffs SET reopened_at = now(), reopened_by = $3
		WHERE term_id = $2 AND reopened_at IS NULL AND (class_id = $1 OR class_id IN (
		  SELECT enrolled_class_id FROM classes_classenrollment WHERE student_id = ANY($4) AND status = 'active'))`, c.Class, c.Term, c.By, c.Learners)
	if err != nil {
		return false, fmt.Errorf("take the approvals back: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}
