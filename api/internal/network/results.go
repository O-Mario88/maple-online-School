package network

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// maxResultYears is the most years of results shown.
const maxResultYears = 5

// YearResult is a school's verified results in an examination one year. The grades are nil when only the rate was sent.
type YearResult struct {
	Year         int  `json:"year"`
	Rate         int  `json:"rate"`
	Candidates   *int `json:"candidates"`
	Distinctions *int `json:"distinctions"`
	Credits      *int `json:"credits"`
	Passes       *int `json:"passes"`
}

// VerifiedResults are each school's latest years of results in the examination, oldest first: those Maple approved
// from the evidence the school sent, and the one on its verified profile, with the grades sent for that same rate.
func VerifiedResults(ctx context.Context, pool *pgxpool.Pool, exam string, schools []int64) (map[int64][]YearResult, error) {
	rows, err := pool.Query(ctx, `
		SELECT school_id, year, rate, candidates, distinctions, credits, passes FROM (
		  SELECT y.*, row_number() OVER (PARTITION BY school_id ORDER BY year DESC) AS nth FROM (
		    SELECT DISTINCT ON (school_id, year) * FROM (
		      SELECT school_id, year::int AS year, pass_rate::int AS rate, candidates, distinctions, credits, passes, 1 AS source, decided_at AS at
		      FROM network_result_submissions WHERE decision = 'approved' AND exam = $1 AND school_id = ANY($2)
		      UNION ALL
		      SELECT p.school_id, p.pass_year::int, p.pass_rate::int, g.candidates, g.distinctions, g.credits, g.passes, 0, p.verified_at
		      FROM network_profiles p
		      LEFT JOIN LATERAL (SELECT candidates, distinctions, credits, passes FROM network_result_submissions s
		        WHERE s.school_id = p.school_id AND s.exam = p.pass_exam AND s.year = p.pass_year AND s.pass_rate = p.pass_rate
		          AND s.decision = 'approved' AND s.candidates IS NOT NULL ORDER BY s.decided_at DESC LIMIT 1) g ON true
		      WHERE p.pass_rate IS NOT NULL AND p.pass_exam = $1 AND p.verified_at IS NOT NULL AND p.school_id = ANY($2)
		    ) x ORDER BY school_id, year, source, at DESC
		  ) y
		) z WHERE nth <= $3 ORDER BY school_id, year`, exam, schools, maxResultYears)
	if err != nil {
		return nil, fmt.Errorf("verified results: %w", err)
	}
	out := map[int64][]YearResult{}
	var school int64
	var y YearResult
	_, err = pgx.ForEachRow(rows, []any{&school, &y.Year, &y.Rate, &y.Candidates, &y.Distinctions, &y.Credits, &y.Passes}, func() error {
		out[school] = append(out[school], y)
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("verified results: %w", err)
	}
	return out, nil
}
