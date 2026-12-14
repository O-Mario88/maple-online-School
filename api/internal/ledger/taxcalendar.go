package ledger

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Maple's tax calendar (Edwin's tax alerts spec, 12 Dec 2026; phase 28a). Each statutory deadline becomes an
// obligation, made 90 days ahead, owned by roles; its liability and payment are read from the ledger, and it is done
// only when filed, paid and verified by a second person (tax_obligations, migration 00173).

const (
	ObligationWHT      = "WHT_MONTHLY"
	ObligationVAT      = "VAT_MONTHLY"
	ObligationCITM6    = "CIT_PROVISIONAL_M6"
	ObligationCITM12   = "CIT_PROVISIONAL_M12"
	ObligationCITFinal = "CIT_FINAL_ANNUAL"

	RoleAccountant     = "ACCOUNTANT"
	RoleTaxOfficer     = "TAX_OFFICER"
	RoleFinanceManager = "FINANCE_MANAGER"
	RoleCFO            = "CFO"
	RoleCEO            = "CEO"

	StatusVerified = "COMPLETED_VERIFIED"

	// ObligationHorizonDays is how far ahead obligations are made; AlertLeadDays is how long before the effective
	// deadline alerts start.
	ObligationHorizonDays = 90
	AlertLeadDays         = 30
	monthlyDueDay         = 15
	finalReturnMonths     = 6
)

// ObligationRoles are the roles each obligation belongs to (the spec's section 2). VAT joined with Maple's VAT
// registration (14 Dec 2026); PAYE and NSSF join when Maple's payroll posts to the ledger.
var ObligationRoles = map[string][]string{
	ObligationWHT:      {RoleAccountant},
	ObligationVAT:      {RoleAccountant, RoleTaxOfficer},
	ObligationCITM6:    {RoleAccountant, RoleFinanceManager},
	ObligationCITM12:   {RoleFinanceManager, RoleCFO},
	ObligationCITFinal: {RoleFinanceManager, RoleCFO},
}

// Easter is Easter Sunday of year (the anonymous Gregorian computus).
func Easter(year int) time.Time {
	a, b, c := year%19, year/100, year%100
	d, e := b/4, b%4
	f := (b + 8) / 25
	g := (b - f + 1) / 3
	h := (19*a + b - d - g + 15) % 30
	i, k := c/4, c%4
	l := (32 + 2*e + 2*i - h - k) % 7
	m := (a + 11*h + 22*l) / 451
	month := (h + l - 7*m + 114) / 31
	return time.Date(year, time.Month(month), (h+l-7*m+114)%31+1, 0, 0, 0, 0, time.UTC)
}

// fixedHoliday is a public holiday on the same date every year (the Public Holidays Act, as amended).
var fixedHolidays = []struct {
	month time.Month
	day   int
}{
	{time.January, 1}, {time.January, 26}, {time.February, 16}, {time.March, 8}, {time.May, 1},
	{time.June, 3}, {time.June, 9}, {time.October, 9}, {time.December, 25}, {time.December, 26},
}

// isHoliday says whether d is a fixed-date holiday, Good Friday, Easter Monday or one of gazetted.
func isHoliday(d time.Time, gazetted map[time.Time]string) bool {
	if _, ok := gazetted[d]; ok {
		return true
	}
	for _, h := range fixedHolidays {
		if d.Month() == h.month && d.Day() == h.day {
			return true
		}
	}
	easter := Easter(d.Year())
	return d.Equal(easter.AddDate(0, 0, -2)) || d.Equal(easter.AddDate(0, 0, 1))
}

// EffectiveDue is the business day on or before due: weekends and public holidays count down to the day before.
func EffectiveDue(due time.Time, gazetted map[time.Time]string) time.Time {
	d := time.Date(due.Year(), due.Month(), due.Day(), 0, 0, 0, 0, time.UTC)
	for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday || isHoliday(d, gazetted) {
		d = d.AddDate(0, 0, -1)
	}
	return d
}

// StatutoryDue is an obligation's deadline in law: a monthly tax (WHT or VAT, period 2026-11) on the 15th of the next month; the
// first provisional corporate tax (period FY2026-27) on 31 December, the second on 30 June, the final return six
// months after the year ends.
func StatutoryDue(kind, period string) (time.Time, bool) {
	if kind == ObligationWHT || kind == ObligationVAT {
		month, err := time.Parse("2006-01", period)
		if err != nil || strings.HasPrefix(period, "FY") {
			return time.Time{}, false
		}
		return time.Date(month.Year(), month.Month()+1, monthlyDueDay, 0, 0, 0, 0, time.UTC), true
	}
	start, ok := FiscalYearStart(period)
	if !ok {
		return time.Time{}, false
	}
	switch kind {
	case ObligationCITM6:
		return start.AddDate(0, 6, -1), true
	case ObligationCITM12:
		return start.AddDate(1, 0, -1), true
	case ObligationCITFinal:
		return start.AddDate(1, finalReturnMonths, -1), true
	}
	return time.Time{}, false
}

