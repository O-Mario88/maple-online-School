package ledger

// Teachers' tax profiles and the payout gate (Edwin's audit and WHT spec, 12 Dec 2026, sections 1 and 7; phase 27d).
// A teacher states their classification and evidence; someone else verifies it; AuthorizeDisbursement refuses any
// payout while payouts are frozen, or to a teacher without a verified, unexpired profile.

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	TaxResident        = "RESIDENT_INDIVIDUAL"
	TaxResidentCompany = "RESIDENT_COMPANY"
	TaxNonResident     = "NON_RESIDENT"
	TaxExempt          = "URA_WHT_EXEMPT"

	ResidentWHTBP    = 600
	NonResidentWHTBP = 1500

	maxEvidenceURI = 500
)

var (
	ErrTaxProfile           = errors.New("the tax profile isn't complete")
	ErrNoTaxProfile         = errors.New("the teacher has no tax profile")
	ErrTaxProfileUnverified = errors.New("the teacher's tax profile isn't verified yet")
	ErrExemptionExpired     = errors.New("the teacher's URA exemption has expired")
	ErrSelfVerified         = errors.New("a teacher can't verify their own tax profile")
	ErrPayoutsFrozen        = errors.New("payouts are frozen until the controls pass and the audit's blockers are resolved")

	tinPattern     = regexp.MustCompile(`^[0-9]{10}$`)
	countryPattern = regexp.MustCompile(`^[A-Z]{2}$`)
)

// TaxProfile is a teacher's tax classification and its evidence. RateBP is the withholding rate it sets.
type TaxProfile struct {
	Teacher          int64      `json:"teacher"`
	Class            string     `json:"classification"`
	TIN              string     `json:"tin"`
	VATRegistered    bool       `json:"vat_registered"`
	TreatyCountry    string     `json:"treaty_country"`
	TreatyBP         int64      `json:"treaty_rate_bp"`
	ExemptionURI     string     `json:"exemption_uri"`
	ExemptionExpires *time.Time `json:"exemption_expires_on"`
	RateBP           int64      `json:"wht_rate_bp"`
	SubmittedAt      time.Time  `json:"submitted_at"`
	VerifiedBy       *int64     `json:"verified_by"`
	VerifiedAt       *time.Time `json:"verified_at"`
}

// rate checks a profile's evidence against its classification and answers the withholding rate it sets.
func (p TaxProfile) rate() (int64, error) {
	bad := func(why string) (int64, error) { return 0, fmt.Errorf("%w: %s", ErrTaxProfile, why) }
	if p.TIN != "" && !tinPattern.MatchString(p.TIN) {
		return bad("a TIN has 10 digits")
	}
	if p.VATRegistered && p.Class != TaxResidentCompany {
		return bad("only an agency registers for VAT")
	}
	exempt := p.ExemptionURI != "" || p.ExemptionExpires != nil
	if p.Class != TaxExempt && exempt {
		return bad("an exemption certificate belongs to an exempt profile")
	}
	if p.Class != TaxNonResident && (p.TreatyCountry != "" || p.TreatyBP != 0) {
		return bad("a treaty rate applies to non-residents only")
	}
	switch p.Class {
	case TaxResident, TaxResidentCompany:
		if p.TIN == "" {
			return bad("a resident gives their TIN")
		}
		return ResidentWHTBP, nil
	case TaxExempt:
		if p.TIN == "" || p.ExemptionURI == "" || p.ExemptionExpires == nil || len(p.ExemptionURI) > maxEvidenceURI {
			return bad("an exemption needs the TIN, the URA certificate and its expiry")
		}
		return 0, nil
	case TaxNonResident:
		if p.TreatyCountry == "" && p.TreatyBP == 0 {
			return NonResidentWHTBP, nil
		}
		if !countryPattern.MatchString(p.TreatyCountry) || p.TreatyBP < 0 || p.TreatyBP >= NonResidentWHTBP {
			return bad("a treaty rate needs its country and a rate below 15%")
		}
		return p.TreatyBP, nil
	}
	return bad("choose resident, agency, non-resident or URA-exempt")
}

