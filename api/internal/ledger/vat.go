package ledger

// Maple's VAT registration (Edwin, 14 Dec 2026): URA's certificate is recorded by one admin and verified by a
// second before its effective date, and from that date Maple's own sales hold 18/118 of output VAT in 2330. Each
// month's net output VAT is the VAT_MONTHLY obligation, paid to URA from the tax reserve bank with its PRN.

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// VATOutput holds the output VAT in Maple's prices until the monthly return is paid.
const VATOutput = "2330"

var (
	ErrVATRegistration         = errors.New("a VAT registration needs Maple's 10-digit TIN, a start date from today on, where URA's certificate is kept and its SHA-256")
	ErrVATRegistrationNone     = errors.New("no VAT registration is recorded")
	ErrVATRegistrationOwn      = errors.New("the admin who recorded the VAT registration can't verify it")
	ErrVATRegistrationVerified = errors.New("the VAT registration is already verified")
	ErrVATRegistrationLate     = errors.New("the registration's start date has passed: record it again from a later date")
	ErrVATMonthOpen            = errors.New("that month isn't over yet")
	ErrVATPRN                  = errors.New("a VAT payment needs URA's payment registration number (PRN)")
	ErrVATRemitted             = errors.New("that month's VAT is already paid")
	ErrVATNothing              = errors.New("that month has no VAT to pay")
)

// VATRegistration is URA's VAT certificate for Maple, and who checked it.
type VATRegistration struct {
	TIN               string     `json:"tin"`
	EffectiveFrom     time.Time  `json:"effective_from"`
	CertificateURI    string     `json:"certificate_uri"`
	CertificateSHA256 string     `json:"certificate_sha256"`
	RecordedBy        int64      `json:"recorded_by"`
	RecordedAt        time.Time  `json:"recorded_at"`
	VerifiedBy        *int64     `json:"verified_by"`
	VerifiedAt        *time.Time `json:"verified_at"`
}

