package books

// What the Corporate Payroll page shows beyond Maple's staff and runs: the company's figures brought forward from
// before the staff held here (maple_brought_forward, page "payroll": a measure for "all" adds to today's totals, a
// measure for a month adds to that month's run and trend), the twelve months to the last closed run, its cost a year
// before, the coming payroll calendar and the month's statutory payments; and the two things an admin does here
// besides running the payroll: recording the statutory payments with their reference, and the log of who looked at
// whose pay.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	payrollPage = "payroll"
	// Statutory payments for a month fall due on this day of the next.
	statutoryDueDay = 15
	maxReference    = 40
)

// PayMonth is one month on the payroll trend.
type PayMonth struct {
	Period string `json:"period"`
	Net    int64  `json:"net"`
	Cost   int64  `json:"cost"`
}

// PayDate is a payroll still to come.
type PayDate struct {
	Label string `json:"label"`
	RunOn string `json:"run_on"`
}

// withForward adds what a period brought forward to a run's or the page's totals.
func withForward(t Totals, f forwardOf, period string) Totals {
	t.Gross += f.get("gross", period)
	t.Paye += f.get("paye", period)
	t.NssfEmployee += f.get("nssf_employee", period)
	t.Wht += f.get("wht", period)
	t.Deductions += f.get("deductions", period)
	t.Net += f.get("net", period)
	t.NssfEmployer += f.get("nssf_employer", period)
	t.Benefits += f.get("benefits", period)
	t.Cost += f.get("cost", period)
	t.Staff += int(f.get("staff", period))
	return t
}

// monthOf is a month's net pay and cost: its salary run once submitted, otherwise what it brought forward.
func monthOf(rs []Run, f forwardOf, period string) PayMonth {
	for _, r := range rs {
		if r.Kind == "salary" && r.Period == period && r.Status != "draft" {
			return PayMonth{Period: period, Net: r.Totals.Net, Cost: r.Totals.Cost}
		}
	}
	return PayMonth{Period: period, Net: f.get("net", period), Cost: f.get("cost", period)}
}

