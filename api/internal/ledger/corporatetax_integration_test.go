package ledger

import (
	"context"
	"errors"
	"fmt"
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

// The provisional audits (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2; phase 27j) run with the day's audit:
// on day 15 of month 6 the year's tax is projected from the months so far and the first instalment is half of it;
// on day 10 of month 11 the projection is checked against that estimate with the 90% shield, and a shortfall, or a
// tax reserve bank (1008) that can't pay the revised second instalment, is a P1 blocker.
func TestTheProvisionalAuditsShieldTheEstimate(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	start := fiscalStart(b.month)
	december, may := start.AddDate(0, 5, 14), start.AddDate(0, 10, 9)
	fy := FiscalYear(b.month)
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM audit_runs WHERE day IN ($1, $2)`, december, may); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `DELETE FROM cit_provisional_audits WHERE fiscal_year = $1`, fy)
			return err
		})
		if err != nil {
			t.Errorf("remove the provisional audits: %v", err)
		}
	})
	sale := func(key string, date time.Time, amount int64) {
		t.Helper()
		if _, err := b.post(Entry{Key: key, Stream: B2CMarketplace, Date: date,
			Lines: []Line{{Account: OperatingBank, Debit: amount}, {Account: B2CRevenue, Credit: amount}}}); err != nil {
			t.Fatal(err)
		}
	}
	audit := func(day time.Time) AuditRun {
		t.Helper()
		var run AuditRun
		if err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
			var err error
			run, err = RunDailyAudit(ctx, tx, day, Controls{}, b.prefix)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return run
	}
	sale("august", start.AddDate(0, 1, 3), 10_000_000)

	// July to November: UGX 3,000,000 of tax in 5 months, a year's 7,200,000; the first instalment is half.
	audit(december)
	var estimate, first int64
	if err := b.pool.QueryRow(ctx, `SELECT estimate_ugx, first_instalment_ugx FROM cit_provisional_audits WHERE fiscal_year = $1 AND stage = 'M6'`,
		fy).Scan(&estimate, &first); err != nil || estimate != 7_200_000 || first != 3_600_000 {
		t.Fatalf("month 6: estimate %d, first instalment %d, %v", estimate, first, err)
	}

	// July to April: 12,000,000 in 10 months, a year's 14,400,000; the estimate is under its 90% floor of 12,960,000.
	sale("january", start.AddDate(0, 6, 3), 30_000_000)
	run := audit(may)
	revise, reserve := ruleOf(run, RuleTaxRevision), ruleOf(run, RuleTaxReserve)
	if revise == nil || revise.Severity != SeverityP1 || revise.Variance != 5_760_000 {
		t.Errorf("the estimate falls UGX 5,760,000 short of the floor: %+v", revise)
	}
	if reserve == nil || reserve.Severity != SeverityP1 || reserve.Variance != 10_800_000 {
		t.Errorf("1008 can't pay the revised second instalment of 10,800,000: %+v", reserve)
	}
	var penal, second int64
	if err := b.pool.QueryRow(ctx, `SELECT penal_tax_ugx, revised_second_ugx FROM cit_provisional_audits WHERE fiscal_year = $1 AND stage = 'M11'`,
		fy).Scan(&penal, &second); err != nil || penal != 1_152_000 || second != 10_800_000 {
		t.Errorf("month 11: penal tax %d, revised second instalment %d, %v", penal, second, err)
	}
}

// The bridge adds back what tax doesn't deduct (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec, section 6.2):
// bills marked non-deductible, like fines and penalties, in full, and donations above 5% of chargeable income.
func TestTheTaxBridgeAddsBackWhatTaxDoesntDeduct(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	refs := []string{}
	bill := func(n int, account, treatment string, amount int64) {
		t.Helper()
		ref := fmt.Sprintf("EXP-%d-%06d", b.month.Year(), 950000+n)
		refs = append(refs, ref)
		if _, err := b.pool.Exec(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on,
			status, tax_treatment) VALUES ($1, $2, 'Test bill', 'Admin & Operations', 'Test vendor', 'Ops', $3, $2, 'paid', $4)`,
			ref, b.month, amount, treatment); err != nil {
			t.Fatal(err)
		}
		if _, err := b.post(Entry{Key: "bill-" + ref, Stream: Settlement, SourceType: "maple_expense", SourceID: ref,
			Lines: []Line{{Account: account, Debit: amount}, {Account: OperatingBank, Credit: amount}}}); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { _, _ = b.pool.Exec(ctx, `DELETE FROM maple_expenses WHERE ref = ANY($1)`, refs) })
	if _, err := b.post(Entry{Key: "sale", Stream: B2CMarketplace, Lines: []Line{{Account: OperatingBank, Debit: 10_000_000}, {Account: B2CRevenue, Credit: 10_000_000}}}); err != nil {
		t.Fatal(err)
	}
	bill(1, AdminOperationExpense, "fines_penalties", 2_000_000)
	bill(2, AdminOperationExpense, "donation", 600_000)
	bill(3, CloudInfraExpense, "deductible", 100_000)

	var p TaxProvision
	if err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) (err error) { p, err = CorporateTaxYTD(ctx, tx, b.month, b.prefix); return }); err != nil {
		t.Fatal(err)
	}
	// 10,000,000 − 2,700,000 = 7,300,000; + 2,000,000 fines; donations 600,000 against 5% of 9,900,000 (495,000): + 105,000.
	if p.ProfitBeforeTax != 7_300_000 || p.NonDeductible != 2_000_000 || p.DonationsOverCap != 105_000 || p.ChargeableIncome != 9_405_000 || p.TaxYTD != 2_821_500 {
		t.Errorf("the bridge: %+v", p)
	}
}