// RecordVATRegistration records URA's certificate, starting on or after today. Until it is verified it can be
// recorded again, to correct it; once verified it never changes.
func RecordVATRegistration(ctx context.Context, tx pgx.Tx, r VATRegistration, today time.Time) error {
	r.TIN, r.CertificateURI, r.CertificateSHA256 = strings.TrimSpace(r.TIN), strings.TrimSpace(r.CertificateURI), strings.ToLower(strings.TrimSpace(r.CertificateSHA256))
	if !tinPattern.MatchString(r.TIN) || r.EffectiveFrom.Before(dayOf(today)) || r.CertificateURI == "" || len(r.CertificateURI) > maxEvidenceURI ||
		!sha256Pattern.MatchString(r.CertificateSHA256) || r.RecordedBy == 0 {
		return ErrVATRegistration
	}
	tag, err := tx.Exec(ctx, `INSERT INTO maple_vat_registration (tin, effective_from, certificate_uri, certificate_sha256, recorded_by)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (only_one) DO UPDATE SET tin = $1, effective_from = $2, certificate_uri = $3, certificate_sha256 = $4, recorded_by = $5, recorded_at = now()
		WHERE maple_vat_registration.verified_by IS NULL`, r.TIN, dayOf(r.EffectiveFrom), r.CertificateURI, r.CertificateSHA256, r.RecordedBy)
	if err != nil {
		return fmt.Errorf("record the VAT registration: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrVATRegistrationVerified
	}
	return nil
}

// VerifyVATRegistration marks the registration checked by by, who must not be its recorder, on or before the day it
// starts: a registration verified late would have missed the VAT on the sales in between.
func VerifyVATRegistration(ctx context.Context, tx pgx.Tx, by int64, today time.Time) error {
	r, err := VATRegistrationOf(ctx, tx)
	switch {
	case err != nil:
		return err
	case r == nil:
		return ErrVATRegistrationNone
	case r.VerifiedBy != nil:
		return ErrVATRegistrationVerified
	case r.RecordedBy == by:
		return ErrVATRegistrationOwn
	case dayOf(today).After(r.EffectiveFrom):
		return ErrVATRegistrationLate
	}
	if _, err := tx.Exec(ctx, `UPDATE maple_vat_registration SET verified_by = $1, verified_at = now()`, by); err != nil {
		return fmt.Errorf("verify the VAT registration: %w", err)
	}
	return nil
}

// VATRegistrationOf is Maple's VAT registration, or nil when none is recorded.
func VATRegistrationOf(ctx context.Context, tx pgx.Tx) (*VATRegistration, error) {
	var r VATRegistration
	err := tx.QueryRow(ctx, `SELECT tin, effective_from, certificate_uri, certificate_sha256, recorded_by, recorded_at, verified_by, verified_at
		FROM maple_vat_registration`).Scan(&r.TIN, &r.EffectiveFrom, &r.CertificateURI, &r.CertificateSHA256, &r.RecordedBy, &r.RecordedAt,
		&r.VerifiedBy, &r.VerifiedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the VAT registration: %w", err)
	}
	return &r, nil
}

// vatRegisteredOn says whether a verified registration has started by date.
func vatRegisteredOn(ctx context.Context, tx pgx.Tx, date time.Time) (bool, error) {
	var on bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM maple_vat_registration WHERE verified_at IS NOT NULL AND effective_from <= $1::date)`,
		date).Scan(&on); err != nil {
		return false, fmt.Errorf("the VAT registration: %w", err)
	}
	return on, nil
}

// vatFrom is the first month of a verified registration, or nil.
func vatFrom(ctx context.Context, tx pgx.Tx) (*time.Time, error) {
	r, err := VATRegistrationOf(ctx, tx)
	if err != nil || r == nil || r.VerifiedAt == nil {
		return nil, err
	}
	m := monthOf(r.EffectiveFrom)
	return &m, nil
}

func vatRemitKey(month time.Time) string { return "vat:remit:" + monthOf(month).Format("2006-01") }

// VATForMonth is a month's net output VAT: what its sales put in 2330 less what its refunds took out. It is below
// zero in a month whose refunds give back more than its sales hold.
func VATForMonth(ctx context.Context, tx pgx.Tx, month time.Time) (int64, error) {
	start := monthOf(month)
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND e.entry_date >= $2 AND e.entry_date < $3 AND NOT starts_with(e.idempotency_key, 'vat:remit:')`,
		VATOutput, start, start.AddDate(0, 1, 0)).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("the month's output VAT: %w", err)
	}
	return n, nil
}

// RemitVAT pays a month's output VAT to URA from the tax reserve bank, once the month is over, with URA's PRN, and
// answers the amount paid.
func RemitVAT(ctx context.Context, tx pgx.Tx, month time.Time, prn string, at time.Time, by int64) (int64, error) {
	month, prn = monthOf(month), strings.TrimSpace(prn)
	if dayOf(at).Before(month.AddDate(0, 1, 0)) {
		return 0, ErrVATMonthOpen
	}
	if prn == "" || len(prn) > maxPRN {
		return 0, ErrVATPRN
	}
	if _, found, err := byKey(ctx, tx, vatRemitKey(month)); err != nil {
		return 0, err
	} else if found {
		return 0, ErrVATRemitted
	}
	owed, err := VATForMonth(ctx, tx, month)
	if err != nil {
		return 0, err
	}
	if owed <= 0 {
		return 0, ErrVATNothing
	}
	e := Entry{Key: vatRemitKey(month), Stream: Settlement, Date: at, Description: "VAT paid to URA for " + month.Format("January 2006"),
		SourceType: "vat_remittance", SourceID: prn, Metadata: map[string]any{"ura_prn": prn},
		Lines: lines(Line{Account: VATOutput, Debit: owed}, Line{Account: TaxReserveBank, Credit: owed})}
	if by != 0 {
		e.PostedBy = &by
	}
	if _, err := Post(ctx, tx, e); err != nil {
		return 0, fmt.Errorf("post the VAT payment: %w", err)
	}
	return owed, nil
}

func dayOf(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}
