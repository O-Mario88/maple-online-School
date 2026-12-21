package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// The sample centres' pass rates over the years (Edwin's mockup 03): each year is a result the school sent with its
// evidence and Maple approved, so Discover Exam Centres works its trend out from records.

// sampleCentreResults says where the centres' yearly rates start and which file each sent as evidence.
type sampleCentreResults struct {
	FirstYear int `json:"firstYear"`
	Evidence  struct {
		Path string `json:"$asset"`
	} `json:"evidence"`
}

type sampleYearResult struct {
	Year, Rate int
}

// years are a centre's rates with the year of each.
func (r sampleCentreResults) years(rates []int) ([]sampleYearResult, error) {
	if len(rates) == 0 {
		return nil, nil
	}
	if r.FirstYear == 0 || r.Evidence.Path == "" {
		return nil, errors.New("the sample's results name no first year or evidence")
	}
	out := make([]sampleYearResult, len(rates))
	for i, rate := range rates {
		if rate < 0 || rate > 100 {
			return nil, fmt.Errorf("%d%% is not a pass rate", rate)
		}
		out[i] = sampleYearResult{Year: r.FirstYear + i, Rate: rate}
	}
	return out, nil
}

// storeCentreResults keeps each year once: a year already approved for the school stays as it is, with today's rate.
func storeCentreResults(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot, exam string, c sampleExamCentre, r sampleCentreResults, admin int64) error {
	years, err := r.years(c.Rates)
	if err != nil || len(years) == 0 {
		return err
	}
	file, err := storeUpload(ctx, tx, blobs, appRoot, admin, r.Evidence.Path, "")
	if err != nil {
		return fmt.Errorf("the evidence of its results: %w", err)
	}
	for _, y := range years {
		tag, err := tx.Exec(ctx, `UPDATE network_result_submissions SET pass_rate = $4
			WHERE school_id = (SELECT school_id FROM network_profiles WHERE slug = $1) AND exam = $2 AND year = $3 AND decision = 'approved'`,
			c.Slug, exam, y.Year, y.Rate)
		if err != nil {
			return fmt.Errorf("its %d results: %w", y.Year, err)
		}
		if tag.RowsAffected() > 0 {
			continue
		}
		// Sent in the February after the examinations, when the board releases them, and approved a week later.
		if _, err := tx.Exec(ctx, `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, submitted_at,
			  decision, decided_by, decided_at)
			SELECT school_id, $2, $3::int, $4, $5, $6, make_timestamptz($3::int + 1, 2, 12, 9, 0, 0, 'Africa/Kampala'),
			  'approved', $7, make_timestamptz($3::int + 1, 2, 19, 11, 0, 0, 'Africa/Kampala')
			FROM network_profiles WHERE slug = $1`,
			c.Slug, exam, y.Year, y.Rate, fmt.Sprintf("UNEB %s %d", exam, y.Year), file, admin); err != nil {
			return fmt.Errorf("its %d results: %w", y.Year, err)
		}
	}
	return nil
}