// Equipment capitalised from a paid bill is depreciated monthly on the books and given wear and tear for tax (the
// audit and tax spec 6.3): the bridge adds back the depreciation and deducts the year's allowance so far.
func TestEquipmentIsDepreciatedAndGivenWearAndTear(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	maker, checker := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0)
	ref := fmt.Sprintf("EXP-%d-%06d", b.month.Year(), 960001)
	tx, err := b.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, status)
		VALUES ($1, $2, 'Laptops', 'Cloud & Infra', 'Test vendor', 'Ops', 12000000, $2, 'paid')`, ref, b.month); err != nil {
		t.Fatal(err)
	}
	for _, e := range []Entry{
		{Key: b.prefix + "sale", Stream: B2CMarketplace, Date: b.month, Lines: []Line{{Account: OperatingBank, Debit: 20_000_000}, {Account: B2CRevenue, Credit: 20_000_000}}},
		{Key: b.prefix + "bill", Stream: Settlement, Date: b.month, SourceType: "maple_expense", SourceID: ref,
			Lines: []Line{{Account: CloudInfraExpense, Debit: 12_000_000}, {Account: OperatingBank, Credit: 12_000_000}}},
	} {
		if _, err := Post(ctx, tx, e); err != nil {
			t.Fatal(err)
		}
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO fixed_assets (expense_id, description, tax_class, cost_ugx, book_life_months, in_use_on, proposed_by)
		SELECT id, 'Laptops', 1, amount_ugx, 24, $2, $3 FROM maple_expenses WHERE ref = $1 RETURNING id`, ref, b.month, maker).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `SAVEPOINT s`); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `UPDATE fixed_assets SET approved_by = $2, approved_at = now(), status = 'Active' WHERE id = $1`, id, maker); err == nil {
		t.Error("the proposer approved their own asset")
	}
	if _, err := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT s`); err != nil {
		t.Fatal(err)
	}
	if err := CapitaliseFixedAsset(ctx, tx, id, checker, b.month); err != nil {
		t.Fatal(err)
	}
	if n, err := DepreciateFixedAssets(ctx, tx, b.month.AddDate(0, 0, 14)); err != nil || n < 1 {
		t.Fatalf("depreciation: %d %v", n, err)
	}
	if n, _ := DepreciateFixedAssets(ctx, tx, b.month.AddDate(0, 0, 20)); n != 0 {
		t.Errorf("a second run in the month posted %d", n)
	}
	p, err := CorporateTaxYTD(ctx, tx, b.month, "")
	if err != nil {
		t.Fatal(err)
	}
	// 20,000,000 − 500,000 depreciation; + 500,000; − 40% × 12,000,000 × 9/12 = 3,600,000.
	if p.ProfitBeforeTax != 19_500_000 || p.AddBackDepreciation != 500_000 || p.WearAndTear != 3_600_000 || p.NonDeductible != 0 || p.TaxYTD != 4_920_000 {
		t.Errorf("the bridge: %+v", p)
	}
}

// Equipment sold is depreciated to its month of sale, leaves the books with its gain or loss, and its proceeds leave
// its tax pool; the bridge takes the book gain or loss out (the audit and tax spec 6.3).
func TestEquipmentSoldLeavesTheBooksAndItsPool(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	maker, checker := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0)
	ref := fmt.Sprintf("EXP-%d-%06d", b.month.Year(), 960002)
	tx, err := b.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, status)
		VALUES ($1, $2, 'Laptops', 'Cloud & Infra', 'Test vendor', 'Ops', 12000000, $2, 'paid')`, ref, b.month); err != nil {
		t.Fatal(err)
	}
	for _, e := range []Entry{
		{Key: b.prefix + "sale", Stream: B2CMarketplace, Date: b.month, Lines: []Line{{Account: OperatingBank, Debit: 20_000_000}, {Account: B2CRevenue, Credit: 20_000_000}}},
		{Key: b.prefix + "bill", Stream: Settlement, Date: b.month, SourceType: "maple_expense", SourceID: ref,
			Lines: []Line{{Account: CloudInfraExpense, Debit: 12_000_000}, {Account: OperatingBank, Credit: 12_000_000}}},
	} {
		if _, err := Post(ctx, tx, e); err != nil {
			t.Fatal(err)
		}
	}
	var asset, disposal int64
	if err := tx.QueryRow(ctx, `INSERT INTO fixed_assets (expense_id, description, tax_class, cost_ugx, book_life_months, in_use_on, proposed_by)
		SELECT id, 'Laptops', 1, amount_ugx, 24, $2, $3 FROM maple_expenses WHERE ref = $1 RETURNING id`, ref, b.month, maker).Scan(&asset); err != nil {
		t.Fatal(err)
	}
	if err := CapitaliseFixedAsset(ctx, tx, asset, checker, b.month); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO asset_disposals (asset_id, disposed_on, proceeds_ugx, reason, proposed_by)
		VALUES ($1, $2, 5000000, 'Sold to staff', $3) RETURNING id`, asset, b.month.AddDate(0, 0, 20), maker).Scan(&disposal); err != nil {
		t.Fatal(err)
	}
	if err := DisposeFixedAsset(ctx, tx, disposal, checker, b.month.AddDate(0, 0, 21)); err != nil {
		t.Fatal(err)
	}
	if n, _ := DepreciateFixedAssets(ctx, tx, b.month.AddDate(0, 2, 0)); n != 0 {
		t.Errorf("equipment sold was depreciated after its sale: %d", n)
	}
	p, err := CorporateTaxYTD(ctx, tx, b.month, "")
	if err != nil {
		t.Fatal(err)
	}
	// Book: 500,000 depreciation for March, then NBV 11,500,000 sold for 5,000,000: a 6,500,000 loss.
	// Tax: (12,000,000 − 5,000,000) × 40% × 9/12 = 2,100,000.
	if p.ProfitBeforeTax != 13_000_000 || p.AddBackDepreciation != 500_000 || p.AddBackDisposals != 6_500_000 || p.WearAndTear != 2_100_000 ||
		p.BalancingCharge != 0 || p.TaxYTD != 5_370_000 {
		t.Errorf("the bridge: %+v", p)
	}
}

// At the fiscal year's end the wear-and-tear pools are fixed and deferred tax (IAS 12) is provided on the gap between
// the books' carrying amounts and the tax written-down values: 30% of it, moving 2320 through 6110 (the audit and tax
// spec, Tier 3). Later years start from the fixed pools.
func TestTheYearEndFixesThePoolsAndProvidesDeferredTax(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	maker, checker := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0)
	ref := fmt.Sprintf("EXP-%d-%06d", b.month.Year(), 960003)
	june := b.month.AddDate(0, 3, 0)
	tx, err := b.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, status)
		VALUES ($1, $2, 'Laptops', 'Cloud & Infra', 'Test vendor', 'Ops', 12000000, $2, 'paid')`, ref, b.month); err != nil {
		t.Fatal(err)
	}
	if _, err := Post(ctx, tx, Entry{Key: b.prefix + "bill", Stream: Settlement, Date: b.month, SourceType: "maple_expense", SourceID: ref,
		Lines: []Line{{Account: CloudInfraExpense, Debit: 12_000_000}, {Account: OperatingBank, Credit: 12_000_000}}}); err != nil {
		t.Fatal(err)
	}
	var asset int64
	if err := tx.QueryRow(ctx, `INSERT INTO fixed_assets (expense_id, description, tax_class, cost_ugx, book_life_months, in_use_on, proposed_by)
		SELECT id, 'Laptops', 1, amount_ugx, 24, $2, $3 FROM maple_expenses WHERE ref = $1 RETURNING id`, ref, b.month, maker).Scan(&asset); err != nil {
		t.Fatal(err)
	}
	if err := CapitaliseFixedAsset(ctx, tx, asset, checker, b.month); err != nil {
		t.Fatal(err)
	}
	// March to June: four months at 500,000, and July's dated in the next year.
	for _, day := range []time.Time{b.month, june, june.AddDate(0, 1, 0)} {
		if _, err := DepreciateFixedAssets(ctx, tx, day); err != nil {
			t.Fatal(err)
		}
	}
	d, err := ProvideDeferredTax(ctx, tx, june, "")
	if err != nil {
		t.Fatal(err)
	}
	// Carrying 12,000,000 − 2,000,000 = 10,000,000; tax 12,000,000 − 40% = 7,200,000; 30% of 2,800,000.
	if d.EquipmentCarrying != 10_000_000 || d.EquipmentTaxBase != 7_200_000 || d.Liability != 840_000 || d.Posted != 840_000 {
		t.Errorf("deferred tax: %+v", d)
	}
	if again, err := ProvideDeferredTax(ctx, tx, june, ""); err != nil || again.Posted != 840_000 {
		t.Errorf("providing twice: %+v %v", again, err)
	}
	var credited int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint FROM journal_lines l
		JOIN journal_entries e ON e.id = l.entry_id WHERE e.idempotency_key = $1 AND l.account_code = $2`, d.Key, DeferredTax).Scan(&credited); err != nil || credited != 840_000 {
		t.Errorf("2320 credited %d (%v)", credited, err)
	}
	// The next year starts from the fixed pool even if the register changes after.
	if _, err := tx.Exec(ctx, `UPDATE fixed_assets SET cost_ugx = 1 WHERE id = $1`, asset); err != nil {
		t.Fatal(err)
	}
	next := june.AddDate(0, 1, 0)
	pools, err := TaxPools(ctx, tx, next, next.AddDate(0, 1, -1), "")
	if err != nil {
		t.Fatal(err)
	}
	if pools[0].Opening != 7_200_000 || pools[0].Allowance != 2_880_000 {
		t.Errorf("next year's class 1 pool: %+v", pools[0])
	}
}

// Year-end adjustments post into the fiscal year's closed last day only through PostYearEndAdjustment, and not once
// the year is audited and locked; any other entry into a closed month is still refused.
func TestYearEndAdjustmentsPostIntoTheClosedYearUntilItIsAuditedLocked(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	june := b.month.AddDate(0, 3, 0)
	yearEnd := june.AddDate(0, 1, -1)
	tx, err := b.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO accounting_periods (period_start, status) VALUES ($1, 'CLOSED')`, june); err != nil {
		t.Fatal(err)
	}
	accrual := func(key string, date time.Time) Entry {
		return Entry{Key: b.prefix + key, Stream: Settlement, Date: date, SourceType: "year_end_adjustment",
			Lines: []Line{{Account: AdminOperationExpense, Debit: 250_000}, {Account: AccruedExpenses, Credit: 250_000}}}
	}
	try := func(name string, fn func() error) error {
		t.Helper()
		if _, err := tx.Exec(ctx, `SAVEPOINT try`); err != nil {
			t.Fatal(err)
		}
		err := fn()
		if _, rerr := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT try`); err != nil && rerr != nil {
			t.Fatalf("%s: %v", name, rerr)
		}
		return err
	}
	if err := try("plain", func() error { _, err := Post(ctx, tx, accrual("plain", yearEnd)); return err }); !errors.Is(err, ErrPeriodLocked) {
		t.Errorf("an ordinary entry into the closed June: %v", err)
	}
	if err := try("mid-june", func() error { _, err := PostYearEndAdjustment(ctx, tx, accrual("mid", june)); return err }); !errors.Is(err, ErrNotYearEnd) {
		t.Errorf("an adjustment not dated the year's last day: %v", err)
	}
	if _, err := PostYearEndAdjustment(ctx, tx, accrual("adjust", yearEnd)); err != nil {
		t.Fatalf("the year-end adjustment: %v", err)
	}
	if err := try("after", func() error { _, err := Post(ctx, tx, accrual("after", yearEnd)); return err }); !errors.Is(err, ErrPeriodLocked) {
		t.Errorf("an ordinary entry after an adjustment: %v", err)
	}
	// The two people who propose and lock the year, made here so the test needs no one else in the database.
	if _, err := tx.Exec(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified)
		SELECT '!', false, $1 || n || '@ledger.test', 'Auditor ' || n, 'UG', 'admin', false, true, true, now(), true
		FROM generate_series(1, 2) n`, b.prefix+"lock-"); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO fiscal_years (year_start, fiscal_year, status, lock_proposed_by, lock_proposed_at, report_name,
		report_sha256, report_uri, locked_by, locked_at, pack_uri, pack_sha256, retain_until)
		SELECT $1, $2, 'AUDITED_LOCKED', min(id), now(), 'report.pdf', repeat('a', 64), 'file://report', max(id), now(), 'file://pack', repeat('b', 64), $1::date + 2190
		FROM (SELECT id FROM accounts_user WHERE email LIKE $3 || '%') two`,
		fiscalStart(june), FiscalYear(june), b.prefix+"lock-"); err != nil {
		t.Fatal(err)
	}
	if err := try("locked", func() error { _, err := PostYearEndAdjustment(ctx, tx, accrual("locked", yearEnd)); return err }); err == nil {
		t.Error("an adjustment into an audited, locked year")
	}
}
