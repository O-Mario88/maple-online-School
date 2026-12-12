package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Corporate Expenses & Accounts Payable: every bill Maple records waits for approval, two approvers
// above UGX 10,000,000 and never the person who recorded it, before it is paid.

const (
	// ReceiptFrom is the amount from which a bill needs its receipt or invoice.
	ReceiptFrom = 500_000
	// DualApprovalAbove is the amount above which a bill needs two approvers.
	DualApprovalAbove = 10_000_000
	dueWeekDays       = 7
	dueMonthDays      = 30
	trendMonths       = 12
	maxReason         = 300
)

// Categories are the kinds of spending, in the order the page lists them.
var Categories = []string{"Cloud & Infra", "Software & AI", "Salaries & Benefits", "Marketing & Growth", "Contractors & Services", "Admin & Operations"}

type Step struct {
	By     string    `json:"by"`
	Action string    `json:"action"`
	Note   string    `json:"note"`
	At     time.Time `json:"at"`
}

type Expense struct {
	Ref             string `json:"ref"`
	RecordedOn      string `json:"recorded_on"`
	Description     string `json:"description"`
	Category        string `json:"category"`
	Vendor          string `json:"vendor"`
	CostCentre      string `json:"cost_centre"`
	AmountUGX       int64  `json:"amount_ugx"`
	DueOn           string `json:"due_on"`
	Receipt         bool   `json:"receipt"`
	Status          string `json:"status"`
	ApprovalsNeeded int    `json:"approvals_needed"`
	Approvals       int    `json:"approvals"`
	Steps           []Step `json:"steps"`
}

// Payable is what Maple still owes (bills pending or approved), by when it falls due.
type Payable struct {
	Total    int64 `json:"total"`
	Overdue  int64 `json:"overdue"`
	DueWeek  int64 `json:"due_week"`
	DueMonth int64 `json:"due_month"`
}

type Amount struct {
	Label     string `json:"label"`
	AmountUGX int64  `json:"amount_ugx"`
}

// Year is this calendar year's bills, rejected ones left out, with the year's budget and what Maple had spent by
// the same day last year.
type Year struct {
	Count         int   `json:"count"`
	Spent         int64 `json:"spent"`
	Paid          int64 `json:"paid"`
	Budget        int64 `json:"budget"`
	SpentLastYear int64 `json:"spent_last_year"`
}

type Expenses struct {
	AsOf        string       `json:"as_of"`
	Expenses    []Expense    `json:"expenses"`
	Payable     Payable      `json:"payable"`
	Year        Year         `json:"year"`
	ByCategory  []Amount     `json:"by_category"`
	ByMonth     []MonthSpend `json:"by_month"`
	Recurring   Recurring    `json:"recurring"`
	CostCentres []string     `json:"cost_centres"`
}

// row is a stored bill, whichever query read it.
type row struct {
	id                                                     int64
	ref, description, category, vendor, costCentre, status string
	recordedOn, dueOn                                      time.Time
	amount                                                 int64
	receipt                                                bool
}

func needed(amount int64) int {
	if amount > DualApprovalAbove {
		return 2
	}
	return 1
}

func expenseOf(r row, steps []dbgen.MapleExpenseStepsRow) Expense {
	e := Expense{
		Ref: r.ref, RecordedOn: r.recordedOn.Format(time.DateOnly), Description: r.description, Category: r.category,
		Vendor: r.vendor, CostCentre: r.costCentre, AmountUGX: r.amount, DueOn: r.dueOn.Format(time.DateOnly),
		Receipt: r.receipt, Status: r.status, ApprovalsNeeded: needed(r.amount), Steps: []Step{},
	}
	for _, s := range steps {
		if s.ExpenseID != r.id {
			continue
		}
		e.Steps = append(e.Steps, Step{By: s.ByName, Action: s.Action, Note: s.Note, At: s.At.Time})
		if s.Action == "approved" {
			e.Approvals++
		}
	}
	return e
}

