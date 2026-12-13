package schoolbooks

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/payroll"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// An approved payroll run's returns and remittance (Edwin's school payroll spec, section 2; phase 29c): URA's
// monthly PAYE return and NSSF's contribution schedule as CSV, a payslip for each employee, and the remittance by the
// 15th that pays PAYE, NSSF and any Local Service Tax out of the statutory reserve against URA's PRN and NSSF's receipt.

// Remittance is how a run's statutory money was paid.
type Remittance struct {
	URAPRN      string    `json:"ura_prn"`
	NSSFReceipt string    `json:"nssf_receipt"`
	RemittedBy  string    `json:"remitted_by"`
	RemittedAt  time.Time `json:"remitted_at"`
}

const (
	minPRN, maxPRN         = 6, 40
	minReceipt, maxReceipt = 3, 40
	payslipTitleSize       = 14
	payslipBodySize        = 10
	payslipFigureX         = 400
)

func loadRemittance(ctx context.Context, tx pgx.Tx, run int64) (*Remittance, error) {
	var m Remittance
	err := tx.QueryRow(ctx, `SELECT m.ura_prn, m.nssf_receipt, COALESCE(NULLIF(u.full_name, ''), u.email), m.remitted_at
		FROM payroll_remittances m JOIN accounts_user u ON u.id = m.remitted_by WHERE m.run_id = $1`, run).Scan(&m.URAPRN, &m.NSSFReceipt, &m.RemittedBy, &m.RemittedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("remittance: %w", err)
	}
	return &m, nil
}

// remitPayroll records the remittance and posts journal 3: Dr PAYE, NSSF and LST payable, Cr the statutory reserve.
func (h *Handler) remitPayroll(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in struct {
		URAPRN      string `json:"ura_prn"`
		NSSFReceipt string `json:"nssf_receipt"`
	}
	derr := httpx.DecodeJSON(r, &in)
	in.URAPRN, in.NSSFReceipt = strings.TrimSpace(in.URAPRN), strings.TrimSpace(in.NSSFReceipt)
	if derr != nil || len(in.URAPRN) < minPRN || len(in.URAPRN) > maxPRN || len(in.NSSFReceipt) < minReceipt || len(in.NSSFReceipt) > maxReceipt {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give URA's payment registration number (PRN) and NSSF's receipt number.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := h.q.WithTx(tx)
		if err := q.LockSchoolLedger(r.Context(), school); err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		run, err := loadRun(r.Context(), tx, school, id)
		if err != nil {
			return err
		}
		switch {
		case run.Status != runApproved:
			return refusal{http.StatusConflict, "not_approved", "A run is remitted once it is approved and paid."}
		case run.Remittance != nil:
			return refusal{http.StatusConflict, "remitted", "This run's PAYE and NSSF are already remitted."}
		}
		accounts := map[string]int64{}
		for _, role := range []string{"paye_payable", "nssf_payable", "lst_payable", "statutory_reserve"} {
			acct, missing, err := roleAccount(r.Context(), q, school, role, "Mark the school's "+strings.ReplaceAll(role, "_", " ")+" account before remitting.")
			if err != nil {
				return err
			}
			if missing != "" && (role != "lst_payable" || run.LST > 0) {
				return refusal{http.StatusConflict, "missing_account", missing}
			}
			accounts[role] = acct
		}
		journal, err := postLines(r.Context(), q, school, pgtype.Int8{Int64: me, Valid: true}, payrollRef+run.Month+" PRN "+in.URAPRN,
			"Payroll "+run.Month+" remitted: PAYE to URA, NSSF receipt "+in.NSSFReceipt, []journalLine{
				{accounts["paye_payable"], run.PAYE, 0}, {accounts["nssf_payable"], run.EmployeeNSSF + run.EmployerNSSF, 0},
				{accounts["lst_payable"], run.LST, 0}, {accounts["statutory_reserve"], 0, run.Statutory},
			})
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO payroll_remittances (run_id, ura_prn, nssf_receipt, journal_id, remitted_by) VALUES ($1, $2, $3, $4, $5)`,
			id, in.URAPRN, in.NSSFReceipt, journal, me)
		return err
	})
	var ref refusal
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case errors.As(err, &ref):
		httpx.WriteError(w, ref.status, ref.code, ref.detail)
	case err != nil:
		serverError(w, "remit payroll", err)
	default:
		h.record(r, school, "payroll_remitted", "payroll_run", id, in.URAPRN, nil, in)
		h.writeRun(w, r, school, id, http.StatusOK)
	}
}

// slip is one employee's line with what the returns and payslips need about them.
type slip struct {
	name, nationalID, tin, nssf string
	line                        payroll.Line
}

// approvedSlips reads an approved run's lines; a run not yet approved has no returns.
func (h *Handler) approvedSlips(w http.ResponseWriter, r *http.Request, right finaccess.Right) (string, []slip, bool) {
	school, ok := h.finance(w, r, right)
	if !ok {
		return "", nil, false
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return "", nil, false
	}
	var month, status string
	var out []slip
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `SELECT to_char(month, 'YYYY-MM'), status FROM payroll_runs WHERE school_id = $1 AND id = $2`, school, id).Scan(&month, &status); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT e.full_name, e.national_id, e.tin, e.nssf_number, l.gross_ugx, l.lst_ugx, l.chargeable_ugx, l.paye_ugx,
				l.employee_nssf_ugx, l.other_ugx, l.net_ugx, l.employer_nssf_ugx
			FROM payroll_lines l JOIN institution_employees e ON e.id = l.employee_id WHERE e.school_id = $1 AND l.run_id = $2 ORDER BY e.full_name, l.id`, school, id)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (slip, error) {
			var s slip
			l := &s.line
			err := row.Scan(&s.name, &s.nationalID, &s.tin, &s.nssf, &l.Gross, &l.LST, &l.Chargeable, &l.PAYE, &l.EmployeeNSSF, &l.Other, &l.Net, &l.EmployerNSSF)
			l.Cost = l.Gross + l.EmployerNSSF
			return s, err
		})
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return "", nil, false
	case err != nil:
		serverError(w, "payroll returns", err)
		return "", nil, false
	case status != runApproved:
		httpx.WriteError(w, http.StatusConflict, "not_approved", "Returns and payslips come from an approved run.")
		return "", nil, false
	}
	return month, out, true
}

