package payroll

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// Rules are the schedules and rates in force on a day for one residency.
type Rules struct {
	PAYE  Schedule
	NSSF  Rates
	LST   LSTScale
	Since time.Time
}

// Residencies are RESIDENT and NON_RESIDENT.
var Residencies = map[string]bool{"RESIDENT": true, "NON_RESIDENT": true}

// RulesOn reads the PAYE bands, NSSF rates and Local Service Tax scale in force on day. A residency with no bands in
// force answers an empty schedule, which Compute refuses.
func RulesOn(ctx context.Context, tx pgx.Tx, day time.Time, residency string) (Rules, error) {
	var r Rules
	rows, err := tx.Query(ctx, `SELECT lower_ugx, base_tax_ugx, rate_bp, effective_from FROM paye_rate_bands
		WHERE residency = $1 AND effective_from = (SELECT max(effective_from) FROM paye_rate_bands WHERE residency = $1 AND effective_from <= $2
			AND (effective_to IS NULL OR effective_to > $2))
		ORDER BY lower_ugx`, residency, day)
	if err != nil {
		return r, fmt.Errorf("the PAYE bands: %w", err)
	}
	for rows.Next() {
		var b Band
		if err := rows.Scan(&b.Lower, &b.Base, &b.RateBP, &r.Since); err != nil {
			rows.Close()
			return r, fmt.Errorf("the PAYE bands: %w", err)
		}
		r.PAYE = append(r.PAYE, b)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return r, fmt.Errorf("the PAYE bands: %w", err)
	}
	err = tx.QueryRow(ctx, `SELECT employee_bp, employer_bp FROM nssf_rates WHERE effective_from <= $1 ORDER BY effective_from DESC LIMIT 1`,
		day).Scan(&r.NSSF.EmployeeNSSFBP, &r.NSSF.EmployerNSSFBP)
	if err != nil {
		return r, fmt.Errorf("the NSSF rates: %w", err)
	}
	rows, err = tx.Query(ctx, `SELECT lower_ugx, annual_ugx FROM lst_scale
		WHERE effective_from = (SELECT max(effective_from) FROM lst_scale WHERE effective_from <= $1) ORDER BY lower_ugx`, day)
	if err != nil {
		return r, fmt.Errorf("the Local Service Tax scale: %w", err)
	}
	r.LST, err = pgx.CollectRows(rows, pgx.RowToStructByPos[LSTBand])
	if err != nil {
		return r, fmt.Errorf("the Local Service Tax scale: %w", err)
	}
	return r, nil
}
