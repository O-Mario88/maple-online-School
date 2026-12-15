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
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/payroll"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Schools' payroll runs, paid net only (Edwin's school payroll spec, section 2; phase 29b). The Bursar keeps the
// staff register and prepares each month's run; the Director or Head Teacher approves it, which posts the accrual and
// the payday split in one transaction: staff are owed only their net pay, and PAYE, both shares of NSSF and any Local
// Service Tax move from the operating bank into the statutory reserve, so withheld staff money can't be spent.

// Employee is one person on the school's staff register.
type Employee struct {
	ID            int64  `json:"id"`
	FullName      string `json:"full_name"`
	NationalID    string `json:"national_id"`
	TIN           string `json:"tin"`
	NSSFNumber    string `json:"nssf_number"`
	Residency     string `json:"residency"`
	BaseSalary    int64  `json:"base_salary_ugx"`
	PayoutChannel string `json:"payout_channel"`
	PayoutAccount string `json:"payout_account"`
	Active        bool   `json:"active"`
}

var payoutChannels = map[string]bool{"BANK": true, "MOBILE_MONEY": true}

const (
	minEmployeeName, maxEmployeeName = 2, 120
	minNationalID, maxNationID       = 5, 30
	minPayout, maxPayout             = 5, 60
	maxNSSFNumber                    = 30
	runDraft, runApproved            = "DRAFT", "APPROVED"
	payrollRef                       = "PAY-"
)

func (e *Employee) tidy() {
	e.FullName, e.NationalID = strings.TrimSpace(e.FullName), strings.ToUpper(strings.TrimSpace(e.NationalID))
	e.TIN, e.NSSFNumber, e.PayoutAccount = strings.TrimSpace(e.TIN), strings.TrimSpace(e.NSSFNumber), strings.TrimSpace(e.PayoutAccount)
}

// invalid says what is wrong with an employee, or "".
func (e Employee) invalid() string {
	switch {
	case len(e.FullName) < minEmployeeName || len(e.FullName) > maxEmployeeName:
		return "Give the employee's full name."
	case len(e.NationalID) < minNationalID || len(e.NationalID) > maxNationID:
		return "Give the employee's national ID number."
	case e.TIN != "" && !tinPattern.MatchString(e.TIN):
		return "A TIN is 10 digits."
	case len(e.NSSFNumber) > maxNSSFNumber:
		return "That NSSF number is too long."
	case !payroll.Residencies[e.Residency]:
		return "Residency is RESIDENT or NON_RESIDENT."
	case e.BaseSalary < 0:
		return "The base salary can't be negative."
	case !payoutChannels[e.PayoutChannel] || len(e.PayoutAccount) < minPayout || len(e.PayoutAccount) > maxPayout:
		return "Pay goes to a BANK or MOBILE_MONEY account; give its number."
	}
	return ""
}

const employeeColumns = `id, full_name, national_id, tin, nssf_number, residency, base_salary_ugx, payout_channel, payout_account, active`

func scanEmployee(row pgx.Row) (Employee, error) {
	var e Employee
	err := row.Scan(&e.ID, &e.FullName, &e.NationalID, &e.TIN, &e.NSSFNumber, &e.Residency, &e.BaseSalary, &e.PayoutChannel, &e.PayoutAccount, &e.Active)
	return e, err
}

func isDuplicate(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func (h *Handler) employees(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	rows, err := h.pool.Query(r.Context(), `SELECT `+employeeColumns+` FROM institution_employees WHERE school_id = $1 ORDER BY active DESC, full_name, id`, school)
	if err != nil {
		serverError(w, "staff register", err)
		return
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Employee, error) { return scanEmployee(row) })
	if err != nil {
		serverError(w, "staff register", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"employees": out})
}

