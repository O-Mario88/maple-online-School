package books

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	payrollPath = "/api/v1/command/payroll/"
	assetsPath  = "/api/v1/site/assets/"
	// A change in someone's pay of more than this, on the last approved run, is flagged for review.
	varianceLimitPct = 10
	// A rise of more than this needs a named approver.
	riseNeedsApprovalPct = 20
	approversNeeded      = 2
	periodLayout         = "2006-01"
)

// farFuture stands for "before any month" when reading the last closed run.
var farFuture = time.Date(9999, 12, 1, 0, 0, 0, 0, time.UTC)

type SalaryChange struct {
	EffectiveOn string `json:"effective_on"`
	GrossUGX    int64  `json:"gross_ugx"`
	Reason      string `json:"reason"`
	ApprovedBy  string `json:"approved_by"`
	By          string `json:"by"`
}

type Person struct {
	Ref        string  `json:"ref"`
	Name       string  `json:"name"`
	Department string  `json:"department"`
	Employment string  `json:"employment"`
	GrossUGX   int64   `json:"gross_ugx"`
	Photo      string  `json:"photo"`
	Payslip    Payslip `json:"payslip"`
	// Their pay on the last approved or paid run, when they were on it.
	PreviousGrossUGX *int64 `json:"previous_gross_ugx"`
	// The change since then in percent, one decimal place.
	ChangePct *float64 `json:"change_pct"`
	// Why their pay needs a look before the next run, or empty.
	Flag    string         `json:"flag"`
	History []SalaryChange `json:"history"`
}

type Totals struct {
	Payslip
	Staff int `json:"staff"`
}

type Statutory struct {
	Paye  int64 `json:"paye"`
	Nssf  int64 `json:"nssf"`
	Wht   int64 `json:"wht"`
	Total int64 `json:"total"`
	// The month they are owed for (the last closed run's), when they fall due, and the payment's reference once made.
	Period  string `json:"period"`
	DueOn   string `json:"due_on"`
	PaidRef string `json:"paid_ref"`
	PaidOn  string `json:"paid_on"`
}

type Run struct {
	Period string `json:"period"`
	// salary or bonus.
	Kind       string   `json:"kind"`
	Status     string   `json:"status"`
	PreparedBy string   `json:"prepared_by"`
	Approvals  []string `json:"approvals"`
	Totals     Totals   `json:"totals"`
}

type Payroll struct {
	AsOf      string    `json:"as_of"`
	Staff     []Person  `json:"staff"`
	Totals    Totals    `json:"totals"`
	Statutory Statutory `json:"statutory"`
	Runs      []Run     `json:"runs"`
	// The last approved or paid salary run's month, the twelve months to it, and its cost a year before.
	ClosedPeriod string     `json:"closed_period"`
	ByMonth      []PayMonth `json:"by_month"`
	LastYearCost int64      `json:"last_year_cost"`
	Calendar     []PayDate  `json:"calendar"`
}

func photo(key string) string {
	if key == "" {
		return ""
	}
	return assetsPath + key
}

func day(d pgtype.Date) string { return d.Time.Format(time.DateOnly) }

func statutoryOf(t Payslip) Statutory {
	return Statutory{Paye: t.Paye, Nssf: t.NssfEmployee + t.NssfEmployer, Wht: t.Wht, Total: t.Paye + t.NssfEmployee + t.NssfEmployer + t.Wht}
}