// figures counts what the page shows from the bills themselves, as of today.
func figures(list []Expense, today time.Time) (Payable, Year, []Amount, []MonthSpend) {
	var p Payable
	var y Year
	byCategory := map[string]int64{}
	byMonth := map[string]int64{}
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-trendMonths, 0)
	for _, e := range list {
		recorded, _ := time.Parse(time.DateOnly, e.RecordedOn)
		due, _ := time.Parse(time.DateOnly, e.DueOn)
		if e.Status == "pending" || e.Status == "approved" {
			p.Total += e.AmountUGX
			switch days := int(due.Sub(today).Hours() / 24); {
			case days < 0:
				p.Overdue += e.AmountUGX
			case days <= dueWeekDays:
				p.DueWeek += e.AmountUGX
			case days <= dueMonthDays:
				p.DueMonth += e.AmountUGX
			}
		}
		if e.Status == "rejected" {
			continue
		}
		if recorded.Year() == today.Year() {
			y.Count++
			y.Spent += e.AmountUGX
			byCategory[e.Category] += e.AmountUGX
			if e.Status == "paid" {
				y.Paid += e.AmountUGX
			}
		}
		if !recorded.Before(first) {
			byMonth[recorded.Format("2006-01")] += e.AmountUGX
		}
	}
	categories := make([]Amount, 0, len(Categories))
	for _, c := range Categories {
		categories = append(categories, Amount{Label: c, AmountUGX: byCategory[c]})
	}
	months := make([]MonthSpend, 0, trendMonths)
	for i := range trendMonths {
		m := first.AddDate(0, i, 0).Format("2006-01")
		months = append(months, MonthSpend{Label: m, AmountUGX: byMonth[m]})
	}
	return p, y, categories, months
}

func date(d pgtype.Date) time.Time { return d.Time }

// loadExpenses reads every bill with its approval trail, newest first.
func loadExpenses(ctx context.Context, q *dbgen.Queries) ([]Expense, error) {
	rows, err := q.MapleExpenses(ctx)
	if err != nil {
		return nil, fmt.Errorf("expenses: %w", err)
	}
	ids := make([]int64, 0, len(rows))
	for _, x := range rows {
		ids = append(ids, x.ID)
	}
	steps, err := q.MapleExpenseSteps(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("expense steps: %w", err)
	}
	list := make([]Expense, 0, len(rows))
	for _, x := range rows {
		list = append(list, expenseOf(row{id: x.ID, ref: x.Ref, description: x.Description, category: x.Category, vendor: x.Vendor,
			costCentre: x.CostCentre, status: x.Status, recordedOn: date(x.RecordedOn), dueOn: date(x.DueOn), amount: x.AmountUgx, receipt: x.Receipt}, steps))
	}
	return list, nil
}

// recordedExpenses is the page counted from the bills alone, before anything brought forward or planned.
func recordedExpenses(ctx context.Context, q *dbgen.Queries, today time.Time) (Expenses, error) {
	list, err := loadExpenses(ctx, q)
	if err != nil {
		return Expenses{}, err
	}
	out := Expenses{AsOf: today.Format(time.DateOnly), Expenses: list}
	out.Payable, out.Year, out.ByCategory, out.ByMonth = figures(list, today)
	return out, nil
}

