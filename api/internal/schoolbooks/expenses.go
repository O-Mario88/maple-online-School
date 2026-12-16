package schoolbooks

// A school's expenses (spec part H §39): recorded with their category, payee or supplier, department, campus, paying
// account and receipt; approved by someone other than their writer when at or above the school's approval threshold
// (approval only records the authorization); then posted to the ledger as one journal. A monthly expense repeats.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	expenseNumberForm = "E-%04d"
	maxPayee          = 200
	maxUnit           = 100
	minReason         = 5
	maxReason         = 300
)

var expenseMethods = []string{"cash", "bank", "mobile_money", "cheque", "card"}

type expenseOut struct {
	ID            int64   `json:"id"`
	Number        string  `json:"number"`
	Date          string  `json:"date"`
	Account       string  `json:"account"`
	AccountName   string  `json:"account_name"`
	Description   string  `json:"description"`
	AmountMinor   int64   `json:"amount_minor"`
	Method        string  `json:"method"`
	PaidFrom      string  `json:"paid_from"`
	PaidFromName  string  `json:"paid_from_name"`
	Supplier      int64   `json:"supplier"`
	Payee         string  `json:"payee"`
	Department    string  `json:"department"`
	Campus        string  `json:"campus"`
	Repeat        string  `json:"repeat"`
	Status        string  `json:"status"`
	Receipt       string  `json:"receipt"`
	NeedsApproval bool    `json:"needs_approval"`
	CreatedBy     string  `json:"created_by"`
	ApprovedBy    string  `json:"approved_by"`
	ApprovedAt    *string `json:"approved_at"`
	RejectedBy    string  `json:"rejected_by"`
	Rejection     string  `json:"rejection"`
	PostedAt      *string `json:"posted_at"`
}

type expenseIn struct {
	Date        string `json:"date"`
	Account     string `json:"account"`
	Description string `json:"description"`
	AmountMinor int64  `json:"amount_minor"`
	Method      string `json:"method"`
	PaidFrom    string `json:"paid_from"`
	Supplier    int64  `json:"supplier"`
	Payee       string `json:"payee"`
	Department  string `json:"department"`
	Campus      string `json:"campus"`
	Repeat      string `json:"repeat"`
	Status      string `json:"status"`
}

func expenseNumber(n int32) string { return fmt.Sprintf(expenseNumberForm, n) }

// checkExpense tidies an expense to record and answers what is wrong with it, or "".
func checkExpense(in *expenseIn) string {
	for _, f := range []*string{&in.Account, &in.Description, &in.Method, &in.PaidFrom, &in.Payee, &in.Department, &in.Campus, &in.Repeat, &in.Status} {
		*f = strings.TrimSpace(*f)
	}
	if in.Status == "" {
		in.Status = "pending"
	}
	if _, err := time.Parse(dateLayout, in.Date); err != nil {
		return "Give the expense's date as YYYY-MM-DD."
	}
	switch {
	case in.AmountMinor <= 0 || in.AmountMinor > maxBillAmount:
		return "The amount must be more than nothing."
	case !slices.Contains(expenseMethods, in.Method):
		return "Pay by cash, bank, mobile_money, cheque or card."
	case in.Supplier == 0 && in.Payee == "":
		return "Name the supplier or the person paid."
	case len([]rune(in.Payee)) > maxPayee || len([]rune(in.Description)) > maxDescription:
		return "Keep the payee to 200 characters and the description to 500."
	case len([]rune(in.Department)) > maxUnit || len([]rune(in.Campus)) > maxUnit:
		return "Keep the department and campus to 100 characters each."
	case in.Repeat != "" && in.Repeat != "monthly":
		return "An expense repeats monthly, or not at all."
	case in.Status != "draft" && in.Status != "pending":
		return "A new expense is a draft or waits to be posted."
	}
	return ""
}

func (h *Handler) loadExpenses(ctx context.Context, school int64) ([]expenseOut, error) {
	rows, err := h.q.SchoolExpenses(ctx, school)
	if err != nil {
		return nil, err
	}
	limit, set, err := threshold(ctx, h.q, school)
	if err != nil {
		return nil, err
	}
	out := make([]expenseOut, 0, len(rows))
	for _, x := range rows {
		out = append(out, expenseOut{
			ID: x.ID, Number: expenseNumber(x.Number), Date: x.SpentOn.Time.Format(dateLayout), Account: x.Account,
			AccountName: x.AccountName, Description: x.Description, AmountMinor: x.AmountMinor, Method: x.Method,
			PaidFrom: x.PaidFrom, PaidFromName: x.PaidFromName, Supplier: x.SupplierID.Int64, Payee: x.Payee,
			Department: x.Department, Campus: x.Campus, Repeat: x.Repeat, Status: x.Status, Receipt: x.Receipt,
			NeedsApproval: above(x.AmountMinor, limit, set), CreatedBy: x.CreatedByName, ApprovedBy: x.ApprovedBy,
			ApprovedAt: stamp(x.ApprovedAt), RejectedBy: x.RejectedBy, Rejection: x.Rejection, PostedAt: stamp(x.PostedAt),
		})
	}
	return out, nil
}