// lastPay is each person's gross on the last approved or paid run before a month, or nil when there is none.
func lastPay(ctx context.Context, q *dbgen.Queries, before time.Time) (map[int64]int64, error) {
	closed, err := q.LastClosedMaplePayrollRun(ctx, pgtype.Date{Time: before, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	lines, err := q.MaplePayrollLines(ctx, []int64{closed.ID})
	if err != nil {
		return nil, err
	}
	out := make(map[int64]int64, len(lines))
	for _, l := range lines {
		out[l.StaffID] = l.GrossUgx
	}
	return out, nil
}

// compare sets a person's pay on the last run, the change since and its flag.
func compare(p *Person, id int64, last map[int64]int64) {
	if last == nil {
		return
	}
	before, ok := last[id]
	if !ok {
		p.Flag = "New on this payroll"
		return
	}
	change := math.Round(float64(p.GrossUGX-before)/float64(before)*1000) / 10
	p.PreviousGrossUGX, p.ChangePct = &before, &change
	if math.Abs(change) > varianceLimitPct {
		way := "up"
		if change < 0 {
			way = "down"
		}
		p.Flag = fmt.Sprintf("Pay %s %.1f%% on the last run", way, math.Abs(change))
	}
}

func staffPay(ctx context.Context, q *dbgen.Queries, before time.Time) ([]Person, Totals, error) {
	rows, err := q.MapleStaff(ctx)
	if err != nil {
		return nil, Totals{}, err
	}
	changes, err := q.MapleSalaryChanges(ctx)
	if err != nil {
		return nil, Totals{}, err
	}
	history := map[int64][]SalaryChange{}
	for _, c := range changes {
		history[c.StaffID] = append(history[c.StaffID], SalaryChange{EffectiveOn: day(c.EffectiveOn), GrossUGX: c.GrossUgx, Reason: c.Reason, ApprovedBy: c.ApprovedBy, By: c.ByName})
	}
	last, err := lastPay(ctx, q, before)
	if err != nil {
		return nil, Totals{}, err
	}
	people := make([]Person, 0, len(rows))
	var totals Totals
	for _, s := range rows {
		p := Person{Ref: s.Ref, Name: s.Name, Department: s.Department, Employment: s.Employment, GrossUGX: s.GrossUgx,
			Photo: photo(s.PhotoKey), Payslip: payslipFor(s.GrossUgx, s.Employment), History: history[s.ID]}
		if p.History == nil {
			p.History = []SalaryChange{}
		}
		compare(&p, s.ID, last)
		totals.Payslip = totals.plus(p.Payslip)
		totals.Staff++
		people = append(people, p)
	}
	return people, totals, nil
}

// runs reads the newest runs: a draft counts the staff as they are, a submitted run the pay it kept, each with what
// its month brought forward; a bonus run pays out its amount.
func runs(ctx context.Context, q *dbgen.Queries, current Totals, fwd forwardOf) ([]Run, error) {
	rows, err := q.MaplePayrollRuns(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]int64, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	lines, err := q.MaplePayrollLines(ctx, ids)
	if err != nil {
		return nil, err
	}
	kept := map[int64]Totals{}
	for _, l := range lines {
		t := kept[l.RunID]
		t.Payslip = t.plus(payslipFor(l.GrossUgx, l.Employment))
		t.Staff++
		kept[l.RunID] = t
	}
	approvals, err := q.MaplePayrollApprovals(ctx, ids)
	if err != nil {
		return nil, err
	}
	names := map[int64][]string{}
	for _, a := range approvals {
		names[a.RunID] = append(names[a.RunID], a.ByName)
	}
	out := make([]Run, 0, len(rows))
	for _, r := range rows {
		period := r.Period.Time.Format(periodLayout)
		t := kept[r.ID]
		if r.Status == "draft" {
			t = current
		}
		t = withForward(t, fwd, period)
		if r.Kind == "bonus" {
			pool := r.AmountUgx.Int64
			t = Totals{Payslip: Payslip{Gross: pool, Net: pool, Cost: pool}}
		}
		approvedBy := names[r.ID]
		if approvedBy == nil {
			approvedBy = []string{}
		}
		out = append(out, Run{Period: period, Kind: r.Kind, Status: r.Status, PreparedBy: r.PreparedBy, Approvals: approvedBy, Totals: t})
	}
	return out, nil
}

func (h *Handler) loadPayroll(ctx context.Context, q *dbgen.Queries) (Payroll, error) {
	people, totals, err := staffPay(ctx, q, farFuture)
	if err != nil {
		return Payroll{}, err
	}
	rows, err := q.MapleBroughtForward(ctx, payrollPage)
	if err != nil {
		return Payroll{}, err
	}
	fwd := forwardFrom(rows)
	totals = withForward(totals, fwd, "all")
	rs, err := runs(ctx, q, totals, fwd)
	if err != nil {
		return Payroll{}, err
	}
	out := Payroll{AsOf: h.today().Format(time.DateOnly), Staff: people, Totals: totals, Statutory: statutoryOf(totals.Payslip), Runs: rs,
		ByMonth: []PayMonth{}}
	return withPayrollPlans(ctx, q, out, fwd, h.today())
}

func (h *Handler) payroll(w http.ResponseWriter, r *http.Request) {
	out, err := h.loadPayroll(r.Context(), dbgen.New(h.pool))
	if err != nil {
		fail(w, "payroll", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

type newSalary struct {
	GrossUGX    int64  `json:"gross_ugx"`
	EffectiveOn string `json:"effective_on"`
	Reason      string `json:"reason"`
	ApprovedBy  string `json:"approved_by"`
}

func (h *Handler) salary(w http.ResponseWriter, r *http.Request) {
	var in newSalary
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the new salary.")
		return
	}
	in.Reason, in.ApprovedBy = strings.TrimSpace(in.Reason), strings.TrimSpace(in.ApprovedBy)
	effective, err := time.Parse(time.DateOnly, strings.TrimSpace(in.EffectiveOn))
	switch {
	case in.Reason == "" || len([]rune(in.Reason)) > 200:
		err = badRequest("Give the reason for the salary change, in under 200 characters.")
	case in.GrossUGX <= 0:
		err = badRequest("Enter the new gross salary.")
	case len([]rune(in.ApprovedBy)) > 120:
		err = badRequest("Keep the approver's name under 120 characters.")
	case err != nil:
		err = badRequest("Enter the effective date as YYYY-MM-DD.")
	}
	if err != nil {
		fail(w, "salary", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		s, err := q.MapleStaffByRef(r.Context(), chi.URLParam(r, "ref"))
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such member of staff."}
		}
		if err != nil {
			return err
		}
		if float64(in.GrossUGX-s.GrossUgx)/float64(s.GrossUgx)*100 > riseNeedsApprovalPct && in.ApprovedBy == "" {
			return conflict("needs_approval", fmt.Sprintf("A rise above %d%% needs the Finance Director's approval: name who approved it.", riseNeedsApprovalPct))
		}
		if err := q.SetMapleStaffGross(r.Context(), dbgen.SetMapleStaffGrossParams{ID: s.ID, GrossUgx: in.GrossUGX}); err != nil {
			return err
		}
		return q.AddMapleSalaryChange(r.Context(), dbgen.AddMapleSalaryChangeParams{
			StaffID: s.ID, EffectiveOn: pgtype.Date{Time: effective, Valid: true}, GrossUgx: in.GrossUGX, Reason: in.Reason,
			ApprovedBy: in.ApprovedBy, ByUserID: pgtype.Int8{Int64: me, Valid: true},
		})
	})
	h.answer(w, r, "salary", err, http.StatusOK)
}

// answer replies with the whole payroll after a change, or with why the change was refused.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, what string, err error, status int) {
	if err != nil {
		fail(w, what, err)
		return
	}
	out, err := h.loadPayroll(r.Context(), dbgen.New(h.pool))
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, status, out)
}

func parsePeriod(s string) (time.Time, error) {
	t, err := time.Parse(periodLayout, strings.TrimSpace(s))
	if err != nil {
		return time.Time{}, badRequest("Choose the month as YYYY-MM.")
	}
	return t, nil
}

// runAnswer replies with one run as it now stands.
func (h *Handler) runAnswer(w http.ResponseWriter, r *http.Request, period time.Time, status int) {
	out, err := h.loadPayroll(r.Context(), dbgen.New(h.pool))
	if err != nil {
		fail(w, "payroll run", err)
		return
	}
	for _, run := range out.Runs {
		if run.Period == period.Format(periodLayout) {
			httpx.WriteJSON(w, status, run)
			return
		}
	}
	fail(w, "payroll run", errors.New("the run is gone"))
}

func (h *Handler) newRun(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Period string `json:"period"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the month to pay.")
		return
	}
	period, err := parsePeriod(in.Period)
	if err != nil {
		fail(w, "new run", err)
		return
	}
	_, err = dbgen.New(h.pool).AddMaplePayrollRun(r.Context(), pgtype.Date{Time: period, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		err = conflict("exists", fmt.Sprintf("%s already has a payroll run.", period.Format("Jan 2006")))
	}
	if err != nil {
		fail(w, "new run", err)
		return
	}
	h.runAnswer(w, r, period, http.StatusCreated)
}

// changeRun applies one step to a month's run in one transaction and answers with the run.
func (h *Handler) changeRun(w http.ResponseWriter, r *http.Request, what string, apply func(q *dbgen.Queries, run dbgen.MaplePayrollRunByPeriodRow, me int64) error) {
	period, err := parsePeriod(chi.URLParam(r, "period"))
	if err != nil {
		fail(w, what, err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		run, err := q.MaplePayrollRunByPeriod(r.Context(), pgtype.Date{Time: period, Valid: true})
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "There is no payroll run for that month."}
		}
		if err != nil {
			return err
		}
		return apply(q, run, me)
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	h.runAnswer(w, r, period, http.StatusOK)
}

func (h *Handler) submitRun(w http.ResponseWriter, r *http.Request) {
	var in struct {
		VarianceReviewed bool `json:"variance_reviewed"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether the flagged changes were reviewed.")
		return
	}
	h.changeRun(w, r, "submit run", func(q *dbgen.Queries, run dbgen.MaplePayrollRunByPeriodRow, me int64) error {
		if run.Status != "draft" {
			return conflict("not_draft", "This run has been submitted already.")
		}
		people, totals, err := staffPay(r.Context(), q, run.Period.Time)
		if err != nil {
			return err
		}
		if totals.Staff == 0 {
			return conflict("no_staff", "There is no one on the payroll to pay.")
		}
		for _, p := range people {
			if p.Flag != "" && !in.VarianceReviewed {
				return conflict("variance_not_reviewed", "Review each flagged change in pay before submitting the run.")
			}
		}
		name, err := q.MapleAdminName(r.Context(), me)
		if err != nil {
			return err
		}
		if err := q.KeepMaplePayrollLines(r.Context(), run.ID); err != nil {
			return err
		}
		return q.SubmitMaplePayrollRun(r.Context(), dbgen.SubmitMaplePayrollRunParams{ID: run.ID, PreparedByUserID: pgtype.Int8{Int64: me, Valid: true}, PreparedBy: name})
	})
}

