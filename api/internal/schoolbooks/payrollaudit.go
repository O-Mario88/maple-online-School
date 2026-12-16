package schoolbooks

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/payroll"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The school's Tier 1 payroll audit (Edwin's school payroll spec, section 4; phase 29d), run on demand and before
// every payday. P1 findings block payday: staff without an NSSF number or, paying PAYE, a TIN; a statutory reserve
// short of what is withheld and not yet remitted; a remittance past its deadline (the 15th of the next month, brought
// forward to the business day before a weekend or public holiday). P2 findings are for review: one payout account
// shared by several staff, and a pay rise above 20% from one approved run to the next.

// PayrollFinding is one thing the audit found.
type PayrollFinding struct {
	Code     string `json:"code"`
	Severity string `json:"severity"`
	Detail   string `json:"detail"`
	Variance int64  `json:"variance_ugx"`
}

const (
	severityP1 = "P1"
	severityP2 = "P2"
	// payRiseLimitPct is the rise from one run to the next above which the audit asks for the HR amendment.
	payRiseLimitPct = 20
	// remitDay is the day of the next month PAYE and NSSF are due.
	remitDay = 15
)

// reserveShortfall is how far the statutory reserve falls short, on day, of the PAYE, NSSF and LST withheld by
// runs approved by then and not yet remitted.
func reserveShortfall(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, school int64, day time.Time) (int64, error) {
	var owed int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.paye_ugx + l.employee_nssf_ugx + l.employer_nssf_ugx + l.lst_ugx), 0)::bigint
		FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id
		WHERE r.school_id = $1 AND r.status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM payroll_remittances m WHERE m.run_id = r.id)
		  AND r.approved_at < ($2::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'`, school, pgtype.Date{Time: day, Valid: true}).Scan(&owed)
	if err != nil || owed == 0 {
		return 0, err
	}
	reserve, missing, err := roleAccount(ctx, q, school, "statutory_reserve", "none")
	if err != nil {
		return 0, err
	}
	var held int64
	if missing == "" {
		b, err := q.AccountBalanceAt(ctx, dbgen.AccountBalanceAtParams{Day: pgtype.Date{Time: day, Valid: true}, AccountID: reserve})
		if err != nil {
			return 0, fmt.Errorf("the statutory reserve: %w", err)
		}
		held = balance(b.Kind, b.OpeningMinor, b.DebitMinor, b.CreditMinor)
	}
	return max(owed-held, 0), nil
}

// payrollFindings runs the audit as of day.
func payrollFindings(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, school int64, day time.Time) ([]PayrollFinding, error) {
	out := []PayrollFinding{}
	staff, err := staffFindings(ctx, tx, school, day)
	if err != nil {
		return nil, err
	}
	out = append(out, staff...)
	if short, err := reserveShortfall(ctx, tx, q, school, day); err != nil {
		return nil, err
	} else if short > 0 {
		out = append(out, PayrollFinding{"RESERVE_SHORTFALL", severityP1,
			fmt.Sprintf("The statutory reserve is UGX %d short of the PAYE, NSSF and LST withheld and not yet remitted.", short), short})
	}
	late, err := overdueRemittances(ctx, tx, school, day)
	if err != nil {
		return nil, err
	}
	out = append(out, late...)
	rises, err := payRises(ctx, tx, school)
	if err != nil {
		return nil, err
	}
	return append(out, rises...), nil
}

// staffFindings checks the active staff register.
func staffFindings(ctx context.Context, tx pgx.Tx, school int64, day time.Time) ([]PayrollFinding, error) {
	rows, err := tx.Query(ctx, `SELECT `+employeeColumns+` FROM institution_employees WHERE school_id = $1 AND active ORDER BY full_name, id`, school)
	if err != nil {
		return nil, fmt.Errorf("staff register: %w", err)
	}
	staff, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Employee, error) { return scanEmployee(row) })
	if err != nil {
		return nil, fmt.Errorf("staff register: %w", err)
	}
	var noNSSF, noTIN []string
	payouts := map[string][]string{}
	rules := map[string]payroll.Rules{}
	for _, e := range staff {
		if e.NSSFNumber == "" {
			noNSSF = append(noNSSF, e.FullName)
		}
		key := e.PayoutChannel + " " + e.PayoutAccount
		payouts[key] = append(payouts[key], e.FullName)
		if e.TIN != "" {
			continue
		}
		rule, seen := rules[e.Residency]
		if !seen {
			if rule, err = payroll.RulesOn(ctx, tx, day, e.Residency); err != nil {
				return nil, err
			}
			rules[e.Residency] = rule
		}
		if rule.PAYE.Tax(e.BaseSalary) > 0 {
			noTIN = append(noTIN, e.FullName)
		}
	}
	var out []PayrollFinding
	if len(noNSSF) > 0 {
		out = append(out, PayrollFinding{"MISSING_NSSF", severityP1, "No NSSF number: " + strings.Join(noNSSF, ", ") + ".", 0})
	}
	if len(noTIN) > 0 {
		out = append(out, PayrollFinding{"MISSING_TIN", severityP1, "No TIN though PAYE is due: " + strings.Join(noTIN, ", ") + ".", 0})
	}
	for _, account := range slices.Sorted(maps.Keys(payouts)) {
		if names := payouts[account]; len(names) > 1 {
			out = append(out, PayrollFinding{"DUPLICATE_PAYOUT", severityP2, "One payout account (" + account + ") for " + strings.Join(names, ", ") + ".", 0})
		}
	}
	return out, nil
}

