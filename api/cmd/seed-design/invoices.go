package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The design's Invoices (commandCenter.billing.invoices) become the invoices Maple itself raises (maple_invoices), with
// their lines, payments, recurring flags, terms and the sample's own history, their dates moved by the days between
// the sample's today and the seed's. Each number, receipt and credit note follows its invoice's new issue date, and
// nothing is dated after today. The rest of the page's sample is stored too (seedInvoiceExtras): the Create Invoice
// dialog's customers, price list and exchange rates, and the KPI and tab figures, brought forward so that with the
// invoices' own they come to the sample's.

type sampleInvoiceLine struct {
	Description    string
	Qty            int32
	UnitPriceMinor int64
}

type sampleInvoicePayment struct {
	Receipt     string
	AmountMinor int64
	Method      string
	PaidOn      string
}

type sampleCredit struct {
	Number      string
	AmountMinor int64
	Reason      string
	IssuedOn    string
}

type sampleInvoiceEvent struct {
	By     string
	Kind   string
	Action string
	On     string
}

type sampleInvoice struct {
	Number, Kind, Customer, Place, Description, Contact, Notes string
	IssuedOn, DueOn, Currency, Terms                           string
	Recurring                                                  bool
	DiscountMinor                                              int64
	TaxPct                                                     int16
	LearnerAge                                                 *int16
	Guardian                                                   string
	Lines                                                      []sampleInvoiceLine
	Payments                                                   []sampleInvoicePayment
	Credits                                                    []sampleCredit
	Events                                                     []sampleInvoiceEvent
}

type exportedInvoice struct {
	Number      string  `json:"number"`
	Type        string  `json:"type"`
	Customer    string  `json:"customer"`
	Place       string  `json:"place"`
	Description string  `json:"description"`
	IssueDate   string  `json:"issueDate"`
	DueDate     string  `json:"dueDate"`
	Discount    int64   `json:"discount"`
	TaxRate     float64 `json:"taxRate"`
	Contact     string  `json:"contact"`
	Notes       string  `json:"notes"`
	Currency    string  `json:"currency"`
	Terms       string  `json:"terms"`
	Recurring   bool    `json:"recurring"`
	LearnerAge  *int16  `json:"learnerAge"`
	Guardian    *struct {
		Name string `json:"name"`
	} `json:"guardian"`
	Lines []struct {
		Description string `json:"description"`
		Qty         int32  `json:"qty"`
		UnitPrice   int64  `json:"unitPrice"`
	} `json:"lines"`
	Payments []struct {
		Amount int64  `json:"amount"`
		Date   string `json:"date"`
		Method string `json:"method"`
	} `json:"payments"`
	Credits []struct {
		Amount int64  `json:"amount"`
		Reason string `json:"reason"`
		Date   string `json:"date"`
	} `json:"credits"`
	Audit []struct {
		At     string `json:"at"`
		By     string `json:"by"`
		Action string `json:"action"`
	} `json:"audit"`
}