// expenses answers GET books/expenses/: every expense, newest first.
func (h *Handler) expenses(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	list, err := h.loadExpenses(r.Context(), school)
	if err != nil {
		serverError(w, "expenses", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) writeExpense(w http.ResponseWriter, r *http.Request, school, id int64, status int) {
	list, err := h.loadExpenses(r.Context(), school)
	if err != nil {
		serverError(w, "expenses", err)
		return
	}
	for _, x := range list {
		if x.ID == id {
			httpx.WriteJSON(w, status, x)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// expenseAccounts finds the expense's category and paying account, or answers what is wrong with them.
func (h *Handler) expenseAccounts(ctx context.Context, school int64, in expenseIn) (category, from int64, refusal string, err error) {
	acc, err := h.q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: in.Account})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (acc.Kind != "expense" || acc.Status != "active")) {
		return 0, 0, "Charge the expense to one of the school's active expense accounts.", nil
	}
	if err != nil {
		return 0, 0, "", fmt.Errorf("account: %w", err)
	}
	if in.PaidFrom == "" {
		return 0, 0, "Name the cash, bank or Mobile Money account the expense is paid from.", nil
	}
	from, refusal, err = payingAccount(ctx, h.q, school, in.PaidFrom)
	return acc.ID, from, refusal, err
}

func (h *Handler) createExpense(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in expenseIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the expense's date, category, amount, method, paying account and payee.")
		return
	}
	ctx := r.Context()
	var supplier pgtype.Int8
	if in.Supplier != 0 {
		sup, err := h.q.SchoolSupplier(ctx, dbgen.SchoolSupplierParams{SchoolID: school, ID: in.Supplier})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && sup.Status != "active") {
			badRequest(w, "Pay one of the school's active suppliers.")
			return
		}
		if err != nil {
			serverError(w, "supplier", err)
			return
		}
		supplier = pgtype.Int8{Int64: sup.ID, Valid: true}
		if strings.TrimSpace(in.Payee) == "" {
			in.Payee = sup.Name
		}
	}
	if problem := checkExpense(&in); problem != "" {
		badRequest(w, problem)
		return
	}
	category, from, refusal, err := h.expenseAccounts(ctx, school, in)
	if err != nil {
		serverError(w, "expense accounts", err)
		return
	}
	if refusal != "" {
		badRequest(w, refusal)
		return
	}
	day, _ := time.Parse(dateLayout, in.Date)
	id, err := h.q.CreateExpense(ctx, dbgen.CreateExpenseParams{
		SchoolID: school, SpentOn: pgtype.Date{Time: day, Valid: true}, AccountID: category, Description: in.Description,
		AmountMinor: in.AmountMinor, Method: in.Method, PaidFrom: from, SupplierID: supplier, Payee: in.Payee,
		Department: in.Department, Campus: in.Campus, Repeat: in.Repeat, Status: in.Status, CreatedBy: actor(r),
	})
	if err != nil {
		serverError(w, "create expense", err)
		return
	}
	h.record(r, school, "expense_created", "expense", id, "", nil, in)
	h.writeExpense(w, r, school, id, http.StatusCreated)
}

// expenseStep runs one step on an expense inside a transaction holding the school's ledger lock.
func (h *Handler) expenseStep(w http.ResponseWriter, r *http.Request, right finaccess.Right, action string,
	step func(ctx context.Context, q *dbgen.Queries, school int64, x dbgen.LockExpenseRow) (string, int, error)) {
	school, ok := h.finance(w, r, right)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	var status string
	refusal, code, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		x, err := q.LockExpense(ctx, dbgen.LockExpenseParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock expense: %w", err)
		}
		status = x.Status
		return step(ctx, q, school, x)
	})
	if err != nil {
		serverError(w, "expense", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, code)
		return
	}
	h.writeExpenseStep(w, r, school, id, action, status)
}

