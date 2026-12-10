package schoolbooks

// A school's vendor bills (Accounts Payable): recorded as drafts or sent for approval; approving one posts its
// expense against the account holding the payable role, and paying it clears that from the bank.

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxVendor      = 200
	maxBillAmount  = 1_000_000_000_000
	rolePayable    = "payable"
	roleBank       = "bank"
	billNumberForm = "B-%04d"
)

type billOut struct {
	ID           int64   `json:"id"`
	Number       string  `json:"number"`
	Vendor       string  `json:"vendor"`
	Description  string  `json:"description"`
	Account      string  `json:"account"`
	AccountName  string  `json:"account_name"`
	AmountMinor  int64   `json:"amount_minor"`
	Date         string  `json:"date"`
	Due          string  `json:"due"`
	Status       string  `json:"status"`
	ApprovedBy   string  `json:"approved_by"`
	ApprovedAt   *string `json:"approved_at"`
	PaidAt       *string `json:"paid_at"`
	CreatedAtISO string  `json:"created_at"`
}

type billIn struct {
	Vendor      string `json:"vendor"`
	Description string `json:"description"`
	Account     string `json:"account"`
	AmountMinor int64  `json:"amount_minor"`
	Date        string `json:"date"`
	Due         string `json:"due"`
	Status      string `json:"status"`
}

func billNumber(n int32) string { return fmt.Sprintf(billNumberForm, n) }

func stamp(t pgtype.Timestamptz) *string {
	if !t.Valid {
		return nil
	}
	s := t.Time.UTC().Format(time.RFC3339)
	return &s
}

func (h *Handler) loadBills(ctx context.Context, school int64) ([]billOut, error) {
	rows, err := h.q.SchoolBills(ctx, school)
	if err != nil {
		return nil, err
	}
	out := make([]billOut, 0, len(rows))
	for _, b := range rows {
		out = append(out, billOut{
			ID: b.ID, Number: billNumber(b.Number), Vendor: b.Vendor, Description: b.Description, Account: b.Account,
			AccountName: b.AccountName, AmountMinor: b.AmountMinor, Date: b.BillDate.Time.Format(dateLayout),
			Due: b.DueOn.Time.Format(dateLayout), Status: b.Status, ApprovedBy: b.ApprovedBy,
			ApprovedAt: stamp(b.ApprovedAt), PaidAt: stamp(b.PaidAt), CreatedAtISO: b.CreatedAt.Time.UTC().Format(time.RFC3339),
		})
	}
	return out, nil
}