// GazettedHolidays are the holidays kept in public_holidays (Idd, election days) between from and to.
func GazettedHolidays(ctx context.Context, tx pgx.Tx, from, to time.Time) (map[time.Time]string, error) {
	rows, err := tx.Query(ctx, `SELECT day, name FROM public_holidays WHERE day BETWEEN $1 AND $2`, from, to)
	if err != nil {
		return nil, fmt.Errorf("the gazetted holidays: %w", err)
	}
	defer rows.Close()
	out := map[time.Time]string{}
	for rows.Next() {
		var d time.Time
		var name string
		if err := rows.Scan(&d, &name); err != nil {
			return nil, fmt.Errorf("the gazetted holidays: %w", err)
		}
		out[d] = name
	}
	return out, rows.Err()
}

// obligationsAround are the obligations whose statutory deadline falls between from and to: a VAT return for each
// month from vatFrom's (nil while Maple is not registered).
func obligationsAround(from, to time.Time, vatFrom *time.Time) [][2]string {
	var out [][2]string
	for m := time.Date(from.Year(), from.Month()-1, 1, 0, 0, 0, 0, time.UTC); !m.After(to); m = m.AddDate(0, 1, 0) {
		out = append(out, [2]string{ObligationWHT, m.Format("2006-01")})
		if vatFrom != nil && !m.Before(*vatFrom) {
			out = append(out, [2]string{ObligationVAT, m.Format("2006-01")})
		}
	}
	for y := from.Year() - 2; y <= to.Year(); y++ {
		fy := FiscalYear(time.Date(y, time.July, 1, 0, 0, 0, 0, time.UTC))
		for _, kind := range []string{ObligationCITM6, ObligationCITM12, ObligationCITFinal} {
			out = append(out, [2]string{kind, fy})
		}
	}
	var due [][2]string
	for _, o := range out {
		if d, ok := StatutoryDue(o[0], o[1]); ok && !d.Before(from) && !d.After(to) {
			due = append(due, o)
		}
	}
	return due
}

// ScheduleObligations makes every obligation due from today to 90 days ahead that isn't made yet, and answers how
// many it made.
func ScheduleObligations(ctx context.Context, tx pgx.Tx, today time.Time) (int, error) {
	to := today.AddDate(0, 0, ObligationHorizonDays)
	gazetted, err := GazettedHolidays(ctx, tx, today.AddDate(0, 0, -AlertLeadDays), to)
	if err != nil {
		return 0, err
	}
	vat, err := vatFrom(ctx, tx)
	if err != nil {
		return 0, err
	}
	made := 0
	for _, o := range obligationsAround(today, to, vat) {
		due, _ := StatutoryDue(o[0], o[1])
		effective := EffectiveDue(due, gazetted)
		tag, err := tx.Exec(ctx, `INSERT INTO tax_obligations (obligation_type, period, statutory_due, effective_due, alert_start, roles)
			VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (obligation_type, period) DO NOTHING`,
			o[0], o[1], due, effective, effective.AddDate(0, 0, -AlertLeadDays), ObligationRoles[o[0]])
		if err != nil {
			return made, fmt.Errorf("make the %s %s obligation: %w", o[0], o[1], err)
		}
		made += int(tag.RowsAffected())
	}
	return made, redateObligations(ctx, tx)
}

