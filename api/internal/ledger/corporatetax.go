package ledger

// The monthly corporate tax provision (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2; phase 27j). At the end of
// each month Maple provides for corporate tax on its fiscal year (July to June) to date: profit before tax from the
// ledger, bridged to chargeable income by adding back the video library's book amortisation (5130) and deducting the
// Sec. 31 allowance, taxed at 30%. The month's entry moves 2310 to the year's tax so far (Dr 6100, Cr 2310, or the
// other way when the year's tax falls) and keeps the bridge in its metadata. Sec. 27 wear and tear waits for a fixed
// asset register; until then no capital allowance other than Sec. 31 is deducted.

import (
	"context"
	"errors"
	"fmt"
	"strings"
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
	AddBackDepreciation int64     `json:"add_back_depreciation"`
	WearAndTear         int64     `json:"wear_and_tear"`
	BalancingCharge     int64     `json:"balancing_charge"`
	AddBackDisposals    int64     `json:"add_back_disposals"`
	NonDeductible       int64     `json:"non_deductible"`
	DonationsOverCap    int64     `json:"donations_over_cap"`
	ChargeableIncome    int64     `json:"chargeable_income"`
	// RateBP is the year's rate: 30%, or 0% under a verified tax holiday, whose URA reference TaxHoliday holds.
	RateBP         int64  `json:"rate_bp"`
	TaxHoliday     string `json:"tax_holiday"`
	TaxYTD         int64  `json:"tax_ytd"`
	ProvidedBefore int64  `json:"provided_before"`
	Posted         int64  `json:"posted"`
	Key            string `json:"key"`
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
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code = $10), 0)::bigint,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code = $11), 0)::bigint,
			COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE l.account_code = $7 AND e.source_type = $8 AND e.source_id = $9), 0)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id JOIN chart_of_accounts a ON a.code = l.account_code
		WHERE e.entry_date BETWEEN $2 AND $3 AND starts_with(e.idempotency_key, $1)`,
		only, start, through, CurrentTaxExpense, DeferredTaxExpense, VideoAmortisationExpense, CorporateTaxPayable, corporateTaxSource,
		p.FiscalYear, DepreciationExpense, DisposalGainLoss).Scan(&p.ProfitBeforeTax, &p.AddBackAmortisation, &p.AddBackDepreciation,
		&p.AddBackDisposals, &p.ProvidedBefore)
	if err != nil {
		return p, fmt.Errorf("the year's profit before tax: %w", err)
	}
	if p.Sec31Allowance, err = sec31Allowance(ctx, tx, start, through, only); err != nil {
		return p, err
	}
	if p.WearAndTear, p.BalancingCharge, err = wearAndTearYTD(ctx, tx, start, through, only); err != nil {
		return p, err
	}
	donations, err := billAddBacks(ctx, tx, start, through, only, &p)
	if err != nil {
		return p, err
	}
	p.ChargeableIncome = p.ProfitBeforeTax + p.AddBackAmortisation - p.Sec31Allowance + p.AddBackDepreciation - p.WearAndTear + p.BalancingCharge +
		p.AddBackDisposals + p.NonDeductible
	// Donations are deducted up to 5% of chargeable income before them (s. 34).
	if over := donations - max(p.ChargeableIncome+donations, 0)*donationCapBP/basisPoints; over > 0 {
		p.DonationsOverCap = min(over, donations)
		p.ChargeableIncome += p.DonationsOverCap
	}
	if p.RateBP, p.TaxHoliday, err = taxRateFor(ctx, tx, p.FiscalYear); err != nil {
		return p, err
	}
	if p.ChargeableIncome > 0 {
		p.TaxYTD = (p.ChargeableIncome*p.RateBP + basisPoints/2) / basisPoints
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
			"sec31_allowance": p.Sec31Allowance, "add_back_depreciation": p.AddBackDepreciation, "wear_and_tear": p.WearAndTear, "balancing_charge": p.BalancingCharge,
			"add_back_disposals": p.AddBackDisposals,
			"non_deductible":     p.NonDeductible, "donations_over_cap": p.DonationsOverCap, "chargeable_income": p.ChargeableIncome, "tax_ytd": p.TaxYTD, "rate_bp": p.RateBP, "tax_holiday": p.TaxHoliday},
		Lines: lines(expense, payable)})
	if err != nil {
		return p, fmt.Errorf("post the corporate tax provision: %w", err)
	}
	return p, nil
}

// ProvideDueCorporateTax provides for the month due to settle at now while it is still open; once its pools have
// settled, the next month's provision catches the year up. At the fiscal year's last month it also provides deferred
// tax (when June has settled before it runs, the deferred tax waits for the year-end close).
func ProvideDueCorporateTax(ctx context.Context, tx pgx.Tx, now time.Time) (TaxProvision, error) {
	month := DueMonth(now)
	locked, err := lockSettledPeriod(ctx, tx, month)
	if err != nil || locked {
		return TaxProvision{}, err
	}
	p, err := ProvideCorporateTax(ctx, tx, month, "")
	if err != nil || month.Month() != fiscalYearLastMonth {
		return p, err
	}
	// The year's last month also fixes its pools and provides its deferred tax.
	_, err = ProvideDeferredTax(ctx, tx, month, "")
	return p, err
}

const fiscalYearLastMonth = time.June

const (
	// accuracyFloorBP is how much of the final tax the provisional estimate must reach.
	accuracyFloorBP = 9000
	// penalTaxBP is the penal tax on the shortfall below the floor.
	penalTaxBP = 2000
)

// Shield is the month 11 check of the provisional estimate against the projected year's tax.
type Shield struct {
	Estimate         int64 `json:"estimate"`
	Projection       int64 `json:"projection"`
	FirstInstalment  int64 `json:"first_instalment"`
	Floor            int64 `json:"floor"`
	Shortfall        int64 `json:"shortfall"`
	PenalTax         int64 `json:"penal_tax"`
	RevisedSecond    int64 `json:"revised_second"`
	RevisionRequired bool  `json:"revision_required"`
}

// AccuracyShield checks an estimate of the year's tax against the projection: below 90% of it, the shortfall would
// attract a 20% penal tax, so the estimate must be revised and the second instalment pays the projection less the
// first instalment.
func AccuracyShield(estimate, projection, firstInstalment int64) Shield {
	s := Shield{Estimate: estimate, Projection: projection, FirstInstalment: firstInstalment,
		Floor: (projection*accuracyFloorBP + basisPoints/2) / basisPoints, RevisedSecond: max(projection-firstInstalment, 0)}
	if estimate < s.Floor {
		s.RevisionRequired = true
		s.Shortfall = s.Floor - estimate
		s.PenalTax = (s.Shortfall*penalTaxBP + basisPoints/2) / basisPoints
	}
	return s
}

const (
	// RuleTaxRevision is a month 11 projection the month 6 estimate falls below 90% of.
	RuleTaxRevision = "TAX_REVISION_REQUIRED"
	// RuleTaxReserve is a tax reserve bank (1008) that can't pay the revised second instalment.
	RuleTaxReserve = "TAX_RESERVE_SHORT"

	stageFirst, stageSecond = "M6", "M11"
	firstMonth, firstDay    = 6, 15
	secondMonth, secondDay  = 11, 10
)

// provisionalStage is the provisional audit due on day, if any: month 6 from day 15, month 11 from day 10.
func provisionalStage(day time.Time) (string, int) {
	m := monthsBetween(fiscalStart(day), day) + 1
	switch {
	case m == firstMonth && day.Day() >= firstDay:
		return stageFirst, m
	case m == secondMonth && day.Day() >= secondDay:
		return stageSecond, m
	}
	return "", m
}

// provisionalFindings runs the provisional audit due on day, once a fiscal year each, and answers its blockers. It
// projects the year's tax from the months before day's month; month 6 makes that the estimate, with half as the first
// instalment, and month 11 shields it.
func provisionalFindings(ctx context.Context, tx pgx.Tx, day time.Time, only string) ([]AuditException, error) {
	stage, m := provisionalStage(day)
	if stage == "" {
		return nil, nil
	}
	fy := FiscalYear(day)
	var done bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM cit_provisional_audits WHERE fiscal_year = $1 AND stage = $2)`, fy, stage).Scan(&done); err != nil || done {
		return nil, err
	}
	actual := m - 1
	p, err := CorporateTaxYTD(ctx, tx, fiscalStart(day).AddDate(0, actual-1, 0), only)
	if err != nil {
		return nil, err
	}
	projection := (p.TaxYTD*monthsInYear + int64(actual)/2) / int64(actual)
	if stage == stageFirst {
		_, err := tx.Exec(ctx, `INSERT INTO cit_provisional_audits (fiscal_year, stage, day, months_actual, tax_ytd_ugx, projection_ugx, estimate_ugx,
			first_instalment_ugx) VALUES ($1, $2, $3, $4, $5, $6, $6, $7)`, fy, stage, day, actual, p.TaxYTD, projection, (projection+1)/2)
		if err != nil {
			return nil, fmt.Errorf("record the month 6 provisional audit: %w", err)
		}
		return nil, nil
	}
	return shieldFindings(ctx, tx, day, fy, actual, p.TaxYTD, projection, only)
}

