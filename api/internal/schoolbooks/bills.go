package schoolbooks

// A school's vendor bills (Accounts Payable): recorded as drafts or sent for approval, against a supplier or a vendor
// named on the bill; approving one posts its expense against the account holding the payable role, and each payment,
// in part or in full, clears that from the account it is paid from.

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
	maxVendor          = 200
	maxSupplierInvoice = 80
	maxBillAmount      = 1_000_000_000_000
	rolePayable        = "payable"
	roleBank           = "bank"
	billNumberForm     = "B-%04d"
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
	// The supplier the bill is from (0 when only the vendor is named) and the supplier's own invoice number.
	Supplier        int64  `json:"supplier"`
	SupplierInvoice string `json:"supplier_invoice"`
	PaidMinor       int64  `json:"paid_minor"`
	BalanceMinor    int64  `json:"balance_minor"`
}

type billIn struct {
	Vendor      string `json:"vendor"`
	Description string `json:"description"`
	Account     string `json:"account"`
	AmountMinor int64  `json:"amount_minor"`
	Date        string `json:"date"`
	Due         string `json:"due"`
	Status      string `json:"status"`
	// Supplier, when given, names the vendor and sets the due date from its payment terms if Due is empty.
	Supplier        int64  `json:"supplier"`
	SupplierInvoice string `json:"supplier_invoice"`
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
			Supplier: b.SupplierID.Int64, SupplierInvoice: b.SupplierInvoice, PaidMinor: b.PaidMinor, BalanceMinor: b.AmountMinor - b.PaidMinor,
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
	in.SupplierInvoice = strings.TrimSpace(in.SupplierInvoice)
	if in.Status == "" {
		in.Status = "pending"
	}
	switch {
	case in.Vendor == "" || len([]rune(in.Vendor)) > maxVendor:
		return "Name the vendor, in at most 200 characters."
	case len([]rune(in.SupplierInvoice)) > maxSupplierInvoice:
		return "Keep the supplier's invoice number to 80 characters."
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
	ctx := r.Context()
	var supplier pgtype.Int8
	if in.Supplier != 0 {
		sup, err := h.q.SchoolSupplier(ctx, dbgen.SchoolSupplierParams{SchoolID: school, ID: in.Supplier})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && sup.Status != "active") {
			badRequest(w, "Raise the bill against one of the school's active suppliers.")
			return
		}
		if err != nil {
			serverError(w, "supplier", err)
			return
		}
		supplier = pgtype.Int8{Int64: sup.ID, Valid: true}
		in.Vendor = sup.Name
		if date, err := time.Parse(dateLayout, in.Date); err == nil && in.Due == "" {
			in.Due = date.AddDate(0, 0, int(sup.TermsDays)).Format(dateLayout)
		}
	}
	if problem := checkBill(&in); problem != "" {
		badRequest(w, problem)
		return
	}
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
	refusal, status, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		id, err = q.CreateBill(ctx, dbgen.CreateBillParams{
			SchoolID: school, Vendor: in.Vendor, Description: in.Description, AccountID: acc.ID, AmountMinor: in.AmountMinor,
			BillDate: pgtype.Date{Time: date, Valid: true}, DueOn: pgtype.Date{Time: due, Valid: true}, Status: in.Status, CreatedBy: actor(r),
			SupplierID: supplier, SupplierInvoice: in.SupplierInvoice,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return "A bill for " + in.Vendor + "'s invoice " + in.SupplierInvoice + " is already recorded.", http.StatusConflict, nil
		}
		return "", 0, err
	})
	if err != nil {
		serverError(w, "create bill", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	h.record(r, school, "bill_created", "bill", id, in.SupplierInvoice, nil,
		map[string]any{"vendor": in.Vendor, "supplier": in.Supplier, "account": in.Account, "amount_minor": in.AmountMinor})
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
	before := h.billState(ctx, school, id)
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
	action := "bill_paid"
	if strings.HasSuffix(r.URL.Path, "/approve/") {
		action = "bill_approved"
	}
	h.record(r, school, action, "bill", id, "", before, h.billState(ctx, school, id))
	h.answerBill(w, r, school, id, http.StatusOK)
}

// billState is what the audit trail keeps of a bill around a step: its status and what has been paid.
func (h *Handler) billState(ctx context.Context, school, id int64) map[string]any {
	list, err := h.loadBills(ctx, school)
	if err != nil {
		return nil
	}
	for _, b := range list {
		if b.ID == id {
			return map[string]any{"number": b.Number, "status": b.Status, "amount_minor": b.AmountMinor, "paid_minor": b.PaidMinor}
		}
	}
	return nil
}

// roleAccount finds the account holding a role, or answers what the school must set up.
func roleAccount(ctx context.Context, q *dbgen.Queries, school int64, role, missing string) (int64, string, error) {
	id, err := q.SchoolAccountByRole(ctx, dbgen.SchoolAccountByRoleParams{SchoolID: school, Role: pgtype.Text{String: role, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, missing, nil
	}
	return id, "", err
}

// postPair writes one journal, dated now, moving amount from the credited account to the debited one.
func postPair(ctx context.Context, q *dbgen.Queries, school int64, by pgtype.Int8, ref, memo string, debit, credit, amount int64) (int64, error) {
	return postPairOn(ctx, q, school, by, ref, memo, debit, credit, amount, time.Time{})
}

// postPairOn is postPair dated on the day the money moved (now when day is zero); a closed period refuses it.
func postPairOn(ctx context.Context, q *dbgen.Queries, school int64, by pgtype.Int8, ref, memo string, debit, credit, amount int64, day time.Time) (int64, error) {
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
		SchoolID: school, Kind: journalKindAdj, Reference: ref, Memo: memo, CreatedBy: by,
		CreatedAt: pgtype.Timestamptz{Time: day, Valid: !day.IsZero()},
	})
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
	h.moveBill(w, r, finaccess.Post, func(ctx context.Context, q *dbgen.Queries, school int64, b dbgen.LockBillRow) (string, int, error) {
		if b.Status != "pending" {
			return billNumber(b.Number) + " is " + b.Status + "; only a bill waiting for approval can be approved.", http.StatusConflict, nil
		}
		limit, set, err := threshold(ctx, q, school)
		if err != nil {
			return "", 0, err
		}
		if above(b.AmountMinor, limit, set) {
			if refusal, status, err := spendAuthorization(ctx, q, school, finaccess.OnBill, b.ID, "bill_approved", by.Int64, billNumber(b.Number)); err != nil || refusal != "" {
				return refusal, status, err
			}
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

// payBill pays an approved bill from the account named (by default the one holding the bank role): the amount given,
// or all it still owes. A payment debits Accounts Payable, so the expense booked on approval is never booked again.
func (h *Handler) payBill(w http.ResponseWriter, r *http.Request) {
	by := actor(r)
	var in struct {
		AmountMinor int64  `json:"amount_minor"`
		Account     string `json:"account"`
	}
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &in); err != nil || in.AmountMinor < 0 {
			badRequest(w, "Send the amount to pay and, if not the bank, the account it is paid from.")
			return
		}
	}
	h.moveBill(w, r, finaccess.Post, func(ctx context.Context, q *dbgen.Queries, school int64, b dbgen.LockBillRow) (string, int, error) {
		if b.Status != "approved" && b.Status != "part_paid" {
			return billNumber(b.Number) + " is " + b.Status + "; a bill is paid once it is approved.", http.StatusConflict, nil
		}
		amount := in.AmountMinor
		if amount == 0 {
			amount = b.AmountMinor - b.PaidMinor
		}
		if amount > b.AmountMinor-b.PaidMinor {
			return "Pay up to what " + billNumber(b.Number) + " still owes.", http.StatusBadRequest, nil
		}
		payable, missing, err := roleAccount(ctx, q, school, rolePayable, "Mark one liability account as the school's Accounts Payable before paying bills.")
		if err != nil || missing != "" {
			return missing, http.StatusConflict, err
		}
		from, refusal, err := payingAccount(ctx, q, school, in.Account)
		if err != nil || refusal != "" {
			return refusal, http.StatusBadRequest, err
		}
		if from == 0 {
			return "Mark the bank account bills are paid from before paying bills.", http.StatusConflict, nil
		}
		journal, err := postPair(ctx, q, school, by, billNumber(b.Number), "Payment to "+b.Vendor, payable, from, amount)
		if err != nil {
			return "", 0, err
		}
		if err := q.AddBillPayment(ctx, dbgen.AddBillPaymentParams{BillID: b.ID, AmountMinor: amount, AccountID: from, JournalID: journal, By: by}); err != nil {
			return "", 0, fmt.Errorf("bill payment: %w", err)
		}
		return "", 0, q.MarkBillPaid(ctx, dbgen.MarkBillPaidParams{AmountMinor: amount, By: by, JournalID: journal, ID: b.ID})
	})
}

// payingAccount finds the account a bill is paid from: the code given, which must be an active cash, bank or Mobile
// Money account, or else the account holding the bank role (0 when there is none).
func payingAccount(ctx context.Context, q *dbgen.Queries, school int64, code string) (int64, string, error) {
	if code == "" {
		id, _, err := roleAccount(ctx, q, school, roleBank, "")
		return id, "", err
	}
	a, err := q.AccountForPayment(ctx, dbgen.AccountForPaymentParams{SchoolID: school, Code: code})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, "The school has no account " + code + ".", nil
	}
	if err != nil {
		return 0, "", fmt.Errorf("paying account: %w", err)
	}
	moneyRole := a.Role.Valid && (a.Role.String == "cash" || a.Role.String == "bank" || a.Role.String == "mobile")
	if a.Kind != "asset" || a.Status != "active" || (!a.IsBank && !moneyRole) {
		return 0, "Pay bills from an active cash, bank or Mobile Money account.", nil
	}
	return a.ID, "", nil
}
