package ledger

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

// A teacher's tax profile (Edwin's audit and WHT spec, 12 Dec 2026, sections 1 and 7; phase 27d): the database holds
// each classification to its rate and evidence, a profile is verified by someone other than the teacher, changing
// it needs verifying again, and no payout goes to a teacher without a verified, unexpired profile.
func TestATeacherIsPaidOnlyWithAVerifiedTaxProfile(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	teacher, admin := b.w.Person("teacher", "", 0), b.w.Person("admin", "", 0)
	t.Cleanup(func() {
		_, _ = b.pool.Exec(context.Background(), `DELETE FROM teacher_tax_profiles WHERE teacher_id = $1`, teacher)
	})
	today := time.Date(2026, time.December, 12, 0, 0, 0, 0, time.UTC)
	in := func(fn func(pgx.Tx) error) error { return pgx.BeginFunc(ctx, b.pool, fn) }
	authorize := func() error {
		return in(func(tx pgx.Tx) error { return AuthorizeDisbursement(ctx, tx, teacher, today) })
	}
	submit := func(p TaxProfile) error {
		p.Teacher = teacher
		return in(func(tx pgx.Tx) error { return SubmitTaxProfile(ctx, tx, p) })
	}
	verify := func(by int64) error {
		return in(func(tx pgx.Tx) error { return VerifyTaxProfile(ctx, tx, teacher, by) })
	}

	if err := authorize(); !errors.Is(err, ErrNoTaxProfile) {
		t.Fatalf("no profile, no payout: %v", err)
	}

	refused := []TaxProfile{
		{Class: TaxResident},                                   // a resident needs a TIN
		{Class: TaxResident, TIN: "12345"},                     // of 10 digits
		{Class: TaxExempt, TIN: "1000000001"},                  // an exemption needs its certificate and expiry
		{Class: TaxNonResident, TreatyBP: 1000},                // a treaty rate needs its country
		{Class: "PARTNERSHIP", TIN: "1000000001"},              // only the four classifications
		{Class: TaxResident, TIN: "1000000001", TreatyBP: 900}, // a treaty applies to non-residents only
	}
	for _, p := range refused {
		if err := submit(p); !errors.Is(err, ErrTaxProfile) {
			t.Errorf("%+v is refused: %v", p, err)
		}
	}

	if err := submit(TaxProfile{Class: TaxResident, TIN: "1000000001"}); err != nil {
		t.Fatal(err)
	}
	if err := authorize(); !errors.Is(err, ErrTaxProfileUnverified) {
		t.Errorf("an unverified profile, no payout: %v", err)
	}
	if err := verify(teacher); !errors.Is(err, ErrSelfVerified) {
		t.Errorf("a teacher can't verify their own profile: %v", err)
	}
	if err := verify(admin); err != nil {
		t.Fatal(err)
	}
	if err := authorize(); err != nil {
		t.Errorf("a verified resident is paid: %v", err)
	}
	var rate int64
	err := in(func(tx pgx.Tx) (err error) { p, err := TaxProfileOf(ctx, tx, teacher); rate = p.RateBP; return err })
	if err != nil || rate != 600 {
		t.Errorf("a resident's rate is 6%%: %d %v", rate, err)
	}

	// Changing the profile needs verifying again.
	expires := today.AddDate(0, 0, -1)
	if err := submit(TaxProfile{Class: TaxExempt, TIN: "1000000001", ExemptionURI: "exemptions/ura-cert.pdf", ExemptionExpires: &expires}); err != nil {
		t.Fatal(err)
	}
	if err := authorize(); !errors.Is(err, ErrTaxProfileUnverified) {
		t.Errorf("a changed profile needs verifying again: %v", err)
	}
	if err := verify(admin); err != nil {
		t.Fatal(err)
	}
	if err := authorize(); !errors.Is(err, ErrExemptionExpired) {
		t.Errorf("an expired exemption, no payout: %v", err)
	}

	if err := submit(TaxProfile{Class: TaxNonResident, TreatyCountry: "KE", TreatyBP: 1000}); err != nil {
		t.Fatal(err)
	}
	if err := verify(admin); err != nil {
		t.Fatal(err)
	}
	err = in(func(tx pgx.Tx) (err error) { p, err := TaxProfileOf(ctx, tx, teacher); rate = p.RateBP; return err })
	if err != nil || rate != 1000 {
		t.Errorf("a non-resident with a treaty pays the treaty rate: %d %v", rate, err)
	}
	if err := authorize(); err != nil {
		t.Errorf("a verified non-resident is paid: %v", err)
	}
	if _, err := b.pool.Exec(ctx, `UPDATE teacher_tax_profiles SET verified_by = teacher_id WHERE teacher_id = $1`, teacher); err == nil {
		t.Error("the database refuses a profile verified by its own teacher")
	}
}
