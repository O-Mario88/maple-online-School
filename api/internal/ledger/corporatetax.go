package ledger

// The monthly corporate tax provision (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2; phase 27j). At the end of
// each month Maple provides for corporate tax on its fiscal year (July to June) to date: profit before tax from the
// ledger, bridged to chargeable income by adding back the video library's book amortisation (5130) and deducting the
// Sec. 31 allowance, taxed at 30%. The month's entry moves 2310 to the year's tax so far (Dr 6100, Cr 2310, or the
// other way when the year's tax falls) and keeps the bridge in its metadata. Sec. 27 wear and tear waits for a fixed
// asset register; until then no capital allowance other than Sec. 31 is deducted.

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// CorporateTaxRateBP is Uganda's corporate income tax rate.
	CorporateTaxRateBP = 3000
	// sec31LifeYears is the video library's useful life in whole years for the Sec. 31 allowance.
	sec31LifeYears = VideoAmortisationMonths / 12

	corporateTaxSource = "corporate_tax_provision"
	monthsInYear       = 12
)

// TaxProvision is the year-to-date bridge behind one month's provision.
type TaxProvision struct {
	FiscalYear          string    `json:"fiscal_year"`
	Through             time.Time `json:"through"`
	ProfitBeforeTax     int64     `json:"profit_before_tax"`
	AddBackAmortisation int64     `json:"add_back_amortisation"`
	Sec31Allowance      int64     `json:"sec31_allowance"`
	ChargeableIncome    int64     `json:"chargeable_income"`
	TaxYTD              int64     `json:"tax_ytd"`
	ProvidedBefore      int64     `json:"provided_before"`
	Posted              int64     `json:"posted"`
	Key                 string    `json:"key"`
}

// fiscalStart is the 1 July that starts the fiscal year holding day.
func fiscalStart(day time.Time) time.Time {
	y := day.Year()
	if day.Month() < time.July {
		y--
	}
	return time.Date(y, time.July, 1, 0, 0, 0, 0, time.UTC)
}

// CorporateTaxYTD works out the year-to-date bridge and tax through the end of month. only limits the ledger to
// entries whose keys start with it ("" for all).
func CorporateTaxYTD(ctx context.Context, tx pgx.Tx, month time.Time, only string) (TaxProvision, error) {
	start := fiscalStart(month)
	through := time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1, -1)
	p := TaxProvision{FiscalYear: FiscalYear(month), Through: through}
	err := tx.QueryRow(ctx, `SELECT
			COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE a.account_type IN ('revenue', 'expense') AND l.account_code NOT IN ($4, $5)), 0)::bigint,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code = $6), 0)::bigint,
			COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE l.account_code = $7 AND e.source_type = $8 AND e.source_id = $9), 0)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id JOIN chart_of_accounts a ON a.code = l.account_code
		WHERE e.entry_date BETWEEN $2 AND $3 AND starts_with(e.idempotency_key, $1)`,
		only, start, through, CurrentTaxExpense, DeferredTaxExpense, VideoAmortisationExpense, CorporateTaxPayable, corporateTaxSource,
		p.FiscalYear).Scan(&p.ProfitBeforeTax, &p.AddBackAmortisation, &p.ProvidedBefore)
	if err != nil {
		return p, fmt.Errorf("the year's profit before tax: %w", err)
	}
	if p.Sec31Allowance, err = sec31Allowance(ctx, tx, start, through, only); err != nil {
		return p, err
	}
	p.ChargeableIncome = p.ProfitBeforeTax + p.AddBackAmortisation - p.Sec31Allowance
	if p.ChargeableIncome > 0 {
		p.TaxYTD = (p.ChargeableIncome*CorporateTaxRateBP + basisPoints/2) / basisPoints
	}
	p.Posted = p.TaxYTD - p.ProvidedBefore
	return p, nil
}

// sec31Allowance is the year to date's Sec. 31 allowance on the paid video buyouts: a third of each one's cost in
// each of its first three years of income, spread evenly over the year's months.
func sec31Allowance(ctx context.Context, tx pgx.Tx, start, through time.Time, only string) (int64, error) {
	rows, err := tx.Query(ctx, `SELECT gross_ugx, paid_on FROM video_buyouts
		WHERE status = 'Paid' AND paid_on <= $1 AND starts_with(entry_key, $2)`, through, only)
	if err != nil {
		return 0, fmt.Errorf("the video library's Sec. 31 allowance: %w", err)
	}
	defer rows.Close()
	elapsed := int64(monthsBetween(start, through) + 1)
	var total int64
	for rows.Next() {
		var gross int64
		var paid time.Time
		if err := rows.Scan(&gross, &paid); err != nil {
			return 0, err
		}
		held := start.Year() - fiscalStart(paid).Year() // years of income before this one
		if held >= sec31LifeYears {
			continue
		}
		total += share(gross, held+1, sec31LifeYears) * elapsed / monthsInYear
	}
	return total, rows.Err()
}

// monthsBetween counts whole calendar months from a's month to b's.
func monthsBetween(a, b time.Time) int {
	return (b.Year()-a.Year())*monthsInYear + int(b.Month()) - int(a.Month())
}

// ProvideCorporateTax posts month's provision once, dated its last day: what moves 2310 to the year's tax so far.
// A month whose tax hasn't changed posts nothing.
func ProvideCorporateTax(ctx context.Context, tx pgx.Tx, month time.Time, only string) (TaxProvision, error) {
	key := only + "cit:provision:" + month.Format("2006-01")
	id, done, err := byKey(ctx, tx, key)
	if err != nil {
		return TaxProvision{}, err
	}
	if done {
		p := TaxProvision{Key: key}
		err := tx.QueryRow(ctx, `SELECT COALESCE(sum(debit_minor - credit_minor), 0)::bigint FROM journal_lines
			WHERE entry_id = $1 AND account_code = $2`, id, CurrentTaxExpense).Scan(&p.Posted)
		return p, err
	}
	p, err := CorporateTaxYTD(ctx, tx, month, only)
	if err != nil || p.Posted == 0 {
		return p, err
	}
	p.Key = key
	expense, payable := Line{Account: CurrentTaxExpense, Debit: p.Posted}, Line{Account: CorporateTaxPayable, Credit: p.Posted}
	if p.Posted < 0 {
		expense, payable = Line{Account: CurrentTaxExpense, Credit: -p.Posted}, Line{Account: CorporateTaxPayable, Debit: -p.Posted}
	}
	_, err = Post(ctx, tx, Entry{Key: key, Stream: Settlement, Date: p.Through, Description: "Corporate tax provision, " + p.FiscalYear,
		SourceType: corporateTaxSource, SourceID: p.FiscalYear,
		Metadata: map[string]any{"profit_before_tax": p.ProfitBeforeTax, "add_back_amortisation": p.AddBackAmortisation,
			"sec31_allowance": p.Sec31Allowance, "chargeable_income": p.ChargeableIncome, "tax_ytd": p.TaxYTD, "rate_bp": CorporateTaxRateBP},
		Lines: lines(expense, payable)})
	if err != nil {
		return p, fmt.Errorf("post the corporate tax provision: %w", err)
	}
	return p, nil
}

// ProvideDueCorporateTax provides for the month due to settle at now while it is still open; once its pools have
// settled, the next month's provision catches the year up.
func ProvideDueCorporateTax(ctx context.Context, tx pgx.Tx, now time.Time) (TaxProvision, error) {
	month := DueMonth(now)
	locked, err := lockSettledPeriod(ctx, tx, month)
	if err != nil || locked {
		return TaxProvision{}, err
	}
	return ProvideCorporateTax(ctx, tx, month, "")
}