func (h *Handler) addEmployee(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	var e Employee
	if err := httpx.DecodeJSON(r, &e); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the employee.")
		return
	}
	e.tidy()
	if msg := e.invalid(); msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	saved, err := scanEmployee(h.pool.QueryRow(r.Context(), `INSERT INTO institution_employees (school_id, full_name, national_id, tin, nssf_number,
			residency, base_salary_ugx, payout_channel, payout_account, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING `+employeeColumns,
		school, e.FullName, e.NationalID, e.TIN, e.NSSFNumber, e.Residency, e.BaseSalary, e.PayoutChannel, e.PayoutAccount, identity.UserFrom(r.Context()).ID))
	switch {
	case isDuplicate(err):
		httpx.WriteError(w, http.StatusConflict, "duplicate", "Someone on the staff register already has that national ID.")
	case err != nil:
		serverError(w, "add an employee", err)
	default:
		h.record(r, school, "employee_added", "employee", saved.ID, saved.FullName, nil, saved)
		httpx.WriteJSON(w, http.StatusCreated, saved)
	}
}

// editEmployee changes the fields sent.
func (h *Handler) editEmployee(w http.ResponseWriter, r *http.Request) {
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
		FullName      *string `json:"full_name"`
		TIN           *string `json:"tin"`
		NSSFNumber    *string `json:"nssf_number"`
		Residency     *string `json:"residency"`
		BaseSalary    *int64  `json:"base_salary_ugx"`
		PayoutChannel *string `json:"payout_channel"`
		PayoutAccount *string `json:"payout_account"`
		Active        *bool   `json:"active"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the changes.")
		return
	}
	var before, after Employee
	var msg string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		before, err = scanEmployee(tx.QueryRow(r.Context(), `SELECT `+employeeColumns+` FROM institution_employees WHERE school_id = $1 AND id = $2 FOR UPDATE`, school, id))
		if err != nil {
			return err
		}
		after = before
		for _, f := range []struct {
			from *string
			to   *string
		}{{in.FullName, &after.FullName}, {in.TIN, &after.TIN}, {in.NSSFNumber, &after.NSSFNumber}, {in.Residency, &after.Residency},
			{in.PayoutChannel, &after.PayoutChannel}, {in.PayoutAccount, &after.PayoutAccount}} {
			if f.from != nil {
				*f.to = *f.from
			}
		}
		if in.BaseSalary != nil {
			after.BaseSalary = *in.BaseSalary
		}
		if in.Active != nil {
			after.Active = *in.Active
		}
		after.tidy()
		if msg = after.invalid(); msg != "" {
			return nil
		}
		_, err = tx.Exec(r.Context(), `UPDATE institution_employees SET full_name = $3, tin = $4, nssf_number = $5, residency = $6, base_salary_ugx = $7,
				payout_channel = $8, payout_account = $9, active = $10 WHERE school_id = $1 AND id = $2`,
			school, id, after.FullName, after.TIN, after.NSSFNumber, after.Residency, after.BaseSalary, after.PayoutChannel, after.PayoutAccount, after.Active)
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case err != nil:
		serverError(w, "edit an employee", err)
	case msg != "":
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
	default:
		h.record(r, school, "employee_changed", "employee", id, after.FullName, before, after)
		httpx.WriteJSON(w, http.StatusOK, after)
	}
}

// RunLine is one employee's pay in a run.
type RunLine struct {
	EmployeeID int64  `json:"employee_id"`
	FullName   string `json:"full_name"`
	payroll.Line
}

// Run is a month's payroll.
type Run struct {
	ID         int64      `json:"id"`
	Month      string     `json:"month"`
	Status     string     `json:"status"`
	PreparedBy string     `json:"prepared_by"`
	ApprovedBy *string    `json:"approved_by"`
	ApprovedAt *time.Time `json:"approved_at"`
	payroll.Line
	// Statutory is what is ring-fenced on payday: PAYE, both shares of NSSF and Local Service Tax.
	Statutory  int64       `json:"statutory_ugx"`
	Lines      []RunLine   `json:"lines"`
	Remittance *Remittance `json:"remittance"`
}

func loadRun(ctx context.Context, tx pgx.Tx, school, id int64) (Run, error) {
	var run Run
	err := tx.QueryRow(ctx, `SELECT r.id, to_char(r.month, 'YYYY-MM'), r.status, COALESCE(NULLIF(p.full_name, ''), p.email),
			COALESCE(NULLIF(a.full_name, ''), a.email), r.approved_at
		FROM payroll_runs r JOIN accounts_user p ON p.id = r.prepared_by LEFT JOIN accounts_user a ON a.id = r.approved_by
		WHERE r.school_id = $1 AND r.id = $2`, school, id).Scan(&run.ID, &run.Month, &run.Status, &run.PreparedBy, &run.ApprovedBy, &run.ApprovedAt)
	if err != nil {
		return run, err
	}
	rows, err := tx.Query(ctx, `SELECT l.employee_id, e.full_name, l.gross_ugx, l.lst_ugx, l.chargeable_ugx, l.paye_ugx, l.employee_nssf_ugx,
			l.other_ugx, l.net_ugx, l.employer_nssf_ugx
		FROM payroll_lines l JOIN institution_employees e ON e.id = l.employee_id WHERE e.school_id = $1 AND l.run_id = $2 ORDER BY e.full_name, l.id`, school, id)
	if err != nil {
		return run, fmt.Errorf("payroll lines: %w", err)
	}
	run.Lines, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (RunLine, error) {
		var l RunLine
		err := row.Scan(&l.EmployeeID, &l.FullName, &l.Gross, &l.LST, &l.Chargeable, &l.PAYE, &l.EmployeeNSSF, &l.Other, &l.Net, &l.EmployerNSSF)
		l.Cost = l.Gross + l.EmployerNSSF
		return l, err
	})
	if err != nil {
		return run, fmt.Errorf("payroll lines: %w", err)
	}
	for _, l := range run.Lines {
		run.Gross += l.Gross
		run.LST += l.LST
		run.Chargeable += l.Chargeable
		run.PAYE += l.PAYE
		run.EmployeeNSSF += l.EmployeeNSSF
		run.Other += l.Other
		run.Net += l.Net
		run.EmployerNSSF += l.EmployerNSSF
		run.Cost += l.Cost
	}
	run.Statutory = run.PAYE + run.EmployeeNSSF + run.EmployerNSSF + run.LST
	run.Remittance, err = loadRemittance(ctx, tx, id)
	return run, err
}

func (h *Handler) writeRun(w http.ResponseWriter, r *http.Request, school, id int64, status int) {
	var run Run
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		run, err = loadRun(r.Context(), tx, school, id)
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case err != nil:
		serverError(w, "payroll run", err)
	default:
		httpx.WriteJSON(w, status, run)
	}
}

func (h *Handler) payrollRuns(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	rows, err := h.pool.Query(r.Context(), `SELECT r.id, to_char(r.month, 'YYYY-MM'), r.status, count(l.id), COALESCE(sum(l.gross_ugx), 0)::bigint,
			COALESCE(sum(l.net_ugx), 0)::bigint
		FROM payroll_runs r LEFT JOIN payroll_lines l ON l.run_id = r.id WHERE r.school_id = $1 GROUP BY r.id ORDER BY r.month DESC`, school)
	if err != nil {
		serverError(w, "payroll runs", err)
		return
	}
	type summary struct {
		ID     int64  `json:"id"`
		Month  string `json:"month"`
		Status string `json:"status"`
		Staff  int64  `json:"staff"`
		Gross  int64  `json:"gross_ugx"`
		Net    int64  `json:"net_ugx"`
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[summary])
	if err != nil {
		serverError(w, "payroll runs", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"runs": out})
}

func (h *Handler) payrollRun(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	h.writeRun(w, r, school, id, http.StatusOK)
}

// refusal is a payroll step refused with a code and a reason.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

// preparePayroll works out the month's run for every active employee at their base salary.
func (h *Handler) preparePayroll(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	var in struct {
		Month string `json:"month"`
	}
	derr := httpx.DecodeJSON(r, &in)
	month, err := time.Parse("2006-01", strings.TrimSpace(in.Month))
	if derr != nil || err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the month as YYYY-MM.")
		return
	}
	var id int64
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var e error
		id, e = prepareRun(r.Context(), tx, school, month, identity.UserFrom(r.Context()).ID)
		return e
	})
	var ref refusal
	switch {
	case errors.As(err, &ref):
		httpx.WriteError(w, ref.status, ref.code, ref.detail)
	case err != nil:
		serverError(w, "prepare payroll", err)
	default:
		h.record(r, school, "payroll_prepared", "payroll_run", id, month.Format("2006-01"), nil, nil)
		h.writeRun(w, r, school, id, http.StatusCreated)
	}
}

func prepareRun(ctx context.Context, tx pgx.Tx, school int64, month time.Time, by int64) (int64, error) {
	p, found, err := taxProfile(ctx, tx, school)
	if err != nil {
		return 0, err
	}
	if !found || !p.Verified {
		return 0, refusal{http.StatusConflict, "profile_unverified", "Payroll opens once the school's tax profile is recorded and verified."}
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO payroll_runs (school_id, month, prepared_by) VALUES ($1, $2, $3)
		ON CONFLICT (school_id, month) DO NOTHING RETURNING id`, school, month, by).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, refusal{http.StatusConflict, "exists", "That month already has a payroll run."}
	}
	if err != nil {
		return 0, fmt.Errorf("payroll run: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT `+employeeColumns+` FROM institution_employees WHERE school_id = $1 AND active ORDER BY id`, school)
	if err != nil {
		return 0, fmt.Errorf("staff register: %w", err)
	}
	staff, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Employee, error) { return scanEmployee(row) })
	if err != nil {
		return 0, fmt.Errorf("staff register: %w", err)
	}
	if len(staff) == 0 {
		return 0, refusal{http.StatusConflict, "no_staff", "Add the school's staff to the register before preparing payroll."}
	}
	rules := map[string]payroll.Rules{}
	for _, e := range staff {
		rule, seen := rules[e.Residency]
		if !seen {
			if rule, err = payroll.RulesOn(ctx, tx, month, e.Residency); err != nil {
				return 0, err
			}
			rules[e.Residency] = rule
		}
		line, err := payroll.Compute(payroll.Input{Gross: e.BaseSalary, LST: rule.LST.Instalment(e.BaseSalary, int(month.Month()), p.LSTMonth)}, rule.PAYE, rule.NSSF)
		if errors.Is(err, payroll.ErrNoSchedule) {
			return 0, refusal{http.StatusConflict, "no_schedule", "There is no PAYE schedule in force that month for " + e.FullName + "'s residency."}
		}
		if err != nil {
			return 0, refusal{http.StatusConflict, "invalid", e.FullName + ": " + err.Error()}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO payroll_lines (run_id, employee_id, residency, gross_ugx, lst_ugx, chargeable_ugx, paye_ugx,
				employee_nssf_ugx, other_ugx, net_ugx, employer_nssf_ugx) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
			id, e.ID, e.Residency, line.Gross, line.LST, line.Chargeable, line.PAYE, line.EmployeeNSSF, line.Other, line.Net, line.EmployerNSSF); err != nil {
			return 0, fmt.Errorf("payroll line: %w", err)
		}
	}
	return id, nil
}