// bills answers GET books/bills/: every bill, newest first.
func (h *Handler) bills(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	list, err := h.loadBills(r.Context(), school)
	if err != nil {
		serverError(w, "bills", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) answerBill(w http.ResponseWriter, r *http.Request, school, id int64, status int) {
	list, err := h.loadBills(r.Context(), school)
	if err != nil {
		serverError(w, "bills", err)
		return
	}
	for _, b := range list {
		if b.ID == id {
			httpx.WriteJSON(w, status, b)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// checkBill answers what is wrong with a bill to record, or "".
func checkBill(in *billIn) string {
	in.Vendor, in.Description = strings.TrimSpace(in.Vendor), strings.TrimSpace(in.Description)
	if in.Status == "" {
		in.Status = "pending"
	}
	switch {
	case in.Vendor == "" || len([]rune(in.Vendor)) > maxVendor:
		return "Name the vendor, in at most 200 characters."
	case len([]rune(in.Description)) > maxDescription:
		return "Keep the description to 500 characters."
	case in.AmountMinor <= 0 || in.AmountMinor > maxBillAmount:
		return "The amount must be more than nothing."
	case in.Status != "draft" && in.Status != "pending":
		return "A new bill is a draft or waits for approval."
	}
	date, err := time.Parse(dateLayout, in.Date)
	if err != nil {
		return "Give the bill's date as YYYY-MM-DD."
	}
	due, err := time.Parse(dateLayout, in.Due)
	if err != nil || due.Before(date) {
		return "The bill falls due on or after its date (YYYY-MM-DD)."
	}
	return ""
}

func (h *Handler) createBill(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in billIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the bill's vendor, expense account, amount, date and due date.")
		return
	}
	if problem := checkBill(&in); problem != "" {
		badRequest(w, problem)
		return
	}
	ctx := r.Context()
	acc, err := h.q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: in.Account})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (acc.Kind != "expense" || acc.Status != "active")) {
		badRequest(w, "Charge the bill to one of the school's active expense accounts.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	date, _ := time.Parse(dateLayout, in.Date)
	due, _ := time.Parse(dateLayout, in.Due)
	var id int64
	_, _, err = h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		id, err = q.CreateBill(ctx, dbgen.CreateBillParams{
			SchoolID: school, Vendor: in.Vendor, Description: in.Description, AccountID: acc.ID, AmountMinor: in.AmountMinor,
			BillDate: pgtype.Date{Time: date, Valid: true}, DueOn: pgtype.Date{Time: due, Valid: true}, Status: in.Status, CreatedBy: actor(r),
		})
		return "", 0, err
	})
	if err != nil {
		serverError(w, "create bill", err)
		return
	}
	h.record(r, school, "bill_created", "bill", id, "", nil, map[string]any{"vendor": in.Vendor, "account": in.Account, "amount_minor": in.AmountMinor})
	h.answerBill(w, r, school, id, http.StatusCreated)
}

// moveBill runs a bill's next step (approve or pay) in one transaction with the ledger posting.
func (h *Handler) moveBill(w http.ResponseWriter, r *http.Request, right finaccess.Right, step func(ctx context.Context, q *dbgen.Queries, school int64, b dbgen.LockBillRow) (string, int, error)) {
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
	refusal, status, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		b, err := q.LockBill(ctx, dbgen.LockBillParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock bill: %w", err)
		}
		return step(ctx, q, school, b)
	})
	if err != nil {
		serverError(w, "bill", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	action := map[finaccess.Right]string{finaccess.Approve: "bill_approved", finaccess.Post: "bill_paid"}[right]
	h.record(r, school, action, "bill", id, "", nil, nil)
	h.answerBill(w, r, school, id, http.StatusOK)
}

// roleAccount finds the account holding a role, or answers what the school must set up.
func roleAccount(ctx context.Context, q *dbgen.Queries, school int64, role, missing string) (int64, string, error) {
	id, err := q.SchoolAccountByRole(ctx, dbgen.SchoolAccountByRoleParams{SchoolID: school, Role: pgtype.Text{String: role, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, missing, nil
	}
	return id, "", err
}

// postPair writes one journal moving amount from the credited account to the debited one.
func postPair(ctx context.Context, q *dbgen.Queries, school int64, by pgtype.Int8, ref, memo string, debit, credit, amount int64) (int64, error) {
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{SchoolID: school, Kind: journalKindAdj, Reference: ref, Memo: memo, CreatedBy: by})
	if err != nil {
		return 0, fmt.Errorf("journal: %w", err)
	}
	for _, e := range []dbgen.AddEntryParams{
		{JournalID: journal, AccountID: debit, Currency: currency, DebitMinor: amount},
		{JournalID: journal, AccountID: credit, Currency: currency, CreditMinor: amount},
	} {
		if err := q.AddEntry(ctx, e); err != nil {
			return 0, fmt.Errorf("ledger entry: %w", err)
		}
	}
	return journal, nil
}

func (h *Handler) approveBill(w http.ResponseWriter, r *http.Request) {
	by := actor(r)
	h.moveBill(w, r, finaccess.Approve, func(ctx context.Context, q *dbgen.Queries, school int64, b dbgen.LockBillRow) (string, int, error) {
		if b.Status != "pending" {
			return billNumber(b.Number) + " is " + b.Status + "; only a bill waiting for approval can be approved.", http.StatusConflict, nil
		}
		limit, set, err := threshold(ctx, q, school)
		if err != nil {
			return "", 0, err
		}
		if above(b.AmountMinor, limit, set) && b.CreatedBy == by {
			return "Someone other than the person who raised the bill approves it.", http.StatusForbidden, nil
		}
		payable, missing, err := roleAccount(ctx, q, school, rolePayable, "Mark one liability account as the school's Accounts Payable before approving bills.")
		if err != nil || missing != "" {
			return missing, http.StatusConflict, err
		}
		journal, err := postPair(ctx, q, school, by, billNumber(b.Number), "Bill from "+b.Vendor, b.AccountID, payable, b.AmountMinor)
		if err != nil {
			return "", 0, err
		}
		return "", 0, q.MarkBillApproved(ctx, dbgen.MarkBillApprovedParams{By: by, JournalID: pgtype.Int8{Int64: journal, Valid: true}, ID: b.ID})
	})
}

func (h *Handler) payBill(w http.ResponseWriter, r *http.Request) {
	by := actor(r)
	h.moveBill(w, r, finaccess.Post, func(ctx context.Context, q *dbgen.Queries, school int64, b dbgen.LockBillRow) (string, int, error) {
		if b.Status != "approved" {
			return billNumber(b.Number) + " is " + b.Status + "; a bill is paid once it is approved.", http.StatusConflict, nil
		}
		payable, missing, err := roleAccount(ctx, q, school, rolePayable, "Mark one liability account as the school's Accounts Payable before paying bills.")
		if err != nil || missing != "" {
			return missing, http.StatusConflict, err
		}
		bank, missing, err := roleAccount(ctx, q, school, roleBank, "Mark the bank account bills are paid from before paying bills.")
		if err != nil || missing != "" {
			return missing, http.StatusConflict, err
		}
		journal, err := postPair(ctx, q, school, by, billNumber(b.Number), "Payment to "+b.Vendor, payable, bank, b.AmountMinor)
		if err != nil {
			return "", 0, err
		}
		return "", 0, q.MarkBillPaid(ctx, dbgen.MarkBillPaidParams{By: by, JournalID: pgtype.Int8{Int64: journal, Valid: true}, ID: b.ID})
	})
}
