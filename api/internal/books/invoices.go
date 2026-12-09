package books

import (
	"context"
	"errors"
	"fmt"
	"math"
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

// Invoices: what Maple bills schools and independent learners, in UGX, KES or USD. An invoice is a draft until it is
// issued; payments, full or part, get a receipt, and a credit note takes an amount off what is owed, always with a
// reason. The status is worked out, never stored: Draft, Paid, Overdue (past its due date), Partially Paid or Pending.
// Amounts are kept in the invoice's currency, in its smallest unit (shillings for UGX, cents for KES and USD), and
// counted in UGX for the page's figures at the rate the invoice was raised at.

const (
	invoicesPath = "/api/v1/command/invoices/"
	// netDays is the payment term: an invoice falls due 14 days after it is issued.
	netDays     = 14
	netTerms    = "Net 14"
	adultAge    = 18
	vatPct      = 18
	maxLines    = 50
	perDay      = 999
	institution = "Institution"
	learner     = "Student"
	ugx         = "UGX"
	// centsPer is how many minor units make one KES or USD.
	centsPer = 100
)

// PaymentMethods are the ways a payment can reach Maple.
var PaymentMethods = []string{"Mobile Money (MoMo)", "Airtel Money", "Bank Transfer", "Card (Flutterwave)", "Cash at school"}

// Currencies are what Maple invoices in.
var Currencies = []string{ugx, "KES", "USD"}

type InvoiceLine struct {
	Description    string `json:"description"`
	Qty            int32  `json:"qty"`
	UnitPriceMinor int64  `json:"unit_price_minor"`
}

type InvoicePayment struct {
	Receipt     string `json:"receipt"`
	AmountMinor int64  `json:"amount_minor"`
	Method      string `json:"method"`
	PaidOn      string `json:"paid_on"`
}

type CreditNote struct {
	Number      string `json:"number"`
	AmountMinor int64  `json:"amount_minor"`
	Reason      string `json:"reason"`
	IssuedOn    string `json:"issued_on"`
}

type InvoiceEvent struct {
	By     string    `json:"by"`
	Kind   string    `json:"kind"`
	Action string    `json:"action"`
	At     time.Time `json:"at"`
}

// InvoiceTotals are in the invoice's currency, with the total and balance also in UGX.
type InvoiceTotals struct {
	Subtotal   int64 `json:"subtotal_minor"`
	Discount   int64 `json:"discount_minor"`
	Tax        int64 `json:"tax_minor"`
	Total      int64 `json:"total_minor"`
	Paid       int64 `json:"paid_minor"`
	Credited   int64 `json:"credited_minor"`
	Balance    int64 `json:"balance_minor"`
	TotalUGX   int64 `json:"total_ugx"`
	BalanceUGX int64 `json:"balance_ugx"`
}

type Invoice struct {
	Number        string           `json:"number"`
	Kind          string           `json:"kind"`
	Customer      string           `json:"customer"`
	Place         string           `json:"place"`
	Description   string           `json:"description"`
	Contact       string           `json:"contact"`
	Notes         string           `json:"notes"`
	IssuedOn      string           `json:"issued_on"`
	DueOn         string           `json:"due_on"`
	Draft         bool             `json:"draft"`
	Currency      string           `json:"currency"`
	UGXRate       float64          `json:"ugx_rate"`
	Recurring     bool             `json:"recurring"`
	Terms         string           `json:"terms"`
	DiscountMinor int64            `json:"discount_minor"`
	TaxPct        int16            `json:"tax_pct"`
	LearnerAge    *int16           `json:"learner_age,omitempty"`
	Guardian      string           `json:"guardian"`
	Lines         []InvoiceLine    `json:"lines"`
	Payments      []InvoicePayment `json:"payments"`
	Credits       []CreditNote     `json:"credits"`
	Events        []InvoiceEvent   `json:"events"`
	Totals        InvoiceTotals    `json:"totals"`
	Status        string           `json:"status"`
}

// Customer is a school or independent learner Maple bills.
type Customer struct {
	Name       string `json:"name"`
	Kind       string `json:"kind"`
	Place      string `json:"place"`
	Contact    string `json:"contact"`
	Email      string `json:"email"`
	LearnerAge *int16 `json:"learner_age,omitempty"`
	Guardian   string `json:"guardian"`
}

// PriceItem is something Maple bills for, at its list price in UGX.
type PriceItem struct {
	Item     string `json:"item"`
	Kind     string `json:"kind"`
	PriceUGX int64  `json:"price_ugx"`
}

// FxRate is what one shilling is worth in another currency.
type FxRate struct {
	Currency string  `json:"currency"`
	PerUGX   float64 `json:"per_ugx"`
}

type InvoicesPage struct {
	AsOf      string         `json:"as_of"`
	Invoices  []Invoice      `json:"invoices"`
	Tabs      InvoiceTabs    `json:"tabs"`
	Months    []MonthFigures `json:"months"`
	Customers []Customer     `json:"customers"`
	PriceList []PriceItem    `json:"price_list"`
	Fx        []FxRate       `json:"fx"`
}

// minorPer is how many minor units make one unit of the currency: 1 for UGX, 100 (cents) for KES and USD.
func minorPer(currency string) int64 {
	if currency == ugx {
		return 1
	}
	return centsPer
}

// unitOf is the smallest amount the page shows, in minor units: the design shows UGX and KES in whole shillings
// and USD in cents, so KES totals are rounded to the shilling.
func unitOf(currency string) int64 {
	if currency == "KES" {
		return centsPer
	}
	return 1
}

func roundTo(n, unit int64) int64 {
	if unit <= 1 {
		return n
	}
	return (n + unit/2) / unit * unit
}

// toUGX is an amount in the invoice's minor units, in shillings.
func toUGX(minor int64, currency string, rate float64) int64 {
	if currency == ugx {
		return minor
	}
	return int64(math.Round(float64(minor) / float64(minorPer(currency)) * rate))
}

// money writes an amount the way the page does: UGX 1,000,000, KES 4,350 or USD 33.75.
func money(minor int64, currency string) string {
	per := minorPer(currency)
	if currency == "USD" {
		return fmt.Sprintf("%s %s.%02d", currency, grouped(minor/per), minor%per)
	}
	return currency + " " + grouped(roundTo(minor, per)/per)
}

// grouped writes a whole number with thousands separators: 1,000,000.
func grouped(n int64) string {
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func totalsOf(i Invoice) InvoiceTotals {
	var t InvoiceTotals
	unit := unitOf(i.Currency)
	for _, l := range i.Lines {
		t.Subtotal += int64(l.Qty) * l.UnitPriceMinor
	}
	t.Subtotal = roundTo(t.Subtotal, unit)
	t.Discount = min(i.DiscountMinor, t.Subtotal)
	t.Tax = roundTo(((t.Subtotal-t.Discount)*int64(i.TaxPct)+50)/100, unit)
	t.Total = t.Subtotal - t.Discount + t.Tax
	for _, p := range i.Payments {
		t.Paid += p.AmountMinor
	}
	for _, c := range i.Credits {
		t.Credited += c.AmountMinor
	}
	t.Balance = max(0, t.Total-t.Paid-t.Credited)
	t.TotalUGX, t.BalanceUGX = toUGX(t.Total, i.Currency, i.UGXRate), toUGX(t.Balance, i.Currency, i.UGXRate)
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

func optionalAge(a pgtype.Int2) *int16 {
	if !a.Valid {
		return nil
	}
	age := a.Int16
	return &age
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
			Currency: x.Currency, UGXRate: x.UgxRate, Recurring: x.Recurring, Terms: x.Terms,
			DiscountMinor: x.DiscountMinor, TaxPct: x.TaxPct, LearnerAge: optionalAge(x.LearnerAge), Guardian: x.Guardian,
			Lines: []InvoiceLine{}, Payments: []InvoicePayment{}, Credits: []CreditNote{}, Events: []InvoiceEvent{}}
	}
	lines, err := q.MapleInvoiceLines(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, l := range lines {
		i := &out[at[l.InvoiceID]]
		i.Lines = append(i.Lines, InvoiceLine{Description: l.Description, Qty: l.Qty, UnitPriceMinor: l.UnitPriceMinor})
	}
	payments, err := q.MapleInvoicePayments(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, p := range payments {
		i := &out[at[p.InvoiceID]]
		i.Payments = append(i.Payments, InvoicePayment{Receipt: p.Receipt, AmountMinor: p.AmountMinor, Method: p.Method, PaidOn: day(p.PaidOn)})
	}
	credits, err := q.MapleInvoiceCredits(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, c := range credits {
		i := &out[at[c.InvoiceID]]
		i.Credits = append(i.Credits, CreditNote{Number: c.Number, AmountMinor: c.AmountMinor, Reason: c.Reason, IssuedOn: day(c.IssuedOn)})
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
	page := InvoicesPage{AsOf: today.Format(time.DateOnly), Invoices: list}
	if err := h.invoicePageExtras(r.Context(), q, today, &page); err != nil {
		fail(w, "invoices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// invoicePageExtras adds the tabs' and months' figures, the customers, the price list and the exchange rates.
func (h *Handler) invoicePageExtras(ctx context.Context, q *dbgen.Queries, today time.Time, page *InvoicesPage) error {
	forward, err := q.MapleBroughtForward(ctx, invoicesPage)
	if err != nil {
		return err
	}
	page.Tabs, page.Months = invoiceTabs(page.Invoices, forward), invoiceMonths(page.Invoices, forward, today)
	customers, err := q.MapleCustomers(ctx)
	if err != nil {
		return err
	}
	page.Customers = make([]Customer, 0, len(customers))
	for _, c := range customers {
		page.Customers = append(page.Customers, Customer{Name: c.Name, Kind: c.Kind, Place: c.Place, Contact: c.Contact, Email: c.Email, LearnerAge: optionalAge(c.LearnerAge), Guardian: c.Guardian})
	}
	prices, err := q.MaplePriceList(ctx)
	if err != nil {
		return err
	}
	page.PriceList = make([]PriceItem, 0, len(prices))
	for _, p := range prices {
		page.PriceList = append(page.PriceList, PriceItem{Item: p.Item, Kind: p.Kind, PriceUGX: p.PriceUgx})
	}
	rates, err := q.MapleFxRates(ctx)
	if err != nil {
		return err
	}
	page.Fx = make([]FxRate, 0, len(rates))
	for _, x := range rates {
		page.Fx = append(page.Fx, FxRate{Currency: x.Currency, PerUGX: x.PerUgx})
	}
	return nil
}

type newInvoice struct {
	Kind          string        `json:"kind"`
	Customer      string        `json:"customer"`
	Place         string        `json:"place"`
	Description   string        `json:"description"`
	Contact       string        `json:"contact"`
	Notes         string        `json:"notes"`
	Draft         bool          `json:"draft"`
	Currency      string        `json:"currency"`
	Recurring     bool          `json:"recurring"`
	Terms         string        `json:"terms"`
	DiscountMinor int64         `json:"discount_minor"`
	TaxPct        int16         `json:"tax_pct"`
	LearnerAge    *int16        `json:"learner_age"`
	Guardian      string        `json:"guardian"`
	Lines         []InvoiceLine `json:"lines"`
	// Item and Qty bill one item from the price list, priced by the API in the invoice's currency.
	Item string `json:"item"`
	Qty  int32  `json:"qty"`
}

var errUnderAge = badRequest("A learner under 18 is billed to their parent or guardian: enter their name, or save a draft until they are known.")

// check validates a new invoice in the words the page shows.
func (n *newInvoice) check() error {
	n.Customer, n.Place, n.Description = strings.TrimSpace(n.Customer), strings.TrimSpace(n.Place), strings.TrimSpace(n.Description)
	n.Contact, n.Notes, n.Guardian = strings.TrimSpace(n.Contact), strings.TrimSpace(n.Notes), strings.TrimSpace(n.Guardian)
	n.Item, n.Terms = strings.TrimSpace(n.Item), strings.TrimSpace(n.Terms)
	if n.Currency == "" {
		n.Currency = ugx
	}
	if n.Terms == "" {
		n.Terms = netTerms
	}
	switch {
	case n.Kind != institution && n.Kind != learner:
		return badRequest("Choose whether it bills an institution or an independent learner.")
	case n.Customer == "" || len(n.Customer) > 120:
		return badRequest("Enter who the invoice is for.")
	case len(n.Place) > 60 || len(n.Description) > 160 || len(n.Contact) > 160 || len(n.Notes) > 400 || len(n.Guardian) > 120 || len(n.Terms) > 40:
		return badRequest("Keep the details shorter.")
	case !slices.Contains(Currencies, n.Currency):
		return badRequest("Maple invoices in UGX, KES or USD.")
	case n.TaxPct != 0 && n.TaxPct != vatPct:
		return badRequest("Tax is VAT at 18% or none.")
	case n.DiscountMinor < 0:
		return badRequest("The discount can't be below zero.")
	case n.Item != "" && len(n.Lines) == 0 && (n.Qty < 1 || n.Qty > 100_000):
		return badRequest("Add a quantity of at least 1.")
	case n.Item == "" && len(n.Lines) == 0:
		return badRequest("Add at least one item.")
	case len(n.Lines) > maxLines:
		return badRequest("An invoice holds at most 50 items.")
	}
	for k, l := range n.Lines {
		n.Lines[k].Description = strings.TrimSpace(l.Description)
		if n.Lines[k].Description == "" || len(n.Lines[k].Description) > 160 || l.Qty < 1 || l.Qty > 100_000 || l.UnitPriceMinor < 0 || l.UnitPriceMinor > 1_000_000_000_000 {
			return badRequest("Give each item a description, a quantity and a price.")
		}
	}
	if n.Kind == institution {
		n.LearnerAge, n.Guardian = nil, ""
		return nil
	}
	if n.LearnerAge != nil && (*n.LearnerAge < 5 || *n.LearnerAge > 99) {
		return badRequest("Enter the learner's age.")
	}
	return nil
}

// underAge is a learner under 18 with no guardian to bill.
func underAge(kind string, age *int16, guardian string) bool {
	return kind == learner && age != nil && *age < adultAge && guardian == ""
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgAge(age *int16) pgtype.Int2 {
	if age == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: *age, Valid: true}
}

// completeFromCustomer fills what the request left out from the customer Maple already bills, and refuses a
// customer billed as the other kind.
func completeFromCustomer(ctx context.Context, q *dbgen.Queries, in *newInvoice) error {
	c, err := q.MapleCustomerByName(ctx, in.Customer)
	if errors.Is(err, pgx.ErrNoRows) {
		if in.Place == "" && in.Kind == learner {
			in.Place = "Individual"
		}
		return nil
	}
	if err != nil {
		return err
	}
	if c.Kind != in.Kind {
		return badRequest(in.Customer + " is billed as " + map[string]string{institution: "an institution", learner: "an independent learner"}[c.Kind] + ".")
	}
	if in.Place == "" {
		in.Place = c.Place
	}
	if in.Contact == "" {
		in.Contact = c.Contact
	}
	if in.LearnerAge == nil && in.Kind == learner {
		in.LearnerAge = optionalAge(c.LearnerAge)
	}
	if in.Guardian == "" && in.Kind == learner {
		in.Guardian = c.Guardian
	}
	return nil
}

// rateFor is how many shillings one unit of the currency is worth, from Maple's exchange rates.
func rateFor(ctx context.Context, q *dbgen.Queries, currency string) (perUGX, ugxRate float64, err error) {
	if currency == ugx {
		return 1, 1, nil
	}
	rates, err := q.MapleFxRates(ctx)
	if err != nil {
		return 0, 0, err
	}
	for _, x := range rates {
		if x.Currency == currency && x.PerUgx > 0 {
			return x.PerUgx, 1 / x.PerUgx, nil
		}
	}
	return 0, 0, badRequest("Maple has no exchange rate for " + currency + " yet.")
}

// priceItem turns an item from the price list into the invoice's one line, in its currency.
func priceItem(ctx context.Context, q *dbgen.Queries, in *newInvoice, perUGX float64) error {
	p, err := q.MaplePriceItem(ctx, in.Item)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && p.Kind != in.Kind) {
		return badRequest("Choose an item from Maple's price list.")
	}
	if err != nil {
		return err
	}
	unit := p.PriceUgx
	if in.Currency != ugx {
		unit = int64(math.Round(float64(p.PriceUgx) * perUGX * centsPer))
	}
	in.Lines = []InvoiceLine{{Description: p.Item, Qty: in.Qty, UnitPriceMinor: unit}}
	return nil
}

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
		if err := completeFromCustomer(r.Context(), q, &in); err != nil {
			return err
		}
		if !in.Draft && underAge(in.Kind, in.LearnerAge, in.Guardian) {
			return errUnderAge
		}
		perUGX, rate, err := rateFor(r.Context(), q, in.Currency)
		if err != nil {
			return err
		}
		if len(in.Lines) == 0 {
			if err := priceItem(r.Context(), q, &in, perUGX); err != nil {
				return err
			}
		}
		if in.Description == "" {
			in.Description = in.Lines[0].Description
		}
		if in.Notes == "" {
			in.Notes = in.Description
		}
		number, err := nextNumber(r.Context(), q, today)
		if err != nil {
			return err
		}
		id, err := q.AddMapleInvoice(r.Context(), dbgen.AddMapleInvoiceParams{
			Number: number, Kind: in.Kind, Customer: in.Customer, Place: in.Place, Description: in.Description,
			Contact: in.Contact, Notes: in.Notes, IssuedOn: pgDate(today), DueOn: pgDate(today.AddDate(0, 0, netDays)),
			Draft: in.Draft, DiscountMinor: in.DiscountMinor, TaxPct: in.TaxPct, LearnerAge: pgAge(in.LearnerAge), Guardian: in.Guardian,
			Currency: in.Currency, UgxRate: rate, Recurring: in.Recurring, Terms: in.Terms,
		})
		if err != nil {
			return err
		}
		for k, l := range in.Lines {
			if err := q.AddMapleInvoiceLine(r.Context(), dbgen.AddMapleInvoiceLineParams{
				InvoiceID: id, Position: int16(k + 1), Description: l.Description, Qty: l.Qty, UnitPriceMinor: l.UnitPriceMinor,
			}); err != nil {
				return err
			}
		}
		if err := q.AddMapleCustomer(r.Context(), dbgen.AddMapleCustomerParams{
			Name: in.Customer, Kind: in.Kind, Place: in.Place, Contact: in.Contact, LearnerAge: pgAge(in.LearnerAge), Guardian: in.Guardian,
		}); err != nil {
			return err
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

// nextNumber is the day's next invoice number, INV-YYYYMMDD-NNN.
func nextNumber(ctx context.Context, q *dbgen.Queries, today time.Time) (string, error) {
	if err := q.LockMapleInvoiceNumbers(ctx); err != nil {
		return "", err
	}
	prefix := "INV-" + today.Format("20060102") + "-"
	last, err := q.LastMapleInvoiceNumber(ctx, prefix)
	if err != nil {
		return "", err
	}
	if last >= perDay {
		return "", conflict("numbers_used", "Maple has raised 999 invoices today; raise this one tomorrow.")
	}
	return fmt.Sprintf("%s%03d", prefix, last+1), nil
}

// invoiceEvent adds a step to an invoice's history, by an admin.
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
		if underAge(i.Kind, i.LearnerAge, i.Guardian) {
			return conflict("no_guardian", "A learner under 18 is billed to their parent or guardian: add their guardian before issuing "+i.Number+".")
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
		return conflict("more_than_balance", "That is more than the balance of "+money(i.Totals.Balance, i.Currency)+".")
	}
	return nil
}

func suffix(number string) string { return strings.TrimPrefix(number, "INV-") }

func receiptFor(i Invoice) string {
	return fmt.Sprintf("RCT-%s-%d", suffix(i.Number), len(i.Payments)+1)
}

func (h *Handler) payInvoice(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountMinor int64  `json:"amount_minor"`
		Method      string `json:"method"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.AmountMinor <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The payment must be more than zero.")
		return
	}
	if !slices.Contains(PaymentMethods, in.Method) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose how it was paid.")
		return
	}
	h.changeInvoice(w, r, "record payment", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if err := owed(i, in.AmountMinor, "payments"); err != nil {
			return err
		}
		receipt := receiptFor(i)
		if err := q.AddMapleInvoicePayment(r.Context(), dbgen.AddMapleInvoicePaymentParams{
			InvoiceID: id, Receipt: receipt, AmountMinor: in.AmountMinor, Method: in.Method, PaidOn: pgDate(h.today()),
		}); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "payment", fmt.Sprintf("Payment of %s recorded (%s), receipt %s", money(in.AmountMinor, i.Currency), in.Method, receipt))
	})
}

func (h *Handler) creditInvoice(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountMinor int64  `json:"amount_minor"`
		Reason      string `json:"reason"`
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
	case in.AmountMinor <= 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The credit must be more than zero.")
		return
	}
	h.changeInvoice(w, r, "credit note", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if err := owed(i, in.AmountMinor, "credit notes"); err != nil {
			return err
		}
		number := fmt.Sprintf("CN-%s-%d", suffix(i.Number), len(i.Credits)+1)
		if err := q.AddMapleInvoiceCredit(r.Context(), dbgen.AddMapleInvoiceCreditParams{
			InvoiceID: id, Number: number, AmountMinor: in.AmountMinor, Reason: in.Reason, IssuedOn: pgDate(h.today()),
		}); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "credit", fmt.Sprintf("Credit note %s for %s: %s", number, money(in.AmountMinor, i.Currency), in.Reason))
	})
}
