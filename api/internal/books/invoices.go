package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Invoices: what Maple bills schools and independent learners, in UGX. An invoice is a draft until it is issued;
// payments, full or part, get a receipt, and a credit note takes an amount off what is owed, always with a reason.
// The status is worked out, never stored: Draft, Paid, Overdue (past its due date), Partially Paid or Pending.

const (
	invoicesPath = "/api/v1/command/invoices/"
	// netDays is the payment term: an invoice falls due 14 days after it is issued.
	netDays     = 14
	adultAge    = 18
	vatPct      = 18
	maxLines    = 50
	perDay      = 999
	institution = "Institution"
	learner     = "Student"
)

// PaymentMethods are the ways a payment can reach Maple.
var PaymentMethods = []string{"Mobile Money (MoMo)", "Airtel Money", "Bank Transfer", "Card (Flutterwave)", "Cash"}

type InvoiceLine struct {
	Description  string `json:"description"`
	Qty          int32  `json:"qty"`
	UnitPriceUGX int64  `json:"unit_price_ugx"`
}

type InvoicePayment struct {
	Receipt   string `json:"receipt"`
	AmountUGX int64  `json:"amount_ugx"`
	Method    string `json:"method"`
	PaidOn    string `json:"paid_on"`
}

type CreditNote struct {
	Number    string `json:"number"`
	AmountUGX int64  `json:"amount_ugx"`
	Reason    string `json:"reason"`
	IssuedOn  string `json:"issued_on"`
}

type InvoiceEvent struct {
	By     string    `json:"by"`
	Kind   string    `json:"kind"`
	Action string    `json:"action"`
	At     time.Time `json:"at"`
}

type InvoiceTotals struct {
	Subtotal int64 `json:"subtotal_ugx"`
	Discount int64 `json:"discount_ugx"`
	Tax      int64 `json:"tax_ugx"`
	Total    int64 `json:"total_ugx"`
	Paid     int64 `json:"paid_ugx"`
	Credited int64 `json:"credited_ugx"`
	Balance  int64 `json:"balance_ugx"`
}

type Invoice struct {
	Number      string           `json:"number"`
	Kind        string           `json:"kind"`
	Customer    string           `json:"customer"`
	Place       string           `json:"place"`
	Description string           `json:"description"`
	Contact     string           `json:"contact"`
	Notes       string           `json:"notes"`
	IssuedOn    string           `json:"issued_on"`
	DueOn       string           `json:"due_on"`
	Draft       bool             `json:"draft"`
	DiscountUGX int64            `json:"discount_ugx"`
	TaxPct      int16            `json:"tax_pct"`
	LearnerAge  *int16           `json:"learner_age,omitempty"`
	Guardian    string           `json:"guardian"`
	Lines       []InvoiceLine    `json:"lines"`
	Payments    []InvoicePayment `json:"payments"`
	Credits     []CreditNote     `json:"credits"`
	Events      []InvoiceEvent   `json:"events"`
	Totals      InvoiceTotals    `json:"totals"`
	Status      string           `json:"status"`
}

// InvoiceFigures are counted from the issued invoices; drafts owe nothing yet.
type InvoiceFigures struct {
	InvoicedUGX  int64 `json:"invoiced_ugx"`
	PaidUGX      int64 `json:"paid_ugx"`
	PendingUGX   int64 `json:"pending_ugx"`
	OverdueUGX   int64 `json:"overdue_ugx"`
	Institutions int   `json:"institutions"`
	Learners     int   `json:"learners"`
}

type InvoicesPage struct {
	AsOf     string         `json:"as_of"`
	Invoices []Invoice      `json:"invoices"`
	Figures  InvoiceFigures `json:"figures"`
}

// money writes an amount the way the page does: UGX 1,000,000.
func money(n int64) string {
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return "UGX " + s
}

func totalsOf(i Invoice) InvoiceTotals {
	var t InvoiceTotals
	for _, l := range i.Lines {
		t.Subtotal += int64(l.Qty) * l.UnitPriceUGX
	}
	t.Discount = min(i.DiscountUGX, t.Subtotal)
	t.Tax = ((t.Subtotal-t.Discount)*int64(i.TaxPct) + 50) / 100
	t.Total = t.Subtotal - t.Discount + t.Tax
	for _, p := range i.Payments {
		t.Paid += p.AmountUGX
	}
	for _, c := range i.Credits {
		t.Credited += c.AmountUGX
	}
	t.Balance = max(0, t.Total-t.Paid-t.Credited)
	return t
}