func (h *Handler) expenses(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	today := h.today()
	out, err := recordedExpenses(r.Context(), q, today)
	if err != nil {
		fail(w, "expenses", err)
		return
	}
	p, err := loadPlans(r.Context(), q)
	if err != nil {
		fail(w, "expense plans", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, withPlans(out, p, today))
}

type newExpense struct {
	Description string `json:"description"`
	Category    string `json:"category"`
	Vendor      string `json:"vendor"`
	CostCentre  string `json:"cost_centre"`
	AmountUGX   int64  `json:"amount_ugx"`
	DueOn       string `json:"due_on"`
	Receipt     bool   `json:"receipt"`
}

func badRequest(detail string) error {
	return refused{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

// check validates a new bill and returns its due date.
func (n *newExpense) check() (time.Time, error) {
	n.Description, n.Vendor, n.CostCentre = strings.TrimSpace(n.Description), strings.TrimSpace(n.Vendor), strings.TrimSpace(n.CostCentre)
	switch {
	case n.Vendor == "" || len(n.Vendor) > 120:
		return time.Time{}, badRequest("Enter the vendor.")
	case n.CostCentre == "" || len(n.CostCentre) > 60:
		return time.Time{}, badRequest("Choose the cost centre.")
	case !slices.Contains(Categories, n.Category):
		return time.Time{}, badRequest("Choose a category.")
	case n.AmountUGX <= 0:
		return time.Time{}, badRequest("Enter the amount.")
	case n.AmountUGX >= ReceiptFrom && !n.Receipt:
		return time.Time{}, badRequest("Attach the receipt or invoice: it is required from UGX 500,000.")
	case len(n.Description) > 200:
		return time.Time{}, badRequest("Keep the description under 200 characters.")
	}
	due, err := time.Parse(time.DateOnly, n.DueOn)
	if err != nil {
		return time.Time{}, badRequest("Enter the due date as YYYY-MM-DD.")
	}
	if n.Description == "" {
		n.Description = n.Vendor
	}
	return due, nil
}

func (h *Handler) record(w http.ResponseWriter, r *http.Request) {
	var in newExpense
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the bill's details.")
		return
	}
	due, err := in.check()
	if err != nil {
		fail(w, "record expense", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	today := h.today()
	var out Expense
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		if err := q.LockMapleExpenseNumbers(r.Context()); err != nil {
			return err
		}
		prefix := fmt.Sprintf("EXP-%d-", today.Year())
		last, err := q.LastMapleExpenseNumber(r.Context(), prefix)
		if err != nil {
			return err
		}
		x, err := q.AddMapleExpense(r.Context(), dbgen.AddMapleExpenseParams{
			Ref: fmt.Sprintf("%s%04d", prefix, last+1), RecordedOn: pgtype.Date{Time: today, Valid: true}, Description: in.Description,
			Category: in.Category, Vendor: in.Vendor, CostCentre: in.CostCentre, AmountUgx: in.AmountUGX,
			DueOn: pgtype.Date{Time: due, Valid: true}, Receipt: in.Receipt,
		})
		if err != nil {
			return err
		}
		if err := h.step(r.Context(), q, x.ID, me, "recorded", ""); err != nil {
			return err
		}
		out, err = h.load(r.Context(), q, x.Ref)
		return err
	})
	if err != nil {
		fail(w, "record expense", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) step(ctx context.Context, q *dbgen.Queries, expense, by int64, action, note string) error {
	name, err := q.MapleAdminName(ctx, by)
	if err != nil {
		return err
	}
	return q.AddMapleExpenseStep(ctx, dbgen.AddMapleExpenseStepParams{
		ExpenseID: expense, ByUserID: pgtype.Int8{Int64: by, Valid: true}, ByName: name, Action: action, Note: note,
	})
}

var errUnknown = refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such bill."}

// locked reads a bill for change, with its steps.
func locked(ctx context.Context, q *dbgen.Queries, ref string) (row, []dbgen.MapleExpenseStepsRow, error) {
	x, err := q.MapleExpenseByRef(ctx, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return row{}, nil, errUnknown
	}
	if err != nil {
		return row{}, nil, err
	}
	steps, err := q.MapleExpenseSteps(ctx, []int64{x.ID})
	if err != nil {
		return row{}, nil, err
	}
	return row{id: x.ID, ref: x.Ref, description: x.Description, category: x.Category, vendor: x.Vendor, costCentre: x.CostCentre,
		status: x.Status, recordedOn: date(x.RecordedOn), dueOn: date(x.DueOn), amount: x.AmountUgx, receipt: x.Receipt}, steps, nil
}

func (h *Handler) load(ctx context.Context, q *dbgen.Queries, ref string) (Expense, error) {
	x, steps, err := locked(ctx, q, ref)
	if err != nil {
		return Expense{}, err
	}
	return expenseOf(x, steps), nil
}

// change applies one approval, payment or rejection to a bill in one transaction and answers with it.
func (h *Handler) change(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, q *dbgen.Queries, x row, steps []dbgen.MapleExpenseStepsRow, me int64) error) {
	ref := chi.URLParam(r, "ref")
	me := identity.UserFrom(r.Context()).ID
	var out Expense
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		x, steps, err := locked(r.Context(), q, ref)
		if err != nil {
			return err
		}
		if err := apply(tx, q, x, steps, me); err != nil {
			return err
		}
		out, err = h.load(r.Context(), q, ref)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func conflict(code, detail string) error {
	return refused{status: http.StatusConflict, code: code, detail: detail}
}

func (h *Handler) approve(w http.ResponseWriter, r *http.Request) {
	h.change(w, r, "approve expense", func(_ pgx.Tx, q *dbgen.Queries, x row, steps []dbgen.MapleExpenseStepsRow, me int64) error {
		if x.status != "pending" {
			return conflict("not_pending", fmt.Sprintf("%s is %s, not waiting for approval.", x.ref, x.status))
		}
		approvals := 0
		for _, s := range steps {
			switch {
			case s.Action == "recorded" && s.ByUserID.Int64 == me:
				return conflict("own_expense", "The person who recorded a bill cannot approve it.")
			case s.Action == "approved" && s.ByUserID.Int64 == me:
				return conflict("already_approved", "You have approved this already; a second, different approver is needed.")
			case s.Action == "approved":
				approvals++
			}
		}
		if err := h.step(r.Context(), q, x.id, me, "approved", ""); err != nil {
			return err
		}
		if approvals+1 < needed(x.amount) {
			return nil
		}
		return q.SetMapleExpenseStatus(r.Context(), dbgen.SetMapleExpenseStatusParams{ID: x.id, Status: "approved"})
	})
}

// payMethods are the ways Maple pays a bill; the payment's step keeps the one used.
var payMethods = map[string]bool{"Bank Transfer": true, "Corporate Card": true, "Mobile Money": true}

func (h *Handler) pay(w http.ResponseWriter, r *http.Request) {
	// How it was paid is optional: a call with no body pays it without saying.
	var in struct {
		Method string `json:"method"`
	}
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &in); err != nil || (in.Method != "" && !payMethods[in.Method]) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Pay by Bank Transfer, Corporate Card or Mobile Money.")
			return
		}
	}
	h.change(w, r, "pay expense", func(tx pgx.Tx, q *dbgen.Queries, x row, _ []dbgen.MapleExpenseStepsRow, me int64) error {
		if x.status != "approved" {
			return conflict("not_approved", fmt.Sprintf("%s must be approved before it is paid.", x.ref))
		}
		if err := h.step(r.Context(), q, x.id, me, "paid", in.Method); err != nil {
			return err
		}
		// The bill reaches Maple's books, so profit before tax counts it (phase 27j).
		e, err := ledger.MapleExpense("expense:"+x.ref, h.today(), x.ref, x.category, x.amount, in.Method)
		if err != nil {
			return err
		}
		if _, err := ledger.Post(r.Context(), tx, e); err != nil {
			return fmt.Errorf("ledger %s: %w", e.Key, err)
		}
		return q.SetMapleExpenseStatus(r.Context(), dbgen.SetMapleExpenseStatusParams{ID: x.id, Status: "paid"})
	})
}

func (h *Handler) reject(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" || len(strings.TrimSpace(in.Reason)) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason for rejecting it.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	h.change(w, r, "reject expense", func(_ pgx.Tx, q *dbgen.Queries, x row, _ []dbgen.MapleExpenseStepsRow, me int64) error {
		switch x.status {
		case "paid":
			return conflict("already_paid", "A paid bill cannot be rejected; record a refund instead.")
		case "rejected":
			return conflict("not_pending", fmt.Sprintf("%s is rejected already.", x.ref))
		}
		if err := h.step(r.Context(), q, x.id, me, "rejected", reason); err != nil {
			return err
		}
		return q.SetMapleExpenseStatus(r.Context(), dbgen.SetMapleExpenseStatusParams{ID: x.id, Status: "rejected"})
	})
}
