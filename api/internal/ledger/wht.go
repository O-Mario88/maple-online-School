package ledger

// The WHT ledger and its monthly cycle (Edwin's audit and WHT spec, 12 Dec 2026, sections 4.3 and 7; phases 27e and
// 27g). Each payout's withholding is one row. On the 1st the past month's rows are locked, and their total must equal
// the month's credits to 2300 and 2305. By the 5th the URA schedule is exported; by the 15th the PRN is paid from
// the tax reserve bank (Dr 2300, Dr 2305, Cr 1008) and recorded on every row, which puts it on each teacher's
// statement.

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	ErrWHTMonthOpen = errors.New("the WHT month isn't over and locked yet")
	ErrWHTMismatch  = errors.New("the WHT ledger doesn't match the month's credits to 2300 and 2305")
	ErrWHTPRN       = errors.New("a remittance needs URA's payment registration number (PRN)")
	ErrWHTRemitted  = errors.New("the WHT month is already remitted")
	ErrWHTNothing   = errors.New("the WHT month has nothing to remit")
)

// WHTRecord is one payout's withholding as it is paid: to a teacher, or on one of Maple's bills (ExpenseRef, with
// the supplier's name as Payee).
type WHTRecord struct {
	Key        string
	Teacher    int64
	ExpenseRef string
	Payee      string
	PaidOn     time.Time
	Profile    TaxProfile
	Gross      int64
	WHT        WHT
}

// RecordWHT writes a payout's WHT ledger row, once.
func RecordWHT(ctx context.Context, tx pgx.Tx, r WHTRecord) error {
	day := time.Date(r.PaidOn.Year(), r.PaidOn.Month(), r.PaidOn.Day(), 0, 0, 0, 0, time.UTC)
	_, err := tx.Exec(ctx, `INSERT INTO wht_ledgers (entry_key, teacher_id, expense_ref, payee_name, paid_on, tax_month, classification,
			tin, gross_ugx, vat_ugx, base_ugx, rate_bp, wht_ugx, net_ugx, account_code)
		VALUES ($1, NULLIF($2::bigint, 0), NULLIF($13, ''), $14, $3, date_trunc('month', $3::date)::date, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		ON CONFLICT (entry_key) DO NOTHING`,
		r.Key, r.Teacher, day, r.Profile.Class, r.Profile.TIN, r.Gross, r.WHT.VAT, r.WHT.Base, r.WHT.RateBP, r.WHT.Amount,
		r.Gross-r.WHT.Amount, r.WHT.Account, r.ExpenseRef, r.Payee)
	if err != nil {
		return fmt.Errorf("WHT ledger %s: %w", r.Key, err)
	}
	return nil
}

// WHTMonth is a month of withholding: what its rows hold in each account, and where its cycle has reached.
type WHTMonth struct {
	Month       time.Time  `json:"month"`
	Rows        int        `json:"rows"`
	Resident    int64      `json:"resident_ugx"`
	NonResident int64      `json:"non_resident_ugx"`
	Unlocked    int        `json:"unlocked"`
	LockedAt    *time.Time `json:"locked_at"`
	PRN         string     `json:"ura_prn"`
	RemittedAt  *time.Time `json:"remitted_at"`
}

// firstOf is the first day of t's month.
func firstOf(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
}

// WHTMonthOf reads a month's WHT rows.
func WHTMonthOf(ctx context.Context, tx pgx.Tx, month time.Time) (WHTMonth, error) {
	m := WHTMonth{Month: firstOf(month)}
	var prn *string
	err := tx.QueryRow(ctx, `SELECT count(*)::int,
			COALESCE(sum(wht_ugx) FILTER (WHERE account_code = $2), 0)::bigint,
			COALESCE(sum(wht_ugx) FILTER (WHERE account_code = $3), 0)::bigint,
			(count(*) FILTER (WHERE locked_at IS NULL))::int, max(locked_at), max(ura_prn), max(remitted_at)
		FROM wht_ledgers WHERE tax_month = $1`, m.Month, WithholdingTax, WithholdingNonResident).
		Scan(&m.Rows, &m.Resident, &m.NonResident, &m.Unlocked, &m.LockedAt, &prn, &m.RemittedAt)
	if err != nil {
		return m, fmt.Errorf("read the WHT month: %w", err)
	}
	if prn != nil {
		m.PRN = *prn
	}
	if m.Unlocked > 0 {
		m.LockedAt = nil
	}
	return m, nil
}

// WHTMonths lists the latest months that have withholding, newest first.
func WHTMonths(ctx context.Context, tx pgx.Tx, limit int) ([]WHTMonth, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT tax_month FROM wht_ledgers ORDER BY tax_month DESC LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("list the WHT months: %w", err)
	}
	months, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	if err != nil {
		return nil, fmt.Errorf("list the WHT months: %w", err)
	}
	out := make([]WHTMonth, 0, len(months))
	for _, mo := range months {
		m, err := WHTMonthOf(ctx, tx, mo)
		if err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, nil
}