// overdueRemittances finds approved runs not remitted by their deadline.
func overdueRemittances(ctx context.Context, tx pgx.Tx, school int64, day time.Time) ([]PayrollFinding, error) {
	rows, err := tx.Query(ctx, `SELECT r.month, COALESCE(sum(l.paye_ugx + l.employee_nssf_ugx + l.employer_nssf_ugx + l.lst_ugx), 0)::bigint
		FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id
		WHERE r.school_id = $1 AND r.status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM payroll_remittances m WHERE m.run_id = r.id)
		GROUP BY r.id ORDER BY r.month`, school)
	if err != nil {
		return nil, fmt.Errorf("remittances: %w", err)
	}
	type owed struct {
		Month  time.Time
		Amount int64
	}
	runs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[owed])
	if err != nil || len(runs) == 0 {
		return nil, err
	}
	gazetted, err := ledger.GazettedHolidays(ctx, tx, runs[0].Month, day.AddDate(0, 2, 0))
	if err != nil {
		return nil, err
	}
	var out []PayrollFinding
	for _, r := range runs {
		next := r.Month.AddDate(0, 1, 0)
		due := ledger.EffectiveDue(time.Date(next.Year(), next.Month(), remitDay, 0, 0, 0, 0, time.UTC), gazetted)
		if day.After(due) {
			out = append(out, PayrollFinding{"REMITTANCE_OVERDUE", severityP1, fmt.Sprintf("%s's PAYE and NSSF were due on %s and aren't remitted.",
				r.Month.Format("January 2006"), due.Format("2 January 2006")), r.Amount})
		}
	}
	return out, nil
}

// payRises finds pay rises above the limit from each employee's previous approved run to the latest.
func payRises(ctx context.Context, tx pgx.Tx, school int64) ([]PayrollFinding, error) {
	rows, err := tx.Query(ctx, `WITH paid AS (
			SELECT l.employee_id, r.month, l.gross_ugx, lag(l.gross_ugx) OVER (PARTITION BY l.employee_id ORDER BY r.month) AS before,
				r.month = max(r.month) OVER () AS latest
			FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id WHERE r.school_id = $1 AND r.status = 'APPROVED')
		SELECT e.full_name, p.before, p.gross_ugx FROM paid p JOIN institution_employees e ON e.id = p.employee_id
		WHERE p.latest AND p.before > 0 AND p.gross_ugx * 100 > p.before * (100 + $2) ORDER BY e.full_name`, school, payRiseLimitPct)
	if err != nil {
		return nil, fmt.Errorf("pay rises: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (PayrollFinding, error) {
		var name string
		var before, now int64
		err := row.Scan(&name, &before, &now)
		return PayrollFinding{"PAY_RISE", severityP2, fmt.Sprintf("%s's pay rose from UGX %d to UGX %d; check the approved HR amendment.", name, before, now), now - before}, err
	})
}

// payrollAudit answers the audit (?as_of=YYYY-MM-DD, today in Kampala by default).
func (h *Handler) payrollAudit(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	day := time.Now().In(kampala)
	day = time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, time.UTC)
	if v := r.URL.Query().Get("as_of"); v != "" {
		d, err := time.Parse(time.DateOnly, v)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give as_of as YYYY-MM-DD.")
			return
		}
		day = d
	}
	var found []PayrollFinding
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		found, err = payrollFindings(r.Context(), tx, h.q.WithTx(tx), school, day)
		return err
	})
	if err != nil {
		serverError(w, "payroll audit", err)
		return
	}
	blocks := false
	for _, f := range found {
		blocks = blocks || f.Severity == severityP1
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"as_of": day.Format(time.DateOnly), "findings": found, "blocks_payday": blocks})
}
