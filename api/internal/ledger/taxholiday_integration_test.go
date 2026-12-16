package ledger

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
)

// A tax holiday (the audit and tax spec, section 3 Tier 2; Edwin, 13 Dec 2026) taxes a fiscal year at 0% only once
// URA's written confirmation is recorded and an admin other than its recorder verifies it. Until then the year is
// taxed at 30%; once verified, the next provision takes what was provided back out of 2310.
func TestATaxHolidayTaxesTheYearAtNothingOnceVerified(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	admin, checker := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0)
	march := b.month
	fy := FiscalYear(march)
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			_, err := tx.Exec(ctx, `DELETE FROM cit_tax_holidays WHERE fiscal_year = $1`, fy)
			return err
		})
	})
	if _, err := b.post(Entry{Key: "sale", Stream: B2CMarketplace, Lines: []Line{{Account: OperatingBank, Debit: 10_000_000}, {Account: B2CRevenue, Credit: 10_000_000}}}); err != nil {
		t.Fatal(err)
	}
	if p := b.provide(march); p.TaxYTD != 3_000_000 || p.RateBP != CorporateTaxRateBP || p.TaxHoliday != "" {
		t.Fatalf("before any holiday: %+v", p)
	}
	in := func(tx pgx.Tx, h TaxHoliday) error { return RecordTaxHoliday(ctx, tx, h) }
	letter := TaxHoliday{FiscalYear: fy, Reference: "URA/DT/2026/0091", LetterURI: "file://archive/ura-holiday.pdf",
		LetterSHA256: strings.Repeat("c", 64), RecordedBy: admin}
	run := func(f func(tx pgx.Tx) error) error { return pgx.BeginFunc(ctx, b.pool, f) }
	for _, bad := range []TaxHoliday{
		{FiscalYear: "2026", Reference: letter.Reference, LetterURI: letter.LetterURI, LetterSHA256: letter.LetterSHA256, RecordedBy: admin},
		{FiscalYear: fy, LetterURI: letter.LetterURI, LetterSHA256: letter.LetterSHA256, RecordedBy: admin},
		{FiscalYear: fy, Reference: letter.Reference, LetterSHA256: letter.LetterSHA256, RecordedBy: admin},
		{FiscalYear: fy, Reference: letter.Reference, LetterURI: letter.LetterURI, LetterSHA256: "abc", RecordedBy: admin},
	} {
		if err := run(func(tx pgx.Tx) error { return in(tx, bad) }); !errors.Is(err, ErrTaxHoliday) {
			t.Errorf("%+v: %v", bad, err)
		}
	}
	if err := run(func(tx pgx.Tx) error { return in(tx, letter) }); err != nil {
		t.Fatal(err)
	}
	if err := run(func(tx pgx.Tx) error { return in(tx, letter) }); !errors.Is(err, ErrTaxHolidayRecorded) {
		t.Errorf("a year's letter is recorded once: %v", err)
	}
	// Recorded but not verified: still 30%.
	april := march.AddDate(0, 1, 0)
	if _, err := b.post(Entry{Key: "april-sale", Stream: B2CMarketplace, Date: april.AddDate(0, 0, 2),
		Lines: []Line{{Account: OperatingBank, Debit: 1_000_000}, {Account: B2CRevenue, Credit: 1_000_000}}}); err != nil {
		t.Fatal(err)
	}
	if p := b.provide(april); p.TaxYTD != 3_300_000 || p.TaxHoliday != "" {
		t.Errorf("an unverified letter changes nothing: %+v", p)
	}
	if err := run(func(tx pgx.Tx) error { return VerifyTaxHoliday(ctx, tx, fy, admin) }); !errors.Is(err, ErrTaxHolidayOwn) {
		t.Errorf("the recorder verifies their own letter: %v", err)
	}
	if err := run(func(tx pgx.Tx) error { return VerifyTaxHoliday(ctx, tx, fy, checker) }); err != nil {
		t.Fatal(err)
	}
	if err := run(func(tx pgx.Tx) error { return VerifyTaxHoliday(ctx, tx, fy, checker) }); !errors.Is(err, ErrTaxHolidayVerified) {
		t.Errorf("a letter is verified once: %v", err)
	}
	// Verified: May's provision takes the year's 3,300,000 back out of 2310.
	may := april.AddDate(0, 1, 0)
	if _, err := b.post(Entry{Key: "may-sale", Stream: B2CMarketplace, Date: may.AddDate(0, 0, 2),
		Lines: []Line{{Account: OperatingBank, Debit: 1_000_000}, {Account: B2CRevenue, Credit: 1_000_000}}}); err != nil {
		t.Fatal(err)
	}
	p := b.provide(may)
	if p.RateBP != 0 || p.TaxHoliday != letter.Reference || p.ChargeableIncome != 12_000_000 || p.TaxYTD != 0 || p.Posted != -3_300_000 ||
		b.balance(CurrentTaxExpense, nil) != 0 {
		t.Errorf("May under the holiday: %+v, 6100 %d", p, b.balance(CurrentTaxExpense, nil))
	}
	var h *TaxHoliday
	if err := run(func(tx pgx.Tx) (err error) { h, err = TaxHolidayOf(ctx, tx, fy); return err }); err != nil || h == nil || h.VerifiedBy == nil || *h.VerifiedBy != checker {
		t.Errorf("the year's holiday: %+v %v", h, err)
	}
	if _, err := b.pool.Exec(ctx, `UPDATE cit_tax_holidays SET reference = 'changed' WHERE fiscal_year = $1`, fy); err == nil {
		t.Error("a recorded letter can be changed")
	}
}