// LockWHTMonth locks a month's rows once the month is over (as of now), after checking that they hold exactly what
// the ledger credited to 2300 and 2305 in the month. Locking a locked month again changes nothing.
func LockWHTMonth(ctx context.Context, tx pgx.Tx, month, now time.Time) (WHTMonth, error) {
	start := firstOf(month)
	if now.Before(start.AddDate(0, 1, 0)) {
		return WHTMonth{}, ErrWHTMonthOpen
	}
	m, err := WHTMonthOf(ctx, tx, start)
	if err != nil {
		return m, err
	}
	var resident, nonResident int64
	err = tx.QueryRow(ctx, `SELECT COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code = $3), 0)::bigint,
			COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code = $4), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.entry_date >= $1 AND e.entry_date < $2 AND l.account_code IN ($3, $4)`,
		start, start.AddDate(0, 1, 0), WithholdingTax, WithholdingNonResident).Scan(&resident, &nonResident)
	if err != nil {
		return m, fmt.Errorf("the month's withholding credits: %w", err)
	}
	if resident != m.Resident || nonResident != m.NonResident {
		return m, fmt.Errorf("%w: rows hold %d and %d, the ledger credited %d to 2300 and %d to 2305",
			ErrWHTMismatch, m.Resident, m.NonResident, resident, nonResident)
	}
	if _, err := tx.Exec(ctx, `UPDATE wht_ledgers SET locked_at = $2 WHERE tax_month = $1 AND locked_at IS NULL`, start, now); err != nil {
		return m, fmt.Errorf("lock the WHT month: %w", err)
	}
	return WHTMonthOf(ctx, tx, start)
}

// WHTScheduleRow is one line of URA's WHT schedule.
type WHTScheduleRow struct {
	TIN       string
	Name      string
	Residency string
	Nature    string
	PaidOn    time.Time
	Base      int64
	RateBP    int64
	Amount    int64
}

// WHTSchedule is a locked month's URA schedule, one line per payout: the payee, residency, the nature of the
// payment, the date, the VAT-exclusive base, the rate and the tax.
func WHTSchedule(ctx context.Context, tx pgx.Tx, month time.Time) ([]WHTScheduleRow, error) {
	m, err := WHTMonthOf(ctx, tx, month)
	if err != nil {
		return nil, err
	}
	if m.Rows > 0 && m.LockedAt == nil {
		return nil, ErrWHTMonthOpen
	}
	rows, err := tx.Query(ctx, `SELECT w.tin, COALESCE(NULLIF(u.full_name, ''), u.email, w.payee_name),
			CASE WHEN w.classification = 'NON_RESIDENT' THEN 'NON_RESIDENT' ELSE 'RESIDENT' END,
			CASE WHEN w.classification = 'NON_RESIDENT' THEN 'NON_RESIDENT_SERVICES' ELSE 'PROFESSIONAL_FEES' END,
			w.paid_on, w.base_ugx, w.rate_bp::bigint, w.wht_ugx
		FROM wht_ledgers w LEFT JOIN accounts_user u ON u.id = w.teacher_id
		WHERE w.tax_month = $1 ORDER BY w.account_code, w.paid_on, w.id`, m.Month)
	if err != nil {
		return nil, fmt.Errorf("the WHT schedule: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (WHTScheduleRow, error) {
		var s WHTScheduleRow
		err := r.Scan(&s.TIN, &s.Name, &s.Residency, &s.Nature, &s.PaidOn, &s.Base, &s.RateBP, &s.Amount)
		return s, err
	})
}

// RemitWHT records the PRN payment of a locked month: it posts Dr 2300, Dr 2305, Cr 1008 on the day paid and puts
// the PRN on every row, once. by is the admin who records it (0 for none).
func RemitWHT(ctx context.Context, tx pgx.Tx, month time.Time, prn string, at time.Time, by int64) (WHTMonth, error) {
	prn = strings.TrimSpace(prn)
	m, err := WHTMonthOf(ctx, tx, month)
	if err != nil {
		return m, err
	}
	switch {
	case m.RemittedAt != nil:
		return m, ErrWHTRemitted
	case m.Rows == 0:
		return m, ErrWHTNothing
	case m.LockedAt == nil:
		return m, ErrWHTMonthOpen
	case prn == "" || len(prn) > 40:
		return m, ErrWHTPRN
	}
	e := Entry{Key: "wht:remit:" + m.Month.Format("2006-01"), Stream: Settlement, Date: at,
		Description: "WHT remitted to URA for " + m.Month.Format("January 2006"), SourceType: "wht_remittance", SourceID: prn,
		Metadata: map[string]any{"ura_prn": prn, "resident": m.Resident, "non_resident": m.NonResident},
		Lines: lines(Line{Account: WithholdingTax, Debit: m.Resident}, Line{Account: WithholdingNonResident, Debit: m.NonResident},
			Line{Account: TaxReserveBank, Credit: m.Resident + m.NonResident})}
	if by != 0 {
		e.PostedBy = &by
	}
	if _, err := Post(ctx, tx, e); err != nil {
		return m, fmt.Errorf("post the WHT remittance: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE wht_ledgers SET ura_prn = $2, remitted_at = $3 WHERE tax_month = $1`, m.Month, prn, at); err != nil {
		return m, fmt.Errorf("record the WHT remittance: %w", err)
	}
	return WHTMonthOf(ctx, tx, m.Month)
}
