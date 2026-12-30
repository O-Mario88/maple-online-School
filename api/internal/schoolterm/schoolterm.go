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