func statusOf(i Invoice, today time.Time) string {
	switch {
	case i.Draft:
		return "Draft"
	case i.Totals.Balance <= 0:
		return "Paid"
	case today.Format(time.DateOnly) > i.DueOn:
		return "Overdue"
	case i.Totals.Paid+i.Totals.Credited > 0:
		return "Partially Paid"
	}
	return "Pending"
}

// assemble reads the invoices' lines, payments, credit notes and history and works out their totals and status.
func assemble(ctx context.Context, q *dbgen.Queries, rows []dbgen.MapleInvoicesRow, today time.Time) ([]Invoice, error) {
	ids := make([]int64, len(rows))
	at := make(map[int64]int, len(rows))
	out := make([]Invoice, len(rows))
	for n, x := range rows {
		ids[n], at[x.ID] = x.ID, n
		out[n] = Invoice{Number: x.Number, Kind: x.Kind, Customer: x.Customer, Place: x.Place, Description: x.Description,
			Contact: x.Contact, Notes: x.Notes, IssuedOn: day(x.IssuedOn), DueOn: day(x.DueOn), Draft: x.Draft,
			DiscountUGX: x.DiscountUgx, TaxPct: x.TaxPct, Guardian: x.Guardian,
			Lines: []InvoiceLine{}, Payments: []InvoicePayment{}, Credits: []CreditNote{}, Events: []InvoiceEvent{}}
		if x.LearnerAge.Valid {
			age := x.LearnerAge.Int16
			out[n].LearnerAge = &age
		}
	}
	lines, err := q.MapleInvoiceLines(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, l := range lines {
		i := &out[at[l.InvoiceID]]
		i.Lines = append(i.Lines, InvoiceLine{Description: l.Description, Qty: l.Qty, UnitPriceUGX: l.UnitPriceUgx})
	}
	payments, err := q.MapleInvoicePayments(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, p := range payments {
		i := &out[at[p.InvoiceID]]
		i.Payments = append(i.Payments, InvoicePayment{Receipt: p.Receipt, AmountUGX: p.AmountUgx, Method: p.Method, PaidOn: day(p.PaidOn)})
	}
	credits, err := q.MapleInvoiceCredits(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, c := range credits {
		i := &out[at[c.InvoiceID]]
		i.Credits = append(i.Credits, CreditNote{Number: c.Number, AmountUGX: c.AmountUgx, Reason: c.Reason, IssuedOn: day(c.IssuedOn)})
	}
	events, err := q.MapleInvoiceEvents(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, e := range events {
		i := &out[at[e.InvoiceID]]
		i.Events = append(i.Events, InvoiceEvent{By: e.ByName, Kind: e.Kind, Action: e.Action, At: e.At.Time})
	}
	for n := range out {
		out[n].Totals = totalsOf(out[n])
		out[n].Status = statusOf(out[n], today)
	}
	return out, nil
}

func invoiceFigures(list []Invoice) InvoiceFigures {
	var f InvoiceFigures
	customers := map[string]map[string]bool{institution: {}, learner: {}}
	for _, i := range list {
		customers[i.Kind][strings.ToLower(i.Customer)] = true
		if i.Draft {
			continue
		}
		f.InvoicedUGX += i.Totals.Total
		f.PaidUGX += i.Totals.Paid
		if i.Status == "Overdue" {
			f.OverdueUGX += i.Totals.Balance
		} else {
			f.PendingUGX += i.Totals.Balance
		}
	}
	f.Institutions, f.Learners = len(customers[institution]), len(customers[learner])
	return f
}

func (h *Handler) invoices(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleInvoices(r.Context())
	if err != nil {
		fail(w, "invoices", err)
		return
	}
	today := h.today()
	list, err := assemble(r.Context(), q, rows, today)
	if err != nil {
		fail(w, "invoices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, InvoicesPage{AsOf: today.Format(time.DateOnly), Invoices: list, Figures: invoiceFigures(list)})
}

type newInvoice struct {
	Kind        string        `json:"kind"`
	Customer    string        `json:"customer"`
	Place       string        `json:"place"`
	Description string        `json:"description"`
	Contact     string        `json:"contact"`
	Notes       string        `json:"notes"`
	Draft       bool          `json:"draft"`
	DiscountUGX int64         `json:"discount_ugx"`
	TaxPct      int16         `json:"tax_pct"`
	LearnerAge  *int16        `json:"learner_age"`
	Guardian    string        `json:"guardian"`
	Lines       []InvoiceLine `json:"lines"`
}

// check validates a new invoice in the words the page shows.
func (n *newInvoice) check() error {
	n.Customer, n.Place, n.Description = strings.TrimSpace(n.Customer), strings.TrimSpace(n.Place), strings.TrimSpace(n.Description)
	n.Contact, n.Notes, n.Guardian = strings.TrimSpace(n.Contact), strings.TrimSpace(n.Notes), strings.TrimSpace(n.Guardian)
	switch {
	case n.Kind != institution && n.Kind != learner:
		return badRequest("Choose whether it bills an institution or an independent learner.")
	case n.Customer == "" || len(n.Customer) > 120:
		return badRequest("Enter who the invoice is for.")
	case len(n.Place) > 60 || len(n.Description) > 160 || len(n.Contact) > 160 || len(n.Notes) > 400 || len(n.Guardian) > 120:
		return badRequest("Keep the details shorter.")
	case n.TaxPct != 0 && n.TaxPct != vatPct:
		return badRequest("Tax is VAT at 18% or none.")
	case n.DiscountUGX < 0:
		return badRequest("The discount can't be below zero.")
	case len(n.Lines) == 0:
		return badRequest("Add at least one item.")
	case len(n.Lines) > maxLines:
		return badRequest("An invoice holds at most 50 items.")
	}
	for k, l := range n.Lines {
		n.Lines[k].Description = strings.TrimSpace(l.Description)
		if n.Lines[k].Description == "" || len(n.Lines[k].Description) > 160 || l.Qty < 1 || l.Qty > 100_000 || l.UnitPriceUGX < 0 || l.UnitPriceUGX > 10_000_000_000 {
			return badRequest("Give each item a description, a quantity and a price.")
		}
	}
	if n.Description == "" {
		n.Description = n.Lines[0].Description
	}
	if n.Kind == institution {
		n.LearnerAge, n.Guardian = nil, ""
		return nil
	}
	if n.LearnerAge != nil && (*n.LearnerAge < 5 || *n.LearnerAge > 99) {
		return badRequest("Enter the learner's age.")
	}
	if n.LearnerAge != nil && *n.LearnerAge < adultAge && n.Guardian == "" {
		return badRequest("A learner under 18 is billed to their parent or guardian: enter their name.")
	}
	return nil
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func (h *Handler) raise(w http.ResponseWriter, r *http.Request) {
	var in newInvoice
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the invoice's details.")
		return
	}
	if err := in.check(); err != nil {
		fail(w, "raise invoice", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	today := h.today()
	var out Invoice
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		if err := q.LockMapleInvoiceNumbers(r.Context()); err != nil {
			return err
		}
		prefix := "INV-" + today.Format("20060102") + "-"
		last, err := q.LastMapleInvoiceNumber(r.Context(), prefix)
		if err != nil {
			return err
		}
		if last >= perDay {
			return conflict("numbers_used", "Maple has raised 999 invoices today; raise this one tomorrow.")
		}
		age := pgtype.Int2{}
		if in.LearnerAge != nil {
			age = pgtype.Int2{Int16: *in.LearnerAge, Valid: true}
		}
		number := fmt.Sprintf("%s%03d", prefix, last+1)
		id, err := q.AddMapleInvoice(r.Context(), dbgen.AddMapleInvoiceParams{
			Number: number, Kind: in.Kind, Customer: in.Customer, Place: in.Place, Description: in.Description,
			Contact: in.Contact, Notes: in.Notes, IssuedOn: pgDate(today), DueOn: pgDate(today.AddDate(0, 0, netDays)),
			Draft: in.Draft, DiscountUgx: in.DiscountUGX, TaxPct: in.TaxPct, LearnerAge: age, Guardian: in.Guardian,
		})
		if err != nil {
			return err
		}
		for k, l := range in.Lines {
			if err := q.AddMapleInvoiceLine(r.Context(), dbgen.AddMapleInvoiceLineParams{
				InvoiceID: id, Position: int16(k + 1), Description: l.Description, Qty: l.Qty, UnitPriceUgx: l.UnitPriceUGX,
			}); err != nil {
				return err
			}
		}
		action := "Invoice created"
		if in.Draft {
			action = "Draft saved"
		}
		if err := invoiceEvent(r.Context(), q, id, me, "created", action); err != nil {
			return err
		}
		out, err = h.oneInvoice(r.Context(), q, number)
		return err
	})
	if err != nil {
		fail(w, "raise invoice", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func invoiceEvent(ctx context.Context, q *dbgen.Queries, invoice, by int64, kind, action string) error {
	name, err := q.MapleAdminName(ctx, by)
	if err != nil {
		return err
	}
	return q.AddMapleInvoiceEvent(ctx, dbgen.AddMapleInvoiceEventParams{
		InvoiceID: invoice, ByUserID: pgtype.Int8{Int64: by, Valid: true}, ByName: name, Kind: kind, Action: action,
	})
}

var errNoInvoice = refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such invoice."}

// lockedInvoice reads one invoice for change, with everything on it.
func (h *Handler) lockedInvoice(ctx context.Context, q *dbgen.Queries, number string) (int64, Invoice, error) {
	x, err := q.MapleInvoiceByNumber(ctx, number)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, Invoice{}, errNoInvoice
	}
	if err != nil {
		return 0, Invoice{}, err
	}
	list, err := assemble(ctx, q, []dbgen.MapleInvoicesRow{dbgen.MapleInvoicesRow(x)}, h.today())
	if err != nil {
		return 0, Invoice{}, err
	}
	return x.ID, list[0], nil
}

func (h *Handler) oneInvoice(ctx context.Context, q *dbgen.Queries, number string) (Invoice, error) {
	_, i, err := h.lockedInvoice(ctx, q, number)
	return i, err
}

// changeInvoice applies one step to an invoice in one transaction and answers with it.
func (h *Handler) changeInvoice(w http.ResponseWriter, r *http.Request, what string, apply func(q *dbgen.Queries, id int64, i Invoice, me int64) error) {
	number := chi.URLParam(r, "number")
	me := identity.UserFrom(r.Context()).ID
	var out Invoice
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		id, i, err := h.lockedInvoice(r.Context(), q, number)
		if err != nil {
			return err
		}
		if err := apply(q, id, i, me); err != nil {
			return err
		}
		out, err = h.oneInvoice(r.Context(), q, number)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) issueInvoice(w http.ResponseWriter, r *http.Request) {
	h.changeInvoice(w, r, "issue invoice", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if !i.Draft {
			return conflict("not_draft", i.Number+" has already been issued.")
		}
		today := h.today()
		if err := q.IssueMapleInvoice(r.Context(), dbgen.IssueMapleInvoiceParams{ID: id, IssuedOn: pgDate(today), DueOn: pgDate(today.AddDate(0, 0, netDays))}); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "issued", "Draft issued")
	})
}

// owed checks an amount against what is still owed on an issued invoice.
func owed(i Invoice, amount int64, what string) error {
	if i.Draft {
		return conflict("draft", "Issue the draft before recording "+what+".")
	}
	if amount > i.Totals.Balance {
		return conflict("more_than_balance", "That is more than the balance of "+money(i.Totals.Balance)+".")
	}
	return nil
}

func suffix(number string) string { return strings.TrimPrefix(number, "INV-") }

func (h *Handler) payInvoice(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountUGX int64  `json:"amount_ugx"`
		Method    string `json:"method"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The payment must be more than zero.")
		return
	}
	if !slices.Contains(PaymentMethods, in.Method) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose how it was paid.")
		return
	}
	h.changeInvoice(w, r, "record payment", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if err := owed(i, in.AmountUGX, "payments"); err != nil {
			return err
		}
		receipt := fmt.Sprintf("RCT-%s-%d", suffix(i.Number), len(i.Payments)+1)
		if err := q.AddMapleInvoicePayment(r.Context(), dbgen.AddMapleInvoicePaymentParams{
			InvoiceID: id, Receipt: receipt, AmountUgx: in.AmountUGX, Method: in.Method, PaidOn: pgDate(h.today()),
		}); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "payment", fmt.Sprintf("Payment of %s recorded (%s), receipt %s", money(in.AmountUGX), in.Method, receipt))
	})
}

func (h *Handler) creditInvoice(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountUGX int64  `json:"amount_ugx"`
		Reason    string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the credit note's amount and reason.")
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	switch {
	case in.Reason == "" || len(in.Reason) > maxReason:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give a reason for the credit note.")
		return
	case in.AmountUGX <= 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The credit must be more than zero.")
		return
	}
	h.changeInvoice(w, r, "credit note", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if err := owed(i, in.AmountUGX, "credit notes"); err != nil {
			return err
		}
		number := fmt.Sprintf("CN-%s-%d", suffix(i.Number), len(i.Credits)+1)
		if err := q.AddMapleInvoiceCredit(r.Context(), dbgen.AddMapleInvoiceCreditParams{
			InvoiceID: id, Number: number, AmountUgx: in.AmountUGX, Reason: in.Reason, IssuedOn: pgDate(h.today()),
		}); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "credit", fmt.Sprintf("Credit note %s for %s: %s", number, money(in.AmountUGX), in.Reason))
	})
}
