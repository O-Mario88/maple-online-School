package schoolbooks

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The school's year-end pack for its ICPAU audit firm (Edwin's school payroll spec, section 4, Tier 3; phase 29g):
// the trial balance at 30 June, the twelve months' PAYE and NSSF reconciled to every PRN and NSSF receipt, the wear
// and tear pools and the book-to-tax bridge, with a manifest of each file's SHA-256 so the firm can tell nothing
// changed after it was drawn.

// csvBytes writes a CSV with every cell made safe for spreadsheets.
func csvBytes(header []string, rows [][]string) []byte {
	var buf bytes.Buffer
	cw := csv.NewWriter(&buf)
	_ = cw.Write(header)
	for _, row := range rows {
		for i := range row {
			row[i] = ledger.CSVSafe(row[i])
		}
		_ = cw.Write(row)
	}
	cw.Flush()
	return buf.Bytes()
}

// schoolTrialBalance is each account's balance at the end of day, in debit and credit columns.
func schoolTrialBalance(ctx context.Context, tx pgx.Tx, school int64, end time.Time) ([]byte, error) {
	rows, err := tx.Query(ctx, `SELECT a.code, a.name, a.kind, a.opening_minor,
			COALESCE(sum(e.debit_minor), 0)::bigint, COALESCE(sum(e.credit_minor), 0)::bigint
		FROM fin_accounts a
		LEFT JOIN (fin_entries e JOIN fin_journals j ON j.id = e.journal_id)
			ON e.account_id = a.id AND (j.created_at AT TIME ZONE 'Africa/Kampala')::date <= $2
		WHERE a.school_id = $1 GROUP BY a.id ORDER BY a.code`, school, end)
	if err != nil {
		return nil, fmt.Errorf("trial balance: %w", err)
	}
	defer rows.Close()
	var out [][]string
	for rows.Next() {
		var code, name, kind string
		var opening, debit, credit int64
		if err := rows.Scan(&code, &name, &kind, &opening, &debit, &credit); err != nil {
			return nil, fmt.Errorf("trial balance: %w", err)
		}
		bal := balance(kind, opening, debit, credit)
		dr, cr := max(bal, 0), max(-bal, 0)
		if kind != "asset" && kind != "expense" {
			dr, cr = cr, dr
		}
		out = append(out, []string{code, name, kind, ugx(dr), ugx(cr)})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("trial balance: %w", err)
	}
	return csvBytes([]string{"account", "name", "kind", "debit_ugx", "credit_ugx"}, out), nil
}

// payrollReconciliation is each approved run in the year with its remittance.
func payrollReconciliation(ctx context.Context, tx pgx.Tx, school int64, start, end time.Time) ([]byte, error) {
	rows, err := tx.Query(ctx, `SELECT to_char(r.month, 'YYYY-MM'), sum(l.paye_ugx)::bigint, sum(l.employee_nssf_ugx)::bigint,
			sum(l.employer_nssf_ugx)::bigint, sum(l.lst_ugx)::bigint, COALESCE(m.ura_prn, ''), COALESCE(m.nssf_receipt, ''),
			COALESCE(to_char(m.remitted_at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM-DD'), '')
		FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id LEFT JOIN payroll_remittances m ON m.run_id = r.id
		WHERE r.school_id = $1 AND r.status = 'APPROVED' AND r.month BETWEEN $2 AND $3
		GROUP BY r.id, m.run_id ORDER BY r.month`, school, start, end)
	if err != nil {
		return nil, fmt.Errorf("payroll reconciliation: %w", err)
	}
	defer rows.Close()
	var out [][]string
	for rows.Next() {
		var month, prn, receipt, at string
		var paye, empNSSF, erNSSF, lst int64
		if err := rows.Scan(&month, &paye, &empNSSF, &erNSSF, &lst, &prn, &receipt, &at); err != nil {
			return nil, fmt.Errorf("payroll reconciliation: %w", err)
		}
		status := "OUTSTANDING"
		if prn != "" {
			status = "REMITTED"
		}
		out = append(out, []string{month, ugx(paye), ugx(empNSSF), ugx(erNSSF), ugx(lst), prn, receipt, status, at})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("payroll reconciliation: %w", err)
	}
	return csvBytes([]string{"month", "paye_ugx", "employee_nssf_ugx", "employer_nssf_ugx", "lst_ugx", "ura_prn", "nssf_receipt", "status", "remitted_on"}, out), nil
}

// yearPack is the zip of the year's files and their manifest.
func yearPack(ctx context.Context, tx pgx.Tx, school int64, fy int) ([]byte, error) {
	start, end := fiscalYear(fy)
	bridge, err := schoolBridge(ctx, tx, school, fy)
	if err != nil {
		return nil, err
	}
	bridgeJSON, err := json.Marshal(bridge)
	if err != nil {
		return nil, fmt.Errorf("the bridge: %w", err)
	}
	tb, err := schoolTrialBalance(ctx, tx, school, end)
	if err != nil {
		return nil, err
	}
	rec, err := payrollReconciliation(ctx, tx, school, start, end)
	if err != nil {
		return nil, err
	}
	pools := make([][]string, 0, len(bridge.Pools))
	for _, p := range bridge.Pools {
		pools = append(pools, []string{strconv.Itoa(p.Class), ugx(p.OpeningWDV), ugx(p.Additions), strconv.FormatInt(p.RateBP, 10), ugx(p.Allowance)})
	}
	files := []struct {
		name string
		data []byte
	}{
		{"trial_balance.csv", tb},
		{"paye_nssf_reconciliation.csv", rec},
		{"wear_and_tear.csv", csvBytes([]string{"class", "opening_wdv_ugx", "additions_ugx", "rate_bp", "allowance_ugx"}, pools)},
		{"tax_bridge.json", bridgeJSON},
	}
	manifest := map[string]any{"school_id": school, "fiscal_year": fy, "from": start.Format(time.DateOnly), "to": end.Format(time.DateOnly), "files": map[string]string{}}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, f := range files {
		sum := sha256.Sum256(f.data)
		manifest["files"].(map[string]string)[f.name] = hex.EncodeToString(sum[:])
		if err := zipFile(zw, f.name, f.data, end); err != nil {
			return nil, err
		}
	}
	m, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("the manifest: %w", err)
	}
	if err := zipFile(zw, "manifest.json", m, end); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, fmt.Errorf("the pack: %w", err)
	}
	return buf.Bytes(), nil
}

func zipFile(zw *zip.Writer, name string, data []byte, modified time.Time) error {
	w, err := zw.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: modified})
	if err != nil {
		return fmt.Errorf("the pack: %w", err)
	}
	_, err = w.Write(data)
	return err
}

// yearPackZip answers the pack for ?fy=.
func (h *Handler) yearPackZip(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Export)
	if !ok {
		return
	}
	fy, err := strconv.Atoi(r.URL.Query().Get("fy"))
	if err != nil || fy < fiscalYearMin || fy > fiscalYearMax {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give fy, the year the July–June year ends.")
		return
	}
	var pack []byte
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		pack, err = yearPack(r.Context(), tx, school, fy)
		return err
	})
	switch {
	case errors.Is(err, errProfileUnverified):
		httpx.WriteError(w, http.StatusConflict, "profile_unverified", "The pack needs the school's verified tax profile.")
		return
	case err != nil:
		serverError(w, "year-end pack", err)
		return
	}
	h.record(r, school, "year_pack_exported", "fiscal_year", int64(fy), strconv.Itoa(fy), nil, nil)
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="school-year-pack-FY%d.zip"`, fy))
	_, _ = w.Write(pack)
}