// SubmitTaxProfile records a teacher's profile, replacing any earlier one, and clears its verification.
func SubmitTaxProfile(ctx context.Context, tx pgx.Tx, p TaxProfile) error {
	p.TIN, p.TreatyCountry, p.ExemptionURI = strings.TrimSpace(p.TIN), strings.ToUpper(strings.TrimSpace(p.TreatyCountry)), strings.TrimSpace(p.ExemptionURI)
	rate, err := p.rate()
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO teacher_tax_profiles (teacher_id, classification, tin, vat_registered, wht_rate_bp, treaty_country,
			exemption_uri, exemption_expires_on)
		VALUES ($1, $2, NULLIF($3, ''), $4, $5, NULLIF($6, ''), NULLIF($7, ''), $8)
		ON CONFLICT (teacher_id) DO UPDATE SET classification = EXCLUDED.classification, tin = EXCLUDED.tin,
			vat_registered = EXCLUDED.vat_registered, wht_rate_bp = EXCLUDED.wht_rate_bp, treaty_country = EXCLUDED.treaty_country,
			exemption_uri = EXCLUDED.exemption_uri, exemption_expires_on = EXCLUDED.exemption_expires_on,
			submitted_at = now(), verified_by = NULL, verified_at = NULL`,
		p.Teacher, p.Class, p.TIN, p.VATRegistered, rate, p.TreatyCountry, p.ExemptionURI, p.ExemptionExpires)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23514" {
		return fmt.Errorf("%w: %s", ErrTaxProfile, pgErr.ConstraintName)
	}
	if err != nil {
		return fmt.Errorf("record the tax profile: %w", err)
	}
	return nil
}

// VerifyTaxProfile marks a teacher's profile verified by someone other than the teacher.
func VerifyTaxProfile(ctx context.Context, tx pgx.Tx, teacher, by int64) error {
	if teacher == by {
		return ErrSelfVerified
	}
	tag, err := tx.Exec(ctx, `UPDATE teacher_tax_profiles SET verified_by = $2, verified_at = now() WHERE teacher_id = $1`, teacher, by)
	if err != nil {
		return fmt.Errorf("verify the tax profile: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNoTaxProfile
	}
	return nil
}

// TaxProfileOf is a teacher's profile, or ErrNoTaxProfile.
func TaxProfileOf(ctx context.Context, tx pgx.Tx, teacher int64) (TaxProfile, error) {
	p := TaxProfile{Teacher: teacher}
	var tin, country, uri *string
	err := tx.QueryRow(ctx, `SELECT classification, tin, vat_registered, wht_rate_bp, treaty_country, exemption_uri,
			exemption_expires_on, submitted_at, verified_by, verified_at
		FROM teacher_tax_profiles WHERE teacher_id = $1`, teacher).Scan(&p.Class, &tin, &p.VATRegistered, &p.RateBP, &country,
		&uri, &p.ExemptionExpires, &p.SubmittedAt, &p.VerifiedBy, &p.VerifiedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNoTaxProfile
	}
	if err != nil {
		return p, fmt.Errorf("read the tax profile: %w", err)
	}
	p.TIN, p.TreatyCountry, p.ExemptionURI = deref(tin), deref(country), deref(uri)
	if p.TreatyCountry != "" {
		p.TreatyBP = p.RateBP
	}
	return p, nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// AuthorizeDisbursement is the gate every teacher payout passes on day (the spec's section 7): payouts aren't frozen,
// and the teacher has a verified profile whose exemption, if any, hasn't expired.
func AuthorizeDisbursement(ctx context.Context, tx pgx.Tx, teacher int64, day time.Time) error {
	frozen, err := PayoutsFrozen(ctx, tx)
	if err != nil {
		return err
	}
	if frozen {
		return ErrPayoutsFrozen
	}
	p, err := TaxProfileOf(ctx, tx, teacher)
	if err != nil {
		return err
	}
	if p.VerifiedAt == nil {
		return ErrTaxProfileUnverified
	}
	if p.Class == TaxExempt && p.ExemptionExpires != nil && p.ExemptionExpires.Before(day) {
		return ErrExemptionExpired
	}
	return nil
}