// invoicesFromExport reads the sample's invoices, in the API's words, with their dates moved to now.
func invoicesFromExport(pages pagesExport, now time.Time) ([]sampleInvoice, error) {
	var center struct {
		Billing struct {
			Today    string            `json:"TODAY"`
			Invoices []exportedInvoice `json:"invoices"`
		} `json:"billing"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return nil, fmt.Errorf("read the sample command centre: %w", err)
	}
	b := center.Billing
	if len(b.Invoices) == 0 {
		return nil, errors.New("the sample has no invoices")
	}
	sampleToday, err := time.Parse(time.DateOnly, b.Today)
	if err != nil {
		return nil, fmt.Errorf("the sample's today %q: %w", b.Today, err)
	}
	today := now.In(eat)
	today = time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	shift := daysBetween(sampleToday, today)
	out := make([]sampleInvoice, 0, len(b.Invoices))
	for _, e := range b.Invoices {
		x, err := sampleInvoiceOf(e, shift, today)
		if err != nil {
			return nil, fmt.Errorf("invoice %s: %w", e.Number, err)
		}
		out = append(out, x)
	}
	return out, nil
}

func sampleInvoiceOf(e exportedInvoice, shift int, today time.Time) (sampleInvoice, error) {
	move := func(day string) (time.Time, error) {
		t, err := time.Parse(time.DateOnly, day)
		if err != nil {
			return time.Time{}, fmt.Errorf("date %q: %w", day, err)
		}
		return t.AddDate(0, 0, shift), nil
	}
	issued, err := move(e.IssueDate)
	if err != nil {
		return sampleInvoice{}, err
	}
	due, err := move(e.DueDate)
	if err != nil {
		return sampleInvoice{}, err
	}
	_, seq, ok := strings.Cut(strings.TrimPrefix(e.Number, "INV-"), "-")
	if !ok || e.Type != "Institution" && e.Type != "Student" {
		return sampleInvoice{}, fmt.Errorf("unexpected number or type %q %q", e.Number, e.Type)
	}
	suffix := issued.Format("20060102") + "-" + seq
	x := sampleInvoice{Number: "INV-" + suffix, Kind: e.Type, Customer: e.Customer, Place: e.Place, Description: e.Description,
		Contact: e.Contact, Notes: e.Notes, IssuedOn: issued.Format(time.DateOnly), DueOn: due.Format(time.DateOnly),
		Currency: nonBlank(e.Currency, "UGX"), Terms: nonBlank(e.Terms, "Net 14"), Recurring: e.Recurring,
		DiscountMinor: e.Discount, TaxPct: int16(math.Round(e.TaxRate * 100)), LearnerAge: e.LearnerAge}
	if e.Guardian != nil {
		x.Guardian = e.Guardian.Name
	}
	for _, l := range e.Lines {
		x.Lines = append(x.Lines, sampleInvoiceLine{Description: l.Description, Qty: l.Qty, UnitPriceMinor: l.UnitPrice})
	}
	for n, p := range e.Payments {
		paid, err := move(p.Date)
		if err != nil {
			return sampleInvoice{}, err
		}
		x.Payments = append(x.Payments, sampleInvoicePayment{Receipt: fmt.Sprintf("RCT-%s-%d", suffix, n+1), AmountMinor: p.Amount, Method: p.Method,
			PaidOn: notAfter(paid, today).Format(time.DateOnly)})
	}
	for n, c := range e.Credits {
		when, err := move(c.Date)
		if err != nil {
			when = today
		}
		x.Credits = append(x.Credits, sampleCredit{Number: fmt.Sprintf("CN-%s-%d", suffix, n+1), AmountMinor: c.Amount, Reason: c.Reason,
			IssuedOn: notAfter(when, today).Format(time.DateOnly)})
	}
	// The sample lists its history newest first; it is stored oldest first, each step on its own moved day.
	for n := len(e.Audit) - 1; n >= 0; n-- {
		a := e.Audit[n]
		on := x.IssuedOn
		if at, err := time.Parse("Jan 2, 2006", a.At); err == nil {
			on = notAfter(at.AddDate(0, 0, shift), today).Format(time.DateOnly)
		}
		x.Events = append(x.Events, sampleInvoiceEvent{By: a.By, Kind: eventKind(a.Action), Action: a.Action, On: on})
	}
	if len(x.Events) == 0 || x.Events[0].Kind != "created" {
		return sampleInvoice{}, errors.New("its history doesn't start with its creation")
	}
	return x, nil
}

// eventKind is the kind of step a line of the sample's history records.
func eventKind(action string) string {
	a := strings.ToLower(action)
	switch {
	case strings.HasPrefix(a, "paid") || strings.HasPrefix(a, "payment"):
		return "payment"
	case strings.Contains(a, "credit note"):
		return "credit"
	case strings.Contains(a, "reminder"):
		return "reminder"
	case strings.Contains(a, "payment link"):
		return "link"
	case strings.Contains(a, "issued"):
		return "issued"
	}
	return "created"
}

func nonBlank(s, otherwise string) string {
	if strings.TrimSpace(s) == "" {
		return otherwise
	}
	return s
}

// notAfter is t, or today when t is later.
func notAfter(t, today time.Time) time.Time {
	if t.After(today) {
		return today
	}
	return t
}

// seedInvoices replaces the sample invoices no admin has touched, and stores the sample's again.
func seedInvoices(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	list, err := invoicesFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	customers := make([]string, len(list))
	for i, x := range list {
		customers[i] = x.Customer
	}
	stored := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_invoices i WHERE i.customer = ANY($1) AND NOT EXISTS (
			SELECT 1 FROM maple_invoice_events e WHERE e.invoice_id = i.id AND e.by_user_id IS NOT NULL)`, customers); err != nil {
			return fmt.Errorf("clear the sample invoices: %w", err)
		}
		for _, x := range list {
			ok, err := insertSampleInvoice(ctx, tx, x)
			if err != nil {
				return fmt.Errorf("invoice %s: %w", x.Number, err)
			}
			if ok {
				stored++
			}
		}
		return nil
	})
	return stored, err
}