func writeCSV(w http.ResponseWriter, file string, header []string, rows [][]string) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+file+`"`)
	cw := csv.NewWriter(w)
	_ = cw.Write(header)
	for _, row := range rows {
		for i := range row {
			row[i] = ledger.CSVSafe(row[i])
		}
		_ = cw.Write(row)
	}
	cw.Flush()
}

func ugx(n int64) string { return strconv.FormatInt(n, 10) }

// payeReturn is the month's PAYE return for URA: each employee's gross, LST, chargeable pay and PAYE.
func (h *Handler) payeReturn(w http.ResponseWriter, r *http.Request) {
	month, slips, ok := h.approvedSlips(w, r, finaccess.Export)
	if !ok {
		return
	}
	rows := make([][]string, 0, len(slips))
	for _, s := range slips {
		rows = append(rows, []string{s.name, s.nationalID, s.tin, ugx(s.line.Gross), ugx(s.line.LST), ugx(s.line.Chargeable), ugx(s.line.PAYE)})
	}
	writeCSV(w, "paye-return-"+month+".csv", []string{"employee", "national_id", "tin", "gross_ugx", "lst_ugx", "chargeable_ugx", "paye_ugx"}, rows)
}

// nssfSchedule is the month's contribution schedule for NSSF: 5% from each employee and 10% from the school.
func (h *Handler) nssfSchedule(w http.ResponseWriter, r *http.Request) {
	month, slips, ok := h.approvedSlips(w, r, finaccess.Export)
	if !ok {
		return
	}
	rows := make([][]string, 0, len(slips))
	for _, s := range slips {
		rows = append(rows, []string{s.name, s.nssf, ugx(s.line.Gross), ugx(s.line.EmployeeNSSF), ugx(s.line.EmployerNSSF), ugx(s.line.EmployeeNSSF + s.line.EmployerNSSF)})
	}
	writeCSV(w, "nssf-schedule-"+month+".csv", []string{"employee", "nssf_number", "gross_ugx", "employee_5_ugx", "employer_10_ugx", "total_ugx"}, rows)
}

// payslips is one page for each employee: gross, LST, PAYE, the 5% NSSF, net pay and the school's 10% NSSF on top.
func (h *Handler) payslips(w http.ResponseWriter, r *http.Request) {
	month, slips, ok := h.approvedSlips(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	when, _ := time.Parse("2006-01", month)
	p := pdfdoc.New()
	for i, s := range slips {
		if i > 0 {
			p.Break()
		}
		p.Text(pdfdoc.MarginX, "Payslip · "+when.Format("January 2006"), true, payslipTitleSize)
		p.Next(pdfdoc.LineGap * 2)
		for _, id := range [][2]string{{"Employee", s.name}, {"National ID", s.nationalID}, {"TIN", s.tin}, {"NSSF number", s.nssf}} {
			p.Text(pdfdoc.MarginX, id[0]+": "+id[1], false, payslipBodySize)
			p.Next(pdfdoc.LineGap)
		}
		p.Next(pdfdoc.LineGap)
		for _, row := range []struct {
			label string
			n     int64
			bold  bool
		}{
			{"Gross pay", s.line.Gross, false}, {"Local Service Tax", -s.line.LST, false}, {"Chargeable pay", s.line.Chargeable, false},
			{"PAYE", -s.line.PAYE, false}, {"NSSF (5%)", -s.line.EmployeeNSSF, false}, {"Other deductions", -s.line.Other, false},
			{"Net pay", s.line.Net, true},
		} {
			if row.bold {
				p.Rule()
			}
			p.Text(pdfdoc.MarginX, row.label, row.bold, payslipBodySize)
			p.TextRight(payslipFigureX, "UGX "+pdfdoc.Grouped(row.n), row.bold, payslipBodySize)
			p.Next(pdfdoc.LineGap)
		}
		p.Next(pdfdoc.LineGap)
		p.Text(pdfdoc.MarginX, "The school also pays NSSF UGX "+pdfdoc.Grouped(s.line.EmployerNSSF)+" (10%) for you, on top of your pay.", false, payslipBodySize)
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="payslips-`+month+`.pdf"`)
	_, _ = w.Write(p.Bytes())
}