func (h *Handler) writeExpenseStep(w http.ResponseWriter, r *http.Request, school, id int64, action, was string) {
	list, err := h.loadExpenses(r.Context(), school)
	if err != nil {
		serverError(w, "expenses", err)
		return
	}
	for _, x := range list {
		if x.ID == id {
			h.record(r, school, action, "expense", id, x.Number, map[string]any{"status": was}, map[string]any{"status": x.Status, "amount_minor": x.AmountMinor, "rejection": x.Rejection})
			httpx.WriteJSON(w, http.StatusOK, x)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// approveExpense records that someone other than its writer authorizes the expense; it posts nothing.
func (h *Handler) approveExpense(w http.ResponseWriter, r *http.Request) {
	by := actor(r)
	h.expenseStep(w, r, finaccess.Approve, "expense_approved", func(ctx context.Context, q *dbgen.Queries, _ int64, x dbgen.LockExpenseRow) (string, int, error) {
		if x.Status != "pending" {
			return expenseNumber(x.Number) + " is " + x.Status + "; only an expense waiting to be posted is approved.", http.StatusConflict, nil
		}
		if x.CreatedBy == by {
			return "Someone other than the person who recorded the expense approves it.", http.StatusForbidden, nil
		}
		return "", 0, q.ApproveExpense(ctx, dbgen.ApproveExpenseParams{By: by, ID: x.ID})
	})
}

// rejectExpense sends an expense back with the reason; it can't be posted until recorded again.
func (h *Handler) rejectExpense(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Give the reason for sending the expense back.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if n := len([]rune(reason)); n < minReason || n > maxReason {
		badRequest(w, "Give the reason for sending the expense back in 5 to 300 characters.")
		return
	}
	by := actor(r)
	h.expenseStep(w, r, finaccess.Approve, "expense_rejected", func(ctx context.Context, q *dbgen.Queries, _ int64, x dbgen.LockExpenseRow) (string, int, error) {
		if x.Status != "pending" && x.Status != "approved" {
			return expenseNumber(x.Number) + " is " + x.Status + "; only an expense not yet posted is sent back.", http.StatusConflict, nil
		}
		return "", 0, q.RejectExpense(ctx, dbgen.RejectExpenseParams{By: by, Reason: reason, ID: x.ID})
	})
}

// postExpense books the expense against its paying account on the day it was spent, once any approval it needs is in.
func (h *Handler) postExpense(w http.ResponseWriter, r *http.Request) {
	by := actor(r)
	h.expenseStep(w, r, finaccess.Post, "expense_posted", func(ctx context.Context, q *dbgen.Queries, school int64, x dbgen.LockExpenseRow) (string, int, error) {
		if x.Status != "pending" && x.Status != "approved" {
			return expenseNumber(x.Number) + " is " + x.Status + "; only an expense waiting to be posted is posted.", http.StatusConflict, nil
		}
		limit, set, err := threshold(ctx, q, school)
		if err != nil {
			return "", 0, err
		}
		if above(x.AmountMinor, limit, set) && x.Status != "approved" {
			return expenseNumber(x.Number) + " is at or above the school's approval threshold; it is posted once approved.", http.StatusConflict, nil
		}
		if x.AccountStatus != "active" || x.PaidFromStatus != "active" {
			return "The expense's category or paying account is inactive.", http.StatusConflict, nil
		}
		memo := strings.TrimSpace(x.Description + " — " + x.Payee)
		journal, err := postPairOn(ctx, q, school, by, expenseNumber(x.Number), memo, x.AccountID, x.PaidFrom, x.AmountMinor, x.SpentOn.Time)
		if err != nil {
			return "", 0, err
		}
		return "", 0, q.PostExpense(ctx, dbgen.PostExpenseParams{By: by, JournalID: pgtype.Int8{Int64: journal, Valid: true}, ID: x.ID})
	})
}

// repeatExpense records next month's copy of a monthly expense, waiting to be posted.
func (h *Handler) repeatExpense(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	var next int64
	refusal, code, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		x, err := q.LockExpense(ctx, dbgen.LockExpenseParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock expense: %w", err)
		}
		if x.Repeat != "monthly" {
			return expenseNumber(x.Number) + " doesn't repeat.", http.StatusBadRequest, nil
		}
		next, err = q.CreateExpense(ctx, dbgen.CreateExpenseParams{
			SchoolID: school, SpentOn: pgtype.Date{Time: x.SpentOn.Time.AddDate(0, 1, 0), Valid: true}, AccountID: x.AccountID,
			Description: x.Description, AmountMinor: x.AmountMinor, Method: x.Method, PaidFrom: x.PaidFrom, SupplierID: x.SupplierID,
			Payee: x.Payee, Department: x.Department, Campus: x.Campus, Repeat: x.Repeat, Status: "pending", CreatedBy: actor(r),
		})
		return "", 0, err
	})
	if err != nil {
		serverError(w, "repeat expense", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, code)
		return
	}
	h.record(r, school, "expense_repeated", "expense", next, "", map[string]any{"from": id}, nil)
	h.writeExpense(w, r, school, next, http.StatusCreated)
}
