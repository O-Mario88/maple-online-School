package main

// The Student Ledger design (school admin › Student Ledger) is Daniel Okello's term: one invoice of the fee items its
// breakdown lists, a partial scholarship waived, and four payments with their own references. They are posted
// through the API's finance code before the rest of the school is billed, so his invoice is the term's first
// (INV-000001) and the page's totals, breakdown and balances come from these records. The design's days are moved so
// its invoice falls on the term's first day and every later posting keeps its distance from it.

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

const (
	ledgerDayLayout = "Jan 2, 2006"
	ledgerSystem    = "System"
	// ledgerBursar is the accounts office registrar the books sample names most, who posts what the design says
	// the bursar did.
	ledgerBursar = "Mary N."
)

type ledgerFee struct {
	name   string
	amount int64
}

type ledgerAdjustment struct {
	reason string
	amount int64
	at     time.Time
	bursar bool
}

type ledgerPayment struct {
	ref    string
	method string
	amount int64
	at     time.Time
	bursar bool
}

type ledgerPlan struct {
	student     string
	fees        []ledgerFee
	adjustments []ledgerAdjustment
	payments    []ledgerPayment
}

type sampleLedger struct {
	Student struct {
		Name string `json:"name"`
	} `json:"student"`
	Breakdown []struct {
		Item   string `json:"item"`
		Amount int64  `json:"amount"`
		Status string `json:"status"`
	} `json:"breakdown"`
	Transactions []struct {
		Date   string `json:"date"`
		Desc   string `json:"desc"`
		Type   string `json:"type"`
		Method string `json:"method"`
		Ref    string `json:"ref"`
		Debit  int64  `json:"debit"`
		Credit int64  `json:"credit"`
		By     string `json:"by"`
	} `json:"transactions"`
}

// ledgerMethod is the API's payment method for the design's label.
func ledgerMethod(label string) string {
	switch {
	case strings.HasPrefix(label, "Bank"):
		return "bank"
	case strings.HasPrefix(label, "MTN"):
		return "mtn_momo"
	case strings.HasPrefix(label, "Airtel"):
		return "airtel_money"
	case strings.HasPrefix(label, "Card"):
		return "card"
	default:
		return "cash"
	}
}

