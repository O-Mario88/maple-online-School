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
)

// The design's Invoices (commandCenter.billing.invoices) become the invoices Maple itself raises (maple_invoices), with
// their lines, payments and history, their dates moved by the days between the sample's today and the seed's. Each
// number, receipt and credit note follows its invoice's new issue date, and no payment is dated after today. The
// sample's figures, tab totals, catalogue and recurring flags aren't stored: the page counts from the invoices, and
// Maple bills nothing on a schedule. Nor is the "sent with payment link and QR code" step: nothing sends invoices yet.

type sampleInvoiceLine struct {
	Description  string
	Qty          int32
	UnitPriceUGX int64
}

type sampleInvoicePayment struct {
	Receipt   string
	AmountUGX int64
	Method    string
	PaidOn    string
}

type sampleCredit struct {
	Number    string
	AmountUGX int64
	Reason    string
	IssuedOn  string
}

type sampleInvoiceEvent struct {
	By     string
	Kind   string
	Action string
	On     string
}

type sampleInvoice struct {
	Number, Kind, Customer, Place, Description, Contact, Notes string
	IssuedOn, DueOn                                            string
	DiscountUGX                                                int64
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
		By     string `json:"by"`
		Action string `json:"action"`
	} `json:"audit"`
}

// ugxText writes an amount the way the API's history does: UGX 1,000,000.
func ugxText(n int64) string {
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return "UGX " + s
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
		DiscountUGX: e.Discount, TaxPct: int16(math.Round(e.TaxRate * 100)), LearnerAge: e.LearnerAge}
	if e.Guardian != nil {
		x.Guardian = e.Guardian.Name
	}
	for _, l := range e.Lines {
		x.Lines = append(x.Lines, sampleInvoiceLine{Description: l.Description, Qty: l.Qty, UnitPriceUGX: l.UnitPrice})
	}
	creator, payer := "", ""
	for _, a := range e.Audit {
		switch {
		case a.Action == "Invoice created":
			creator = a.By
		case strings.HasPrefix(a.Action, "Paid"):
			payer = a.By
		}
	}
	if creator == "" {
		return sampleInvoice{}, errors.New("no one created it")
	}
	x.Events = append(x.Events, sampleInvoiceEvent{By: creator, Kind: "created", Action: "Invoice created", On: x.IssuedOn})
	if payer == "" {
		payer = creator
	}
	for n, p := range e.Payments {
		paid, err := move(p.Date)
		if err != nil {
			return sampleInvoice{}, err
		}
		on := notAfter(paid, today).Format(time.DateOnly)
		receipt := fmt.Sprintf("RCT-%s-%d", suffix, n+1)
		x.Payments = append(x.Payments, sampleInvoicePayment{Receipt: receipt, AmountUGX: p.Amount, Method: p.Method, PaidOn: on})
		x.Events = append(x.Events, sampleInvoiceEvent{By: payer, Kind: "payment", On: on,
			Action: fmt.Sprintf("Payment of %s recorded (%s), receipt %s", ugxText(p.Amount), p.Method, receipt)})
	}
	for n, c := range e.Credits {
		when, err := move(c.Date)
		if err != nil {
			when = today
		}
		on := notAfter(when, today).Format(time.DateOnly)
		number := fmt.Sprintf("CN-%s-%d", suffix, n+1)
		x.Credits = append(x.Credits, sampleCredit{Number: number, AmountUGX: c.Amount, Reason: c.Reason, IssuedOn: on})
		x.Events = append(x.Events, sampleInvoiceEvent{By: creator, Kind: "credit", On: on,
			Action: fmt.Sprintf("Credit note %s for %s: %s", number, ugxText(c.Amount), c.Reason)})
	}
	return x, nil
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
		(number, kind, customer, place, description, contact, notes, issued_on, due_on, discount_ugx, tax_pct, learner_age, guardian)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		ON CONFLICT (number) DO NOTHING RETURNING id`,
		x.Number, x.Kind, x.Customer, x.Place, x.Description, x.Contact, x.Notes, x.IssuedOn, x.DueOn, x.DiscountUGX, x.TaxPct,
		x.LearnerAge, x.Guardian).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	for n, l := range x.Lines {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_ugx)
			VALUES ($1, $2, $3, $4, $5)`, id, n+1, l.Description, l.Qty, l.UnitPriceUGX); err != nil {
			return false, fmt.Errorf("line %d: %w", n+1, err)
		}
	}
	for _, p := range x.Payments {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_ugx, method, paid_on)
			VALUES ($1, $2, $3, $4, $5)`, id, p.Receipt, p.AmountUGX, p.Method, p.PaidOn); err != nil {
			return false, fmt.Errorf("payment %s: %w", p.Receipt, err)
		}
	}
	for _, c := range x.Credits {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_credits (invoice_id, number, amount_ugx, reason, issued_on)
			VALUES ($1, $2, $3, $4, $5)`, id, c.Number, c.AmountUGX, c.Reason, c.IssuedOn); err != nil {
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