// insertSampleInvoice stores one invoice; it leaves one an admin has worked on under the same number alone.
func insertSampleInvoice(ctx context.Context, tx pgx.Tx, x sampleInvoice) (bool, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO maple_invoices
		(number, kind, customer, place, description, contact, notes, issued_on, due_on, discount_minor, tax_pct, learner_age, guardian,
		 currency, recurring, terms)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
		ON CONFLICT (number) DO NOTHING RETURNING id`,
		x.Number, x.Kind, x.Customer, x.Place, x.Description, x.Contact, x.Notes, x.IssuedOn, x.DueOn, x.DiscountMinor, x.TaxPct,
		x.LearnerAge, x.Guardian, x.Currency, x.Recurring, x.Terms).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	for n, l := range x.Lines {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_minor)
			VALUES ($1, $2, $3, $4, $5)`, id, n+1, l.Description, l.Qty, l.UnitPriceMinor); err != nil {
			return false, fmt.Errorf("line %d: %w", n+1, err)
		}
	}
	for _, p := range x.Payments {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_minor, method, paid_on)
			VALUES ($1, $2, $3, $4, $5)`, id, p.Receipt, p.AmountMinor, p.Method, p.PaidOn); err != nil {
			return false, fmt.Errorf("payment %s: %w", p.Receipt, err)
		}
	}
	for _, c := range x.Credits {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_credits (invoice_id, number, amount_minor, reason, issued_on)
			VALUES ($1, $2, $3, $4, $5)`, id, c.Number, c.AmountMinor, c.Reason, c.IssuedOn); err != nil {
			return false, fmt.Errorf("credit note %s: %w", c.Number, err)
		}
	}
	for _, e := range x.Events {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_events (invoice_id, by_name, kind, action, at)
			VALUES ($1, $2, $3, $4, $5::date + time '09:00' AT TIME ZONE 'Africa/Kampala')`, id, e.By, e.Kind, e.Action, e.On); err != nil {
			return false, fmt.Errorf("history %s: %w", e.Kind, err)
		}
	}
	return true, nil
}

type samplePrice struct {
	Item     string
	Kind     string
	PriceUGX int64
}

type sampleCustomer struct {
	Name, Kind, Place, Contact, Guardian string
	Age                                  *int16
}

// invoiceExtras is the rest of the Invoices sample: the Create Invoice dialog's lists, and the figures the page
// shows (Months[0] this month, Months[1] last month, each by measure; Tabs by "tab:<key>").
type invoiceExtras struct {
	Prices    []samplePrice
	Fx        map[string]float64
	Customers []sampleCustomer
	Months    []map[string]int64
	Tabs      map[string]int64
}

// kpiMeasures are the measures the sample's KPI tiles show, by label.
var kpiMeasures = map[string]string{
	"Total Invoiced": "invoiced_ugx", "Paid": "paid_ugx", "Pending": "pending_ugx", "Overdue": "overdue_ugx",
	"Institutions": "institutions", "Independent Students": "learners",
}

// compactAmount reads a tile's value: "UGX 2.48B", "UGX 412.6M" or "158".
func compactAmount(v string) (int64, error) {
	s := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(v), "UGX"))
	scale := 1.0
	switch {
	case strings.HasSuffix(s, "B"):
		scale, s = 1e9, strings.TrimSuffix(s, "B")
	case strings.HasSuffix(s, "M"):
		scale, s = 1e6, strings.TrimSuffix(s, "M")
	case strings.HasSuffix(s, "K"):
		scale, s = 1e3, strings.TrimSuffix(s, "K")
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(s, ",", ""), 64)
	if err != nil {
		return 0, fmt.Errorf("the figure %q: %w", v, err)
	}
	return int64(math.Round(f * scale)), nil
}

// lastMonth is the figure a tile's change ("28%", or 41% down) was measured against.
func lastMonth(now int64, delta string, down bool) (int64, error) {
	pct, err := strconv.ParseFloat(strings.TrimSuffix(strings.TrimSpace(delta), "%"), 64)
	if err != nil {
		return 0, fmt.Errorf("the change %q: %w", delta, err)
	}
	f := 1 + pct/100
	if down {
		f = 1 - pct/100
	}
	if f <= 0 {
		return 0, fmt.Errorf("the change %q can't be measured", delta)
	}
	return int64(math.Round(float64(now) / f)), nil
}

func invoiceExtrasFromExport(pages pagesExport) (invoiceExtras, error) {
	var center struct {
		Billing struct {
			Invoices []exportedInvoice `json:"invoices"`
			Stats    []struct {
				Label string `json:"label"`
				Value string `json:"value"`
				Delta string `json:"delta"`
				Down  bool   `json:"down"`
			} `json:"invoiceStats"`
			Totals    map[string]int64 `json:"invoiceTotals"`
			Catalogue []struct {
				Item  string `json:"item"`
				Price int64  `json:"price"`
				For   string `json:"for"`
			} `json:"catalogue"`
			Institutions []string `json:"institutionCustomers"`
			Learners     []struct {
				Name     string `json:"name"`
				Age      int16  `json:"age"`
				Guardian string `json:"guardian"`
			} `json:"learnerCustomers"`
			Fx map[string]float64 `json:"fxRates"`
		} `json:"billing"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return invoiceExtras{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	b := center.Billing
	x := invoiceExtras{Fx: map[string]float64{}, Months: []map[string]int64{{}, {}}, Tabs: map[string]int64{}}
	for _, c := range b.Catalogue {
		x.Prices = append(x.Prices, samplePrice{Item: c.Item, Kind: c.For, PriceUGX: c.Price})
	}
	for cur, rate := range b.Fx {
		if cur != "UGX" {
			x.Fx[cur] = rate
		}
	}
	x.Customers = sampleCustomers(b.Invoices, b.Institutions)
	for _, l := range b.Learners {
		age := l.Age
		x.Customers = appendCustomer(x.Customers, sampleCustomer{Name: l.Name, Kind: "Student", Place: "Individual", Guardian: l.Guardian, Age: &age})
	}
	for _, k := range b.Stats {
		measure, ok := kpiMeasures[k.Label]
		if !ok {
			return invoiceExtras{}, fmt.Errorf("the tile %q isn't one the page counts", k.Label)
		}
		now, err := compactAmount(k.Value)
		if err != nil {
			return invoiceExtras{}, err
		}
		before, err := lastMonth(now, k.Delta, k.Down)
		if err != nil {
			return invoiceExtras{}, err
		}
		x.Months[0][measure], x.Months[1][measure] = now, before
	}
	for key, n := range b.Totals {
		x.Tabs["tab:"+strings.ToLower(key)] = n
	}
	return x, nil
}

// sampleCustomers are the schools and learners the sample's invoices bill, and the schools its dialog offers.
func sampleCustomers(invoices []exportedInvoice, schools []string) []sampleCustomer {
	var out []sampleCustomer
	for _, e := range invoices {
		c := sampleCustomer{Name: e.Customer, Kind: e.Type, Place: e.Place, Contact: e.Contact, Age: e.LearnerAge}
		if e.Guardian != nil {
			c.Guardian = e.Guardian.Name
		}
		out = appendCustomer(out, c)
	}
	for _, s := range schools {
		out = appendCustomer(out, sampleCustomer{Name: s, Kind: "Institution"})
	}
	return out
}

// appendCustomer adds a customer once, by name; the first time it appears gives its details.
func appendCustomer(list []sampleCustomer, c sampleCustomer) []sampleCustomer {
	for _, x := range list {
		if x.Name == c.Name {
			return list
		}
	}
	return append(list, c)
}

// broughtForward is what the page carries from before its records: the sample's figure less what the records add,
// never below zero.
func broughtForward(sample, records map[string]int64) map[string]int64 {
	out := make(map[string]int64, len(sample))
	for k, v := range sample {
		out[k] = max(0, v-records[k])
	}
	return out
}

func tabsOf(t books.InvoiceTabs) map[string]int64 {
	return map[string]int64{"tab:all": t.All, "tab:institution": t.Institution, "tab:student": t.Student, "tab:draft": t.Draft,
		"tab:overdue": t.Overdue, "tab:recurring": t.Recurring}
}

func monthOf(m books.MonthFigures) map[string]int64 {
	return map[string]int64{"invoiced_ugx": m.InvoicedUGX, "paid_ugx": m.PaidUGX, "pending_ugx": m.PendingUGX, "overdue_ugx": m.OverdueUGX,
		"institutions": m.Institutions, "learners": m.Learners}
}

// seedInvoiceExtras stores the dialog's lists and the figures the page brings forward, after the invoices.
func seedInvoiceExtras(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) error {
	x, err := invoiceExtrasFromExport(pages)
	if err != nil {
		return err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	tabs, months, err := books.RecordFigures(ctx, pool, today)
	if err != nil {
		return fmt.Errorf("count the invoices: %w", err)
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for n, p := range x.Prices {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_price_list (item, kind, price_ugx, position) VALUES ($1, $2, $3, $4)
				ON CONFLICT (item) DO UPDATE SET kind = EXCLUDED.kind, price_ugx = EXCLUDED.price_ugx`, p.Item, p.Kind, p.PriceUGX, n+1); err != nil {
				return fmt.Errorf("price %s: %w", p.Item, err)
			}
		}
		for cur, rate := range x.Fx {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_fx_rates (currency, per_ugx, updated_on) VALUES ($1, $2, $3)
				ON CONFLICT (currency) DO UPDATE SET per_ugx = EXCLUDED.per_ugx, updated_on = EXCLUDED.updated_on`, cur, rate, today); err != nil {
				return fmt.Errorf("rate %s: %w", cur, err)
			}
		}
		for _, c := range x.Customers {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_customers (name, kind, place, contact, learner_age, guardian) VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind, place = EXCLUDED.place, contact = EXCLUDED.contact,
					learner_age = EXCLUDED.learner_age, guardian = EXCLUDED.guardian`,
				c.Name, c.Kind, c.Place, c.Contact, c.Age, c.Guardian); err != nil {
				return fmt.Errorf("customer %s: %w", c.Name, err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'invoices'`); err != nil {
			return fmt.Errorf("clear what invoices brought forward: %w", err)
		}
		rows := map[string]map[string]int64{"all": broughtForward(x.Tabs, tabsOf(tabs))}
		for n := 0; n < len(x.Months) && n < len(months); n++ {
			rows[months[n].Month] = broughtForward(x.Months[n], monthOf(months[n]))
		}
		for period, figures := range rows {
			for measure, amount := range figures {
				if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('invoices', $1, $2, $3)`,
					measure, period, amount); err != nil {
					return fmt.Errorf("bring forward %s %s: %w", measure, period, err)
				}
			}
		}
		return nil
	})
}