// loadLedgerPlan reads the design's ledger, with its invoice issued at opened.
func loadLedgerPlan(pages pagesExport, opened time.Time) (ledgerPlan, error) {
	var admin struct {
		Ledger sampleLedger `json:"ledger"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return ledgerPlan{}, fmt.Errorf("the ledger sample: %w", err)
	}
	l := admin.Ledger
	plan := ledgerPlan{student: l.Student.Name}
	for _, b := range l.Breakdown {
		if b.Amount > 0 {
			plan.fees = append(plan.fees, ledgerFee{name: b.Item, amount: b.Amount})
		}
	}
	var billed time.Time
	for _, t := range l.Transactions {
		day, err := time.ParseInLocation(ledgerDayLayout, t.Date, seedZone)
		if err != nil {
			return ledgerPlan{}, fmt.Errorf("the ledger's day %q: %w", t.Date, err)
		}
		if t.Type == "Invoice" {
			billed = day
			continue
		}
		if billed.IsZero() {
			continue // the opening balance
		}
		day0 := time.Date(opened.Year(), opened.Month(), opened.Day(), paymentHour, 0, 0, 0, seedZone)
		at := day0.AddDate(0, 0, int(day.Sub(billed).Hours()/24))
		bursar := t.By != ledgerSystem
		switch t.Type {
		case "Adjustment":
			plan.adjustments = append(plan.adjustments, ledgerAdjustment{reason: t.Desc, amount: t.Credit, at: at, bursar: bursar})
		case "Payment":
			plan.payments = append(plan.payments, ledgerPayment{ref: t.Ref, method: ledgerMethod(t.Method), amount: t.Credit, at: at, bursar: bursar})
		}
	}
	if plan.student == "" || len(plan.fees) == 0 || billed.IsZero() {
		return ledgerPlan{}, errors.New("the ledger sample has no student, fees or invoice")
	}
	return plan, nil
}

// seedStudentLedger bills, adjusts and pays the design's learner as the ledger design shows.
func (s *seeder) seedStudentLedger(fin *finance.PostgresStore, school int64) error {
	opened := termStart(time.Now())
	plan, err := loadLedgerPlan(s.pages, opened)
	if err != nil {
		return err
	}
	// The ledger sample's Primary 4A learner is the school's own, not the design learner of the same name.
	student, err := s.schoolLearner(plan.student)
	if err != nil {
		return err
	}
	s.ledgerStudent = canonical(plan.student)
	class, err := s.scalar(`SELECT e.enrolled_class_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id = $2 AND c.institution_subject_id IS NULL
		ORDER BY e.enrolled_at DESC, e.id DESC LIMIT 1`, student, school)
	if err != nil {
		return fmt.Errorf("%s's class: %w", plan.student, err)
	}
	bursar, err := s.bookAuthor(ledgerBursar, school)
	if err != nil {
		return err
	}
	items, err := s.ledgerItems(fin, school, plan.fees)
	if err != nil {
		return err
	}
	term := s.terms[school]
	if _, _, err := fin.GenerateInvoices(s.ctx, finance.Generate{School: school, Class: class, Term: &term, Items: items, IssuedAt: &opened, Student: &student}); err != nil {
		return fmt.Errorf("bill %s: %w", plan.student, err)
	}
	invoiceID, err := s.scalar(`SELECT id FROM fin_invoices WHERE student_id = $1 AND voided_at IS NULL ORDER BY id LIMIT 1`, student)
	if err != nil {
		return fmt.Errorf("%s's invoice: %w", plan.student, err)
	}
	by := func(isBursar bool) int64 {
		if isBursar {
			return bursar
		}
		return 0
	}
	for _, a := range plan.adjustments {
		inv, err := fin.Invoice(s.ctx, invoiceID)
		if err != nil {
			return err
		}
		if _, err := fin.Adjust(s.ctx, inv, a.amount, a.reason, by(a.bursar), &a.at); err != nil {
			return fmt.Errorf("adjust %s: %w", plan.student, err)
		}
	}
	for _, p := range plan.payments {
		inv, err := fin.Invoice(s.ctx, invoiceID)
		if err != nil {
			return err
		}
		at := p.at
		// The fees design lists the same mobile money payment, so its seed finds this one by the same key.
		if _, _, err := fin.RecordPayment(s.ctx, finance.NewPayment{
			Invoice: inv, AmountMinor: min(p.amount, inv.BalanceMinor), Method: p.method, Status: paidStatus,
			IdempotencyKey: "design-" + p.ref, Reference: p.ref, By: by(p.bursar), ReceivedAt: &at, ConfirmDuplicate: true,
		}); err != nil {
			return fmt.Errorf("%s's payment %s: %w", plan.student, p.ref, err)
		}
	}
	return nil
}

// ledgerItems are the school's fee items the ledger bills, by name. One the fee structures don't list (the
// design's Activity Fee) is set up for the term and retired once billed, so it stays off the fee structures page.
func (s *seeder) ledgerItems(fin *finance.PostgresStore, school int64, fees []ledgerFee) ([]finance.FeeItem, error) {
	var items []finance.FeeItem
	var retire []int64
	for _, f := range fees {
		id, err := s.scalar(`SELECT id FROM fin_fee_items WHERE school_id = $1 AND name = $2 AND active ORDER BY id LIMIT 1`, school, f.name)
		if err != nil {
			item, err := s.feeItem(fin, school, f.name, f.amount, nil)
			if err != nil {
				return nil, err
			}
			retire = append(retire, item.ID)
			items = append(items, item)
			continue
		}
		found, err := fin.FeeItemsByID(s.ctx, []int64{id})
		if err != nil || len(found) != 1 {
			return nil, fmt.Errorf("fee item %s: %w", f.name, err)
		}
		items = append(items, found[0])
	}
	for _, id := range retire {
		if err := s.exec(`UPDATE fin_fee_items SET active = false WHERE id = $1`, id); err != nil {
			return nil, fmt.Errorf("retire fee item: %w", err)
		}
	}
	return items, nil
}