func (h *Handler) approveRun(w http.ResponseWriter, r *http.Request) {
	h.changeRun(w, r, "approve run", func(q *dbgen.Queries, run dbgen.MaplePayrollRunByPeriodRow, me int64) error {
		switch run.Status {
		case "draft":
			return conflict("not_submitted", "This run hasn't been submitted for approval yet.")
		case "approved", "paid":
			return conflict("not_pending", fmt.Sprintf("This run is %s already.", run.Status))
		}
		if run.PreparedByUserID.Valid && run.PreparedByUserID.Int64 == me {
			return conflict("own_run", "The person who prepared the payroll cannot approve it.")
		}
		approvals, err := q.MaplePayrollApprovals(r.Context(), []int64{run.ID})
		if err != nil {
			return err
		}
		for _, a := range approvals {
			if a.ByUserID.Valid && a.ByUserID.Int64 == me {
				return conflict("already_approved", "You have approved this run; a second, different approver is needed.")
			}
		}
		name, err := q.MapleAdminName(r.Context(), me)
		if err != nil {
			return err
		}
		if err := q.AddMaplePayrollApproval(r.Context(), dbgen.AddMaplePayrollApprovalParams{RunID: run.ID, ByUserID: pgtype.Int8{Int64: me, Valid: true}, ByName: name}); err != nil {
			return err
		}
		if len(approvals)+1 < approversNeeded {
			return nil
		}
		return q.SetMaplePayrollRunStatus(r.Context(), dbgen.SetMaplePayrollRunStatusParams{ID: run.ID, Status: "approved"})
	})
}

func (h *Handler) payRun(w http.ResponseWriter, r *http.Request) {
	h.changeRun(w, r, "pay run", func(q *dbgen.Queries, run dbgen.MaplePayrollRunByPeriodRow, _ int64) error {
		if run.Status != "approved" {
			return conflict("not_approved", "A run is paid only after two approvals.")
		}
		return q.SetMaplePayrollRunStatus(r.Context(), dbgen.SetMaplePayrollRunStatusParams{ID: run.ID, Status: "paid"})
	})
}
