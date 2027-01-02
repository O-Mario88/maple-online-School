// Package schoolterm is what a school's terms ask of everything that writes in one: a closed term keeps its marks,
// registers and remarks as they are, and no two terms cover the same day (audit A70).
package schoolterm

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Closed is a term that takes no more changes.
type Closed struct{ Name string }

func (c Closed) Error() string {
	return c.Name + " is closed, so its marks, registers and remarks can't be changed."
}

// Open is nil while the term takes changes, else Closed. It holds the term as it is until the transaction ends, so a
// term is never closed in the middle of a change to it.
func Open(ctx context.Context, q *dbgen.Queries, term int64) error {
	t, err := q.HoldTerm(ctx, term)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // not a term: whoever asks says so themselves
	}
	if err != nil {
		return fmt.Errorf("is the term open: %w", err)
	}
	if t.Closed {
		return Closed{Name: t.Name}
	}
	return nil
}

// OpenFor is Open for marks in a subject, except that a closed term still takes one nobody entered for a learner whose
// move to the next class waits on it: the school decides that only once the year's terms are closed.
func OpenFor(ctx context.Context, tx dbgen.DBTX, term, subject int64, learners []int64) error {
	err := Open(ctx, dbgen.New(tx), term)
	var closed Closed
	if !errors.As(err, &closed) {
		return err
	}
	var awaited bool
	if err := tx.QueryRow(ctx, `SELECT COALESCE(bool_and(
		    NOT EXISTS (SELECT 1 FROM grading_subjectgrade g LEFT JOIN classes_class c ON c.id = g.assigned_class_id
		      LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		      WHERE g.student_id = l.id AND g.term_id = $1 AND COALESCE(g.subject_id, o.subject_id) = $2)
		    AND EXISTS (SELECT 1 FROM promotion_decisions d JOIN promotion_reviews r ON r.id = d.review_id
		      JOIN scheduling_academicterm t ON t.id = $1 AND t.academic_year_id = r.year_id
		      WHERE d.learner_id = l.id AND COALESCE(d.decided, d.recommended) IN ('insufficient', 'remedial', 'academic_review')
		        AND NOT EXISTS (SELECT 1 FROM learner_year_moves m WHERE m.learner_id = l.id AND m.year_id = r.year_id))), false)
		FROM unnest($3::bigint[]) AS l(id)`, term, subject, learners).Scan(&awaited); err != nil {
		return fmt.Errorf("marks a promotion waits on: %w", err)
	}
	if awaited {
		return nil
	}
	return closed
}

// Refused writes the answer for a change a closed term turned down, and says whether err was one.
func Refused(w http.ResponseWriter, err error) bool {
	var c Closed
	if !errors.As(err, &c) {
		return false
	}
	httpx.WriteError(w, http.StatusConflict, "term_closed", c.Error())
	return true
}

// Overlap is the school's term that shares a day with these dates, apart from term id itself; "" when none does.
func Overlap(ctx context.Context, tx dbgen.DBTX, school, id int64, start, end time.Time) (string, error) {
	var name string
	err := tx.QueryRow(ctx, `SELECT name FROM scheduling_academicterm
		WHERE institution_id = $1 AND id <> $2 AND start_date <= $4 AND end_date >= $3 ORDER BY start_date, id LIMIT 1`, school, id, start, end).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("terms on the same days: %w", err)
	}
	return name, nil
}