// payrollRoles are the accounts approval posts to; lst_payable is needed only in a month with Local Service Tax.
var payrollRoles = []string{"salaries_expense", "employer_nssf_expense", "net_salaries_payable", "paye_payable", "nssf_payable", "lst_payable", "statutory_reserve", roleBank}

// approvePayroll has someone other than its preparer approve a draft run and post it.
func (h *Handler) approvePayroll(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Approve)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return approveRun(r.Context(), tx, h.q.WithTx(tx), school, id, me)
	})
	var ref refusal
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case errors.As(err, &ref):
		httpx.WriteError(w, ref.status, ref.code, ref.detail)
	case err != nil:
		serverError(w, "approve payroll", err)
	default:
		h.record(r, school, "payroll_approved", "payroll_run", id, "", nil, nil)
		h.writeRun(w, r, school, id, http.StatusOK)
	}
}

func approveRun(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, school, id, me int64) error {
	if err := q.LockSchoolLedger(ctx, school); err != nil {
		return fmt.Errorf("lock: %w", err)
	}
	var status string
	var preparer int64
	if err := tx.QueryRow(ctx, `SELECT status, prepared_by FROM payroll_runs WHERE school_id = $1 AND id = $2 FOR UPDATE`, school, id).Scan(&status, &preparer); err != nil {
		return err
	}
	switch {
	case status != runDraft:
		return refusal{http.StatusConflict, "decided", "This run is already approved."}
	case preparer == me:
		return refusal{http.StatusForbidden, "own_request", "Someone other than whoever prepared the run approves it."}
	}
	run, err := loadRun(ctx, tx, school, id)
	if err != nil {
		return err
	}
	if ref, err := staffGaps(ctx, tx, school, id); err != nil || ref != nil {
		if err != nil {
			return err
		}
		return *ref
	}
	if short, err := reserveShortfall(ctx, tx, q, school, time.Now()); err != nil {
		return err
	} else if short > 0 {
		return refusal{http.StatusConflict, "reserve_shortfall", fmt.Sprintf("The statutory reserve is UGX %d short of earlier months' PAYE and NSSF; restore it before approving payroll.", short)}
	}
	accounts := map[string]int64{}
	for _, role := range payrollRoles {
		acct, missing, err := roleAccount(ctx, q, school, role, "Mark the school's "+strings.ReplaceAll(role, "_", " ")+" account before approving payroll.")
		if err != nil {
			return err
		}
		if missing != "" && (role != "lst_payable" || run.LST > 0) {
			return refusal{http.StatusConflict, "missing_account", missing}
		}
		accounts[role] = acct
	}
	bank, err := q.AccountBalanceAt(ctx, dbgen.AccountBalanceAtParams{Day: pgtype.Date{Time: time.Now(), Valid: true}, AccountID: accounts[roleBank]})
	if err != nil {
		return fmt.Errorf("bank balance: %w", err)
	}
	if have := balance(bank.Kind, bank.OpeningMinor, bank.DebitMinor, bank.CreditMinor); have < run.Net+run.Statutory {
		return refusal{http.StatusConflict, "insufficient_funds", fmt.Sprintf("The operating bank holds UGX %d; net pay and the statutory ring-fence need UGX %d.", have, run.Net+run.Statutory)}
	}
	by := pgtype.Int8{Int64: me, Valid: true}
	ref := payrollRef + run.Month
	accrual, err := postLines(ctx, q, school, by, ref, "Payroll "+run.Month+" accrued", []journalLine{
		{accounts["salaries_expense"], run.Gross, 0}, {accounts["employer_nssf_expense"], run.EmployerNSSF, 0},
		{accounts["net_salaries_payable"], 0, run.Net}, {accounts["paye_payable"], 0, run.PAYE},
		{accounts["nssf_payable"], 0, run.EmployeeNSSF + run.EmployerNSSF}, {accounts["lst_payable"], 0, run.LST},
	})
	if err != nil {
		return err
	}
	payday, err := postLines(ctx, q, school, by, ref, "Payroll "+run.Month+" paid net; statutory money ring-fenced", []journalLine{
		{accounts["net_salaries_payable"], run.Net, 0}, {accounts["statutory_reserve"], run.Statutory, 0},
		{accounts[roleBank], 0, run.Net + run.Statutory},
	})
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE payroll_runs SET status = $3, approved_by = $4, approved_at = now(), accrual_journal_id = $5, payday_journal_id = $6
		WHERE school_id = $1 AND id = $2`, school, id, runApproved, me, accrual, payday)
	return err
}

// staffGaps refuses a run while an employee lacks an NSSF number, or a TIN when PAYE is due (spec section 4, P1).
func staffGaps(ctx context.Context, tx pgx.Tx, school, run int64) (*refusal, error) {
	var noNSSF, noTIN []string
	rows, err := tx.Query(ctx, `SELECT e.full_name, e.nssf_number = '', e.tin = '' AND l.paye_ugx > 0
		FROM payroll_lines l JOIN institution_employees e ON e.id = l.employee_id WHERE e.school_id = $1 AND l.run_id = $2 ORDER BY e.full_name`, school, run)
	if err != nil {
		return nil, fmt.Errorf("staff register: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		var nssf, tin bool
		if err := rows.Scan(&name, &nssf, &tin); err != nil {
			return nil, fmt.Errorf("staff register: %w", err)
		}
		if nssf {
			noNSSF = append(noNSSF, name)
		}
		if tin {
			noTIN = append(noTIN, name)
		}
	}
	switch {
	case len(noNSSF) > 0:
		return &refusal{http.StatusConflict, "missing_nssf", "Add an NSSF number for " + strings.Join(noNSSF, ", ") + " before approving payroll."}, nil
	case len(noTIN) > 0:
		return &refusal{http.StatusConflict, "missing_tin", "Add a TIN for " + strings.Join(noTIN, ", ") + ", who pays PAYE, before approving payroll."}, nil
	}
	return nil, rows.Err()
}

// journalLine is one line of a journal: an account and its debit or credit.
type journalLine struct {
	account       int64
	debit, credit int64
}

// postLines writes one balanced journal dated now, leaving out zero lines.
func postLines(ctx context.Context, q *dbgen.Queries, school int64, by pgtype.Int8, ref, memo string, lines []journalLine) (int64, error) {
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{SchoolID: school, Kind: journalKindAdj, Reference: ref, Memo: memo, CreatedBy: by})
	if err != nil {
		return 0, fmt.Errorf("journal: %w", err)
	}
	for _, l := range lines {
		if l.debit == 0 && l.credit == 0 {
			continue
		}
		if err := q.AddEntry(ctx, dbgen.AddEntryParams{JournalID: journal, AccountID: l.account, Currency: currency, DebitMinor: l.debit, CreditMinor: l.credit}); err != nil {
			return 0, fmt.Errorf("ledger entry: %w", err)
		}
	}
	return journal, nil
}

// disbursement is the approved run's bank and Mobile Money file: each employee's net pay and nothing else.
func (h *Handler) disbursement(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	type payout struct {
		name, channel, account, month string
		net                           int64
	}
	var out []payout
	var status string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `SELECT status FROM payroll_runs WHERE school_id = $1 AND id = $2`, school, id).Scan(&status); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT e.full_name, e.payout_channel, e.payout_account, to_char(r.month, 'YYYY-MM'), l.net_ugx
			FROM payroll_lines l JOIN institution_employees e ON e.id = l.employee_id JOIN payroll_runs r ON r.id = l.run_id
			WHERE r.school_id = $1 AND l.run_id = $2 AND l.net_ugx > 0 ORDER BY e.payout_channel, e.full_name`, school, id)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (payout, error) {
			var p payout
			return p, row.Scan(&p.name, &p.channel, &p.account, &p.month, &p.net)
		})
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	case err != nil:
		serverError(w, "disbursement file", err)
		return
	case status != runApproved:
		httpx.WriteError(w, http.StatusConflict, "not_approved", "Pay goes out only once the run is approved.")
		return
	}
	month := ""
	if len(out) > 0 {
		month = out[0].month
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="net-pay-`+month+`.csv"`)
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"employee", "channel", "account", "net_ugx"})
	for _, p := range out {
		_ = cw.Write([]string{ledger.CSVSafe(p.name), p.channel, ledger.CSVSafe(p.account), strconv.FormatInt(p.net, 10)})
	}
	cw.Flush()
}