// shieldFindings records month 11's check of the month 6 estimate and the tax reserve, raising what blocks.
func shieldFindings(ctx context.Context, tx pgx.Tx, day time.Time, fy string, actual int, taxYTD, projection int64, only string) ([]AuditException, error) {
	var estimate, first int64
	err := tx.QueryRow(ctx, `SELECT estimate_ugx, first_instalment_ugx FROM cit_provisional_audits WHERE fiscal_year = $1 AND stage = $2`,
		fy, stageFirst).Scan(&estimate, &first)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("the month 6 estimate: %w", err)
	}
	// The first instalment actually paid, once it is recorded.
	var paid int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		WHERE e.idempotency_key = $1 AND l.account_code = $2`, instalmentKey(fy, 1), CorporateTaxPayable).Scan(&paid); err != nil {
		return nil, fmt.Errorf("the first instalment paid: %w", err)
	}
	if paid > 0 {
		first = paid
	}
	s := AccuracyShield(estimate, projection, first)
	var reserve int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint FROM journal_lines l
		JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_code = $1 AND e.entry_date <= $2 AND starts_with(e.idempotency_key, $3)`,
		TaxReserveBank, day, only).Scan(&reserve); err != nil {
		return nil, fmt.Errorf("the tax reserve: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO cit_provisional_audits (fiscal_year, stage, day, months_actual, tax_ytd_ugx, projection_ugx, estimate_ugx,
		first_instalment_ugx, floor_ugx, shortfall_ugx, penal_tax_ugx, revised_second_ugx, reserve_ugx, revision_required)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`, fy, stageSecond, day, actual, taxYTD, projection, estimate, first,
		s.Floor, s.Shortfall, s.PenalTax, s.RevisedSecond, reserve, s.RevisionRequired); err != nil {
		return nil, fmt.Errorf("record the month 11 provisional audit: %w", err)
	}
	var found []AuditException
	if s.RevisionRequired {
		found = append(found, AuditException{Rule: RuleTaxRevision, Severity: SeverityP1, Variance: s.Shortfall, Details: map[string]any{
			"fiscal_year": fy, "estimate": estimate, "projection": projection, "floor": s.Floor, "penal_tax": s.PenalTax, "revised_second": s.RevisedSecond}})
	}
	if reserve < s.RevisedSecond {
		found = append(found, AuditException{Rule: RuleTaxReserve, Severity: SeverityP1, Variance: s.RevisedSecond - reserve,
			Details: map[string]any{"fiscal_year": fy, "reserve": reserve, "revised_second": s.RevisedSecond}})
	}
	return found, nil
}

// Corporate tax instalments paid to URA (phase 27j): the first and second provisional instalments and the final
// balance, each once a fiscal year, paid from the tax reserve bank.
const (
	FinalInstalment       = 3
	corporateTaxPaySource = "corporate_tax_payment"
	maxPRN                = 40
)

var (
	ErrCITInstalment = errors.New("record instalment 1, 2 or 3 (the final balance) of a fiscal year, with its PRN, the day it was paid in the year or after, and an amount above zero")
	ErrCITPaid       = errors.New("that instalment is already recorded")
)

// CorporateTaxPayment is one instalment paid to URA.
type CorporateTaxPayment struct {
	Instalment int       `json:"instalment"`
	PRN        string    `json:"prn"`
	PaidOn     time.Time `json:"paid_on"`
	Amount     int64     `json:"amount_ugx"`
}

// FiscalYearStart is the 1 July that starts a fiscal year named like FY2026-27; false when fy isn't one.
func FiscalYearStart(fy string) (time.Time, bool) {
	var y, next int
	if n, err := fmt.Sscanf(fy, "FY%4d-%2d", &y, &next); err != nil || n != 2 || len(fy) != len("FY2026-27") || (y+1)%100 != next {
		return time.Time{}, false
	}
	return time.Date(y, time.July, 1, 0, 0, 0, 0, time.UTC), true
}

func instalmentKey(fy string, n int) string { return fmt.Sprintf("cit:instalment:%s:%d", fy, n) }

// PayCorporateTax records an instalment paid under its PRN: Dr 2310, Cr 1008 on the day paid. by is the admin who
// records it.
func PayCorporateTax(ctx context.Context, tx pgx.Tx, fy string, n int, prn string, paid time.Time, amount, by int64) (CorporateTaxPayment, error) {
	prn = strings.TrimSpace(prn)
	start, ok := FiscalYearStart(fy)
	if !ok || n < 1 || n > FinalInstalment || prn == "" || len(prn) > maxPRN || amount <= 0 || paid.Before(start) {
		return CorporateTaxPayment{}, ErrCITInstalment
	}
	key := instalmentKey(fy, n)
	if _, done, err := byKey(ctx, tx, key); err != nil || done {
		if err == nil {
			err = ErrCITPaid
		}
		return CorporateTaxPayment{}, err
	}
	_, err := Post(ctx, tx, Entry{Key: key, Stream: Settlement, Date: paid, Description: fmt.Sprintf("Corporate tax instalment %d, %s", n, fy),
		SourceType: corporateTaxPaySource, SourceID: fy, PostedBy: &by, Metadata: map[string]any{"instalment": n, "ura_prn": prn},
		Lines: lines(Line{Account: CorporateTaxPayable, Debit: amount}, Line{Account: TaxReserveBank, Credit: amount})})
	if err != nil {
		return CorporateTaxPayment{}, fmt.Errorf("post the corporate tax instalment: %w", err)
	}
	return CorporateTaxPayment{Instalment: n, PRN: prn, PaidOn: paid, Amount: amount}, nil
}

// CorporateTaxPayments are a fiscal year's instalments paid, in order.
func CorporateTaxPayments(ctx context.Context, tx pgx.Tx, fy string) ([]CorporateTaxPayment, error) {
	rows, err := tx.Query(ctx, `SELECT (e.metadata->>'instalment')::int, e.metadata->>'ura_prn', e.entry_date, sum(l.debit_minor)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id AND l.account_code = $2
		WHERE e.source_type = $3 AND e.source_id = $1 GROUP BY e.id ORDER BY 1`, fy, CorporateTaxPayable, corporateTaxPaySource)
	if err != nil {
		return nil, fmt.Errorf("the corporate tax instalments: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (CorporateTaxPayment, error) {
		var p CorporateTaxPayment
		err := r.Scan(&p.Instalment, &p.PRN, &p.PaidOn, &p.Amount)
		return p, err
	})
}

// ProvisionalAudit is one recorded month 6 or month 11 audit.
type ProvisionalAudit struct {
	Stage            string    `json:"stage"`
	Day              time.Time `json:"day"`
	MonthsActual     int       `json:"months_actual"`
	TaxYTD           int64     `json:"tax_ytd_ugx"`
	Projection       int64     `json:"projection_ugx"`
	Estimate         int64     `json:"estimate_ugx"`
	FirstInstalment  int64     `json:"first_instalment_ugx"`
	Floor            int64     `json:"floor_ugx"`
	Shortfall        int64     `json:"shortfall_ugx"`
	PenalTax         int64     `json:"penal_tax_ugx"`
	RevisedSecond    int64     `json:"revised_second_ugx"`
	Reserve          int64     `json:"reserve_ugx"`
	RevisionRequired bool      `json:"revision_required"`
}

// ProvisionalAudits are a fiscal year's provisional audits so far.
func ProvisionalAudits(ctx context.Context, tx pgx.Tx, fy string) ([]ProvisionalAudit, error) {
	rows, err := tx.Query(ctx, `SELECT stage, day, months_actual, tax_ytd_ugx, projection_ugx, estimate_ugx, first_instalment_ugx, floor_ugx,
		shortfall_ugx, penal_tax_ugx, revised_second_ugx, reserve_ugx, revision_required FROM cit_provisional_audits WHERE fiscal_year = $1 ORDER BY day`, fy)
	if err != nil {
		return nil, fmt.Errorf("the provisional audits: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (ProvisionalAudit, error) {
		var a ProvisionalAudit
		err := r.Scan(&a.Stage, &a.Day, &a.MonthsActual, &a.TaxYTD, &a.Projection, &a.Estimate, &a.FirstInstalment, &a.Floor, &a.Shortfall,
			&a.PenalTax, &a.RevisedSecond, &a.Reserve, &a.RevisionRequired)
		return a, err
	})
}

// Deductibility of Maple's bills (the audit and tax spec, section 6.2).
const (
	// NoTINLimitUGX is the largest single payment deductible from a supplier without a TIN.
	NoTINLimitUGX = 5_000_000
	donationCapBP = 500

	TreatmentDeductible = "deductible"
	TreatmentDonation   = "donation"
)

// BillTreatments are the tax treatments a bill can be given.
var BillTreatments = map[string]bool{TreatmentDeductible: true, "capital": true, "private": true, "entertainment": true,
	"fines_penalties": true, "income_tax": true, TreatmentDonation: true, "reserve_recoverable": true}

// BillDeductibility says whether a bill is deducted in full and, if not, why: its treatment, a payment above
// UGX 5,000,000 to a supplier without a TIN (no_tin), or an EFRIS-bound supplier's bill without its FDN (no_efris).
// A donation is deducted up to its cap.
func BillDeductibility(treatment, tin, fdn string, efrisBound bool, amount int64) (bool, string) {
	switch {
	case tin == "" && amount > NoTINLimitUGX:
		return false, "no_tin"
	case efrisBound && fdn == "":
		return false, "no_efris"
	case treatment != TreatmentDeductible:
		return false, treatment
	}
	return true, ""
}

// billDisallowedSQL is BillDeductibility's refusal in SQL, for a maple_expenses row x.
const billDisallowedSQL = `(x.supplier_tin = '' AND x.amount_ugx > 5000000 OR x.efris_bound AND x.efris_fdn = '')`

// billAddBacks sets the year to date's non-deductible bills on p and answers the donations, both as their net
// expense in the ledger (a capitalised bill nets to nothing).
func billAddBacks(ctx context.Context, tx pgx.Tx, start, through time.Time, only string, p *TaxProvision) (int64, error) {
	var donations int64
	err := tx.QueryRow(ctx, `SELECT
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE `+billDisallowedSQL+` OR x.tax_treatment NOT IN ($4, $5)), 0)::bigint,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE NOT `+billDisallowedSQL+` AND x.tax_treatment = $5), 0)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		JOIN chart_of_accounts a ON a.code = l.account_code AND a.account_type = 'expense'
		JOIN maple_expenses x ON x.ref = e.source_id
		WHERE e.source_type IN ('maple_expense', 'asset_capitalisation') AND e.entry_date BETWEEN $2 AND $3 AND starts_with(e.idempotency_key, $1)`,
		only, start, through, TreatmentDeductible, TreatmentDonation).Scan(&p.NonDeductible, &donations)
	if err != nil {
		return 0, fmt.Errorf("the bills tax doesn't deduct: %w", err)
	}
	return donations, nil
}
