// Package yearend issues an independent learner's year-end certificate of completion (Edwin, 23 Dec 2026): once
// every term (or semester) of the curriculum's year has ended and been completed, the year's assessments, assignments
// and projects make each subject's result by the learner's own curriculum.
package yearend

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Term is one term or semester of a curriculum's national calendar; dates are ISO days.
type Term struct {
	Number int    `json:"number"`
	Name   string `json:"name"`
	Starts string `json:"starts"`
	Ends   string `json:"ends"`
}

// TermsFor is the calendar a learner at an education level follows in year, in order.
// A term set for the level replaces the curriculum's own term of that number.
func TermsFor(ctx context.Context, pool *pgxpool.Pool, level int64, year int) ([]Term, error) {
	rows, err := pool.Query(ctx, `
		SELECT DISTINCT ON (c.number) c.number, c.name, to_char(c.starts_on, 'YYYY-MM-DD'), to_char(c.ends_on, 'YYYY-MM-DD')
		FROM curriculum_terms c JOIN curriculum_educationlevel l ON l.track_id = c.track_id AND l.id = $1
		WHERE c.year = $2 AND (c.level_id IS NULL OR c.level_id = $1)
		ORDER BY c.number, c.level_id IS NULL`, level, year)
	if err != nil {
		return nil, fmt.Errorf("the curriculum's terms: %w", err)
	}
	defer rows.Close()
	out := []Term{}
	for rows.Next() {
		var t Term
		if err := rows.Scan(&t.Number, &t.Name, &t.Starts, &t.Ends); err != nil {
			return nil, fmt.Errorf("a curriculum term: %w", err)
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("the curriculum's terms: %w", err)
	}
	return out, nil
}