func withPayrollPlans(ctx context.Context, q *dbgen.Queries, out Payroll, f forwardOf, today time.Time) (Payroll, error) {
	dates, err := q.MaplePayrollCalendar(ctx, pgtype.Date{Time: today, Valid: true})
	if err != nil {
		return Payroll{}, err
	}
	out.Calendar = make([]PayDate, 0, len(dates))
	for _, d := range dates {
		out.Calendar = append(out.Calendar, PayDate{Label: d.Label, RunOn: day(d.RunOn)})
	}
	closed, err := q.LastClosedMaplePayrollRun(ctx, pgtype.Date{Time: farFuture, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return Payroll{}, err
	}
	month := closed.Period.Time
	out.ClosedPeriod = month.Format(periodLayout)
	for i := trendMonths - 1; i >= 0; i-- {
		out.ByMonth = append(out.ByMonth, monthOf(out.Runs, f, month.AddDate(0, -i, 0).Format(periodLayout)))
	}
	out.LastYearCost = monthOf(out.Runs, f, month.AddDate(-1, 0, 0).Format(periodLayout)).Cost
	out.Statutory.Period = out.ClosedPeriod
	out.Statutory.DueOn = time.Date(month.Year(), month.Month()+1, statutoryDueDay, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
	paid, err := q.MapleStatutoryPayment(ctx, closed.Period)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return Payroll{}, err
	}
	out.Statutory.PaidRef, out.Statutory.PaidOn = paid.Reference, paid.PaidAt.Time.Format(time.DateOnly)
	return out, nil
}

// statutory records PAYE, WHT and NSSF paid for a month whose salary run is approved, with the payment reference.
func (h *Handler) statutory(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Period    string `json:"period"`
		Reference string `json:"reference"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the month and the payment reference.")
		return
	}
	in.Reference = strings.TrimSpace(in.Reference)
	period, err := parsePeriod(in.Period)
	if err == nil && (in.Reference == "" || len([]rune(in.Reference)) > maxReference) {
		err = badRequest("Enter the URA / NSSF payment reference.")
	}
	if err != nil {
		fail(w, "statutory payment", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		run, err := q.MaplePayrollRunByPeriod(r.Context(), pgtype.Date{Time: period, Valid: true})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && run.Status != "approved" && run.Status != "paid") {
			return conflict("not_closed", fmt.Sprintf("%s's payroll isn't approved yet, so nothing is owed for it.", period.Format("Jan 2006")))
		}
		if err != nil {
			return err
		}
		page, err := h.loadPayroll(r.Context(), q)
		if err != nil {
			return err
		}
		var owed int64
		for _, x := range page.Runs {
			if x.Kind == "salary" && x.Period == period.Format(periodLayout) {
				owed = statutoryOf(x.Totals.Payslip).Total
			}
		}
		name, err := q.MapleAdminName(r.Context(), me)
		if err != nil {
			return err
		}
		_, err = q.AddMapleStatutoryPayment(r.Context(), dbgen.AddMapleStatutoryPaymentParams{
			Period: pgtype.Date{Time: period, Valid: true}, Reference: in.Reference, AmountUgx: owed,
			PaidByUserID: pgtype.Int8{Int64: me, Valid: true}, PaidBy: name,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return conflict("already_paid", fmt.Sprintf("%s's statutory payments are recorded already.", period.Format("Jan 2006")))
		}
		return err
	})
	h.answer(w, r, "statutory payment", err, http.StatusCreated)
}

// payAccess are the looks at pay an admin's screen reports: one person's payslip, or every salary on the register.
var payAccess = map[string]bool{"payslip_viewed": true, "salaries_shown": true}

// access logs who looked at whose pay.
func (h *Handler) access(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action   string `json:"action"`
		StaffRef string `json:"staff_ref"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !payAccess[in.Action] || (in.Action == "payslip_viewed") == (in.StaffRef == "") {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say which payslip was viewed, or that the salaries were shown.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	q := dbgen.New(h.pool)
	var staff pgtype.Int8
	if in.StaffRef != "" {
		s, err := q.MapleStaffMember(r.Context(), in.StaffRef)
		if errors.Is(err, pgx.ErrNoRows) {
			err = refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such member of staff."}
		}
		if err != nil {
			fail(w, "payroll access", err)
			return
		}
		staff = pgtype.Int8{Int64: s.ID, Valid: true}
	}
	name, err := q.MapleAdminName(r.Context(), me)
	if err == nil {
		err = q.AddMaplePayrollAccess(r.Context(), dbgen.AddMaplePayrollAccessParams{ByUserID: pgtype.Int8{Int64: me, Valid: true}, ByName: name, StaffID: staff, Action: in.Action})
	}
	if err != nil {
		fail(w, "payroll access", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// sendPayslip emails one person their payslip for the month as their pay stands, and logs that it was sent.
func (h *Handler) sendPayslip(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	q := dbgen.New(h.pool)
	s, err := q.MapleStaffMember(r.Context(), chi.URLParam(r, "ref"))
	if errors.Is(err, pgx.ErrNoRows) {
		err = refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such member of staff."}
	}
	if err == nil && (s.Email == "" || h.mail == nil) {
		err = conflict("no_email", s.Name+" has no email address on file, so the payslip can't be sent.")
	}
	if err != nil {
		fail(w, "payslip email", err)
		return
	}
	p := payslipFor(s.GrossUgx, s.Employment)
	month := h.today().Format("January 2006")
	msg := signup.Message{
		To:      s.Email,
		Subject: fmt.Sprintf("%s payslip, %s", maple, month),
		Body: fmt.Sprintf("Dear %s,\n\nYour payslip for %s:\n\nGross pay: %s\nPAYE: %s\nNSSF (5%%): %s\nWithholding tax: %s\nNet pay: %s\n\n%s\n",
			s.Name, month, money(p.Gross, "UGX"), money(p.Paye, "UGX"), money(p.NssfEmployee, "UGX"), money(p.Wht, "UGX"), money(p.Net, "UGX"), maple),
	}
	if err := h.mail.Send(r.Context(), msg); err != nil {
		fail(w, "payslip email", refused{status: http.StatusBadGateway, code: "mail_failed", detail: "The payslip couldn't be emailed. Please try again."})
		return
	}
	name, err := q.MapleAdminName(r.Context(), me)
	if err == nil {
		err = q.AddMaplePayrollAccess(r.Context(), dbgen.AddMaplePayrollAccessParams{ByUserID: pgtype.Int8{Int64: me, Valid: true}, ByName: name,
			StaffID: pgtype.Int8{Int64: s.ID, Valid: true}, Action: "payslip_sent"})
	}
	if err != nil {
		fail(w, "payslip email", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// RecordedPayroll is what Maple's stored staff count today and what its last approved or paid salary run kept, before
// anything the page brings forward; closed is empty when no run is closed. The design seeder brings forward the rest.
func RecordedPayroll(ctx context.Context, db dbgen.DBTX) (current, closed Totals, err error) {
	q := dbgen.New(db)
	_, current, err = staffPay(ctx, q, farFuture)
	if err != nil {
		return Totals{}, Totals{}, err
	}
	rs, err := runs(ctx, q, current, forwardOf{})
	if err != nil {
		return Totals{}, Totals{}, err
	}
	for _, r := range rs {
		if r.Kind == "salary" && (r.Status == "approved" || r.Status == "paid") {
			return current, r.Totals, nil
		}
	}
	return current, Totals{}, nil
}
