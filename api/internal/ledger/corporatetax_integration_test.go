package ledger

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func (b book) provide(month time.Time) TaxProvision {
	b.t.Helper()
	var out TaxProvision
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = ProvideCorporateTax(context.Background(), tx, month, b.prefix)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return out
}

// Each month Maple provides for corporate tax on the fiscal year to date (Edwin's audit spec, 12 Dec 2026, section 3
// Tier 2; phase 27j): profit before tax, adding back the video library's book amortisation (5130) and deducting the
// Sec. 31 allowance (a third of a buyout's cost each year of income, spread over the year's months), taxed at 30%.
// The month's entry moves 2310 to the year's tax so far: Dr 6100, Cr 2310, or back when the tax falls.
func TestCorporateTaxIsProvidedOnTheYearToDate(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	admin, checker, teacher := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0), b.w.Person("teacher", "", 0)
	march := b.month // March: the ninth month of the year from July
	for _, e := range []Entry{
		{Key: "sale", Stream: B2CMarketplace, Lines: []Line{{Account: OperatingBank, Debit: 10_000_000}, {Account: B2CRevenue, Credit: 10_000_000}}},
		{Key: "hosting", Stream: Settlement, Lines: []Line{{Account: CloudInfraExpense, Debit: 4_000_000}, {Account: OperatingBank, Credit: 4_000_000}}},
		{Key: "amortisation", Stream: Settlement, Lines: []Line{{Account: VideoAmortisationExpense, Debit: 300_000}, {Account: VideoAmortisation, Credit: 300_000}}},
		{Key: "buyout", Stream: Settlement, Date: march, Lines: []Line{{Account: VideoLibrary, Debit: 3_600_000}, {Account: OperatingBank, Credit: 3_600_000}}},
	} {
		if _, err := b.post(e); err != nil {
			t.Fatalf("post %s: %v", e.Key, err)
		}
	}
	t.Cleanup(func() { _, _ = b.pool.Exec(ctx, `DELETE FROM video_buyouts WHERE entry_key = $1`, b.prefix+"buyout") })
	if _, err := b.pool.Exec(ctx, `INSERT INTO video_buyouts (teacher_id, title, lessons, price_per_lesson_ugx, contract_ref, recorded_by,
		status, decided_by, decided_at, bank_ref, paid_on, entry_key) VALUES ($1, 'Test lessons', 10, 360000, 'WFH-T', $2, 'Paid', $3, now(), 'B-1', $4, $5)`,
		teacher, admin, checker, march, b.prefix+"buyout"); err != nil {
		t.Fatal(err)
	}

	p := b.provide(march)
	// 10,000,000 − 4,000,000 − 300,000 = 5,700,000; + 300,000 − 900,000 (1,200,000 a year, 9 months) = 5,100,000; 30%.
	if p.FiscalYear != FiscalYear(march) || p.ProfitBeforeTax != 5_700_000 || p.AddBackAmortisation != 300_000 || p.Sec31Allowance != 900_000 ||
		p.ChargeableIncome != 5_100_000 || p.TaxYTD != 1_530_000 || p.Posted != 1_530_000 {
		t.Fatalf("March's provision: %+v", p)
	}
	if got := b.balance(CurrentTaxExpense, nil); got != 1_530_000 {
		t.Errorf("6100 holds the year's tax so far: %d", got)
	}
	if again := b.provide(march); again.Posted != 1_530_000 || b.balance(CurrentTaxExpense, nil) != 1_530_000 {
		t.Errorf("a month is provided once: %+v", again)
	}

	// April's costs turn the year into a loss: the provision comes back out of 2310.
	april := march.AddDate(0, 1, 0)
	if _, err := b.post(Entry{Key: "salaries", Stream: Settlement, Date: april.AddDate(0, 0, 3),
		Lines: []Line{{Account: SalariesExpense, Debit: 10_000_000}, {Account: OperatingBank, Credit: 10_000_000}}}); err != nil {
		t.Fatal(err)
	}
	p = b.provide(april)
	if p.ChargeableIncome >= 0 || p.TaxYTD != 0 || p.ProvidedBefore != 1_530_000 || p.Posted != -1_530_000 || b.balance(CurrentTaxExpense, nil) != 0 {
		t.Errorf("April's provision: %+v, 6100 %d", p, b.balance(CurrentTaxExpense, nil))
	}
}
