package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The fiscal year's close (the audit and tax spec, Tier 3; phase 27k). A year-end adjustment approved by a second
// admin posts dated the year's last day into the closed June; the year's corporate and deferred tax are then trued
// up to it. Once the year is AUDITED_LOCKED the database refuses anything dated in it.

const AccruedExpenses = "2400"

var (
	// ErrNotYearEnd is a year-end adjustment not dated a fiscal year's last day, 30 June.
	ErrNotYearEnd = errors.New("a year-end adjustment is dated the fiscal year's last day, 30 June")
	// ErrYearLocked is an adjustment to a fiscal year audited and locked.
	ErrYearLocked = errors.New("the fiscal year is audited and locked")
)

// FiscalYearEnd is the last day, 30 June, of the fiscal year holding day.
func FiscalYearEnd(day time.Time) time.Time { return fiscalStart(day).AddDate(1, 0, -1) }

// PostYearEndAdjustment posts e, dated a fiscal year's last day, even though June has closed.
func PostYearEndAdjustment(ctx context.Context, tx pgx.Tx, e Entry) (Posted, error) {
	if !e.Date.Equal(FiscalYearEnd(e.Date)) {
		return Posted{}, ErrNotYearEnd
	}
	var locked bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM fiscal_years WHERE year_start = $1 AND status = 'AUDITED_LOCKED')`,
		fiscalStart(e.Date)).Scan(&locked); err != nil {
		return Posted{}, fmt.Errorf("the fiscal year's lock: %w", err)
	}
	if locked {
		return Posted{}, ErrYearLocked
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('maple.year_end_adjustment', 'on', true)`); err != nil {
		return Posted{}, err
	}
	posted, err := Post(ctx, tx, e)
	if _, rerr := tx.Exec(ctx, `SELECT set_config('maple.year_end_adjustment', 'off', true)`); err == nil && rerr != nil {
		return posted, rerr
	}
	return posted, err
}
