package ledger

// A corporate tax holiday (the audit and tax spec, section 3 Tier 2; Edwin, 13 Dec 2026): the fiscal year's tax is
// 0% only when URA's written confirmation is recorded and verified by an admin other than its recorder. Until it is
// verified the provision taxes the year at 30%; once verified, the next month's provision takes the year's tax back
// out of 2310. A year that is audited and locked can't be given one.

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	ErrTaxHoliday         = errors.New("a tax holiday needs the fiscal year, URA's reference, where the letter is kept and its SHA-256")
	ErrTaxHolidayRecorded = errors.New("that year's tax holiday letter is already recorded")
	ErrTaxHolidayNone     = errors.New("no tax holiday letter is recorded for that year")
	ErrTaxHolidayOwn      = errors.New("the admin who recorded the letter can't verify it")
	ErrTaxHolidayVerified = errors.New("that year's tax holiday is already verified")
	ErrTaxHolidayLocked   = errors.New("that year is audited and locked")

	sha256Pattern = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

const (
	minHolidayRef = 3
	maxHolidayRef = 80
)

// TaxHoliday is URA's written confirmation that a fiscal year is free of corporate tax, and who checked it.
type TaxHoliday struct {
	FiscalYear   string     `json:"fiscal_year"`
	Reference    string     `json:"reference"`
	LetterURI    string     `json:"letter_uri"`
	LetterSHA256 string     `json:"letter_sha256"`
	RecordedBy   int64      `json:"recorded_by"`
	RecordedAt   time.Time  `json:"recorded_at"`
	VerifiedBy   *int64     `json:"verified_by"`
	VerifiedAt   *time.Time `json:"verified_at"`
}

// RecordTaxHoliday records URA's letter for a fiscal year, once.
func RecordTaxHoliday(ctx context.Context, tx pgx.Tx, h TaxHoliday) error {
	h.Reference, h.LetterURI, h.LetterSHA256 = strings.TrimSpace(h.Reference), strings.TrimSpace(h.LetterURI), strings.ToLower(strings.TrimSpace(h.LetterSHA256))
	start, ok := FiscalYearStart(h.FiscalYear)
	if !ok || len(h.Reference) < minHolidayRef || len(h.Reference) > maxHolidayRef || h.LetterURI == "" ||
		len(h.LetterURI) > maxEvidenceURI || !sha256Pattern.MatchString(h.LetterSHA256) || h.RecordedBy == 0 {
		return ErrTaxHoliday
	}
	var locked bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM fiscal_years WHERE year_start = $1 AND status = 'AUDITED_LOCKED')`, start).Scan(&locked); err != nil {
		return fmt.Errorf("the year's lock: %w", err)
	}
	if locked {
		return ErrTaxHolidayLocked
	}
	tag, err := tx.Exec(ctx, `INSERT INTO cit_tax_holidays (fiscal_year, reference, letter_uri, letter_sha256, recorded_by)
		VALUES ($1, $2, $3, $4, $5) ON CONFLICT (fiscal_year) DO NOTHING`, h.FiscalYear, h.Reference, h.LetterURI, h.LetterSHA256, h.RecordedBy)
	if err != nil {
		return fmt.Errorf("record the tax holiday: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrTaxHolidayRecorded
	}
	return nil
}

// VerifyTaxHoliday marks a year's letter checked by by, who must not be its recorder.
func VerifyTaxHoliday(ctx context.Context, tx pgx.Tx, fy string, by int64) error {
	h, err := TaxHolidayOf(ctx, tx, fy)
	switch {
	case err != nil:
		return err
	case h == nil:
		return ErrTaxHolidayNone
	case h.VerifiedBy != nil:
		return ErrTaxHolidayVerified
	case h.RecordedBy == by:
		return ErrTaxHolidayOwn
	}
	if _, err := tx.Exec(ctx, `UPDATE cit_tax_holidays SET verified_by = $2, verified_at = now() WHERE fiscal_year = $1 AND verified_by IS NULL`, fy, by); err != nil {
		return fmt.Errorf("verify the tax holiday: %w", err)
	}
	return nil
}

// TaxHolidayOf answers a fiscal year's letter, or nil when none is recorded.
func TaxHolidayOf(ctx context.Context, tx pgx.Tx, fy string) (*TaxHoliday, error) {
	var h TaxHoliday
	err := tx.QueryRow(ctx, `SELECT fiscal_year, reference, letter_uri, letter_sha256, recorded_by, recorded_at, verified_by, verified_at
		FROM cit_tax_holidays WHERE fiscal_year = $1`, fy).Scan(&h.FiscalYear, &h.Reference, &h.LetterURI, &h.LetterSHA256,
		&h.RecordedBy, &h.RecordedAt, &h.VerifiedBy, &h.VerifiedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the year's tax holiday: %w", err)
	}
	return &h, nil
}

// taxRateFor is the corporate tax rate for a fiscal year and the reference of the verified holiday behind a 0% one.
func taxRateFor(ctx context.Context, tx pgx.Tx, fy string) (int64, string, error) {
	h, err := TaxHolidayOf(ctx, tx, fy)
	if err != nil {
		return 0, "", err
	}
	if h != nil && h.VerifiedBy != nil {
		return 0, h.Reference, nil
	}
	return CorporateTaxRateBP, "", nil
}