// redateObligations moves the open obligations' effective deadlines for holidays gazetted since they were made.
func redateObligations(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT id, statutory_due, effective_due FROM tax_obligations WHERE status <> $1`, StatusVerified)
	if err != nil {
		return fmt.Errorf("the open deadlines: %w", err)
	}
	type deadline struct {
		id             int64
		due, effective time.Time
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (d deadline, err error) { err = r.Scan(&d.id, &d.due, &d.effective); return })
	if err != nil || len(list) == 0 {
		return err
	}
	from, to := list[0].due, list[0].due
	for _, d := range list {
		from, to = minTime(from, d.due), maxTime(to, d.due)
	}
	gazetted, err := GazettedHolidays(ctx, tx, from.AddDate(0, 0, -AlertLeadDays), to)
	if err != nil {
		return err
	}
	for _, d := range list {
		if effective := EffectiveDue(d.due, gazetted); !effective.Equal(d.effective) {
			if _, err := tx.Exec(ctx, `UPDATE tax_obligations SET effective_due = $2, alert_start = $3 WHERE id = $1`,
				d.id, effective, effective.AddDate(0, 0, -AlertLeadDays)); err != nil {
				return fmt.Errorf("redate obligation %d: %w", d.id, err)
			}
		}
	}
	return nil
}

func minTime(a, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}
	return a
}

func maxTime(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}
	return a
}

// obligationPayment is what the ledger says an obligation owes and what paid it.
type obligationPayment struct {
	liability int64
	entryKey  *string
	prn       string
	amount    int64
	paidOn    *time.Time
}

// paymentOf reads the entry under key: what it took off the given accounts, its PRN and its date.
func paymentOf(ctx context.Context, tx pgx.Tx, key string, accounts []string) (obligationPayment, error) {
	var p obligationPayment
	var date time.Time
	err := tx.QueryRow(ctx, `SELECT e.entry_date, COALESCE(e.metadata->>'ura_prn', e.source_id, ''),
			(SELECT COALESCE(sum(debit_minor - credit_minor), 0)::bigint FROM journal_lines WHERE entry_id = e.id AND account_code = ANY($2))
		FROM journal_entries e WHERE e.idempotency_key = $1`, key, accounts).Scan(&date, &p.prn, &p.amount)
	if errors.Is(err, pgx.ErrNoRows) {
		return obligationPayment{}, nil
	}
	if err != nil {
		return p, fmt.Errorf("the payment %s: %w", key, err)
	}
	p.entryKey, p.paidOn = &key, &date
	return p, nil
}

// ledgerPosition reads an obligation's liability and payment from the ledger.
func ledgerPosition(ctx context.Context, tx pgx.Tx, kind, period string, today time.Time) (obligationPayment, error) {
	var liability int64
	var key string
	accounts := []string{CorporateTaxPayable}
	switch kind {
	case ObligationWHT:
		month, _ := time.Parse("2006-01", period)
		if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(wht_ugx), 0)::bigint FROM wht_ledgers WHERE tax_month = $1`, month).Scan(&liability); err != nil {
			return obligationPayment{}, fmt.Errorf("the month's WHT: %w", err)
		}
		key, accounts = "wht:remit:"+period, []string{WithholdingTax, WithholdingNonResident}
	case ObligationVAT:
		month, _ := time.Parse("2006-01", period)
		owed, err := VATForMonth(ctx, tx, month)
		if err != nil {
			return obligationPayment{}, err
		}
		liability, key, accounts = max(owed, 0), vatRemitKey(month), []string{VATOutput}
	case ObligationCITM6, ObligationCITM12:
		if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT CASE WHEN stage = 'M11' AND revised_second_ugx > 0 THEN revised_second_ugx
				ELSE first_instalment_ugx END FROM cit_provisional_audits WHERE fiscal_year = $1 AND stage = ANY($2) ORDER BY day DESC, id DESC LIMIT 1), 0)`,
			period, map[string][]string{ObligationCITM6: {"M6"}, ObligationCITM12: {"M6", "M11"}}[kind]).Scan(&liability); err != nil {
			return obligationPayment{}, fmt.Errorf("the provisional instalment: %w", err)
		}
		key = instalmentKey(period, map[string]int{ObligationCITM6: 1, ObligationCITM12: 2}[kind])
	case ObligationCITFinal:
		start, _ := FiscalYearStart(period)
		if !today.Before(start.AddDate(1, 0, 0)) {
			p, err := CorporateTaxYTD(ctx, tx, start.AddDate(0, 11, 0), "")
			if err != nil {
				return obligationPayment{}, err
			}
			var paid int64
			if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
				WHERE e.idempotency_key IN ($1, $2) AND l.account_code = $3`, instalmentKey(period, 1), instalmentKey(period, 2), CorporateTaxPayable).Scan(&paid); err != nil {
				return obligationPayment{}, fmt.Errorf("the provisional instalments paid: %w", err)
			}
			liability = max(p.TaxYTD-paid, 0)
		}
		key = instalmentKey(period, FinalInstalment)
	default:
		return obligationPayment{}, fmt.Errorf("no ledger position for %s", kind)
	}
	p, err := paymentOf(ctx, tx, key, accounts)
	p.liability = liability
	return p, err
}

// RefreshObligations reads every open obligation's liability and payment from the ledger and sets its status.
func RefreshObligations(ctx context.Context, tx pgx.Tx, today time.Time) error {
	rows, err := tx.Query(ctx, `SELECT id, obligation_type, period FROM tax_obligations WHERE status <> $1 ORDER BY id FOR UPDATE`, StatusVerified)
	if err != nil {
		return fmt.Errorf("the open obligations: %w", err)
	}
	type open struct {
		id           int64
		kind, period string
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (o open, err error) { err = r.Scan(&o.id, &o.kind, &o.period); return })
	if err != nil {
		return fmt.Errorf("the open obligations: %w", err)
	}
	for _, o := range list {
		p, err := ledgerPosition(ctx, tx, o.kind, o.period, today)
		if err != nil {
			return err
		}
		paid := p.entryKey != nil && p.amount == p.liability
		if _, err := tx.Exec(ctx, `UPDATE tax_obligations SET liability_ugx = $2, payment_entry_key = $3, ura_prn = $4, amount_paid_ugx = $5, paid_at = $6,
				status = CASE
					WHEN filed_at IS NOT NULL AND ((nil_return AND $2::bigint = 0) OR ($7::boolean AND NOT nil_return)) THEN 'AWAITING_VERIFICATION'
					WHEN filed_at IS NOT NULL THEN 'RETURN_FILED_UNPAID'
					WHEN $7::boolean THEN 'PAID_UNFILED'
					ELSE 'PENDING' END
			WHERE id = $1`, o.id, p.liability, p.entryKey, p.prn, p.amount, p.paidOn, paid); err != nil {
			return fmt.Errorf("refresh obligation %d: %w", o.id, err)
		}
	}
	return nil
}
