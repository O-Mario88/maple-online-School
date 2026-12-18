package main

import (
	"fmt"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

// seedFamilyFees bills the family the sample's fee invoices (billFamily).
func (s *seeder) seedFamilyFees() error {
	head, err := s.user(s.data.Accounts["institution"].FullName)
	if err != nil {
		return err
	}
	invoices, err := apiList[apiInvoice](s.data, "/api/v1/finance/invoices/")
	if err != nil {
		return err
	}
	return s.billFamily(finance.NewPostgresStore(s.pool), head, invoices, s.fakeFeeItems)
}

// billFamily stores the sample's fee invoices as the family's own: each learner is billed on their own, with the
// sample's lines, amounts, due date and number, and pays what the sample says, so the parent's Fees page lists what
// its design shows. The last is billed first, so the newest-first list keeps the sample's order.
func (s *seeder) billFamily(fin *finance.PostgresStore, head int64, invoices []apiInvoice, items map[int64]finance.FeeItem) error {
	school := s.schools[1]
	term := s.terms[school]
	now := time.Now()
	opens := termStart(now)
	early := opens.AddDate(0, 0, earlyPaymentDays).Add(2 * time.Hour)
	for i := len(invoices) - 1; i >= 0; i-- {
		inv := invoices[i]
		// The sample lists some invoices' payments: they keep their methods and days, and the invoice goes out first.
		sampled, _ := apiList[apiPayment](s.data, fmt.Sprintf("/api/v1/finance/invoices/%d/payments/", inv.ID))
		issued, plan := familyPayments(sampled, opens, now)
		name := s.fakeStudents[inv.Student]
		// "Daniel O." is the parent's Daniel, the design learner, not the ledger's Primary 4A namesake.
		student, err := s.user(name)
		if err != nil {
			return err
		}
		lines, due, err := familyBill(inv, items)
		if err != nil {
			return fmt.Errorf("invoice %s: %w", inv.Number, err)
		}
		class, err := s.scalar(`SELECT e.enrolled_class_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id = $2
			ORDER BY (c.institution_subject_id IS NULL) DESC, e.enrolled_at DESC, e.id DESC LIMIT 1`, student, school)
		if err != nil {
			return fmt.Errorf("%s's class: %w", name, err)
		}
		if _, _, err := fin.GenerateInvoices(s.ctx, finance.Generate{
			School: school, Class: class, Term: &term, Items: lines, By: head, Due: due, IssuedAt: &issued, Student: &student,
			Number: inv.Number,
		}); err != nil {
			return fmt.Errorf("bill %s: %w", name, err)
		}
		invoice, err := s.scalar(`SELECT id FROM fin_invoices WHERE student_id = $1 AND school_id = $2 AND term_id = $3 AND voided_at IS NULL`,
			student, school, term)
		if err != nil {
			return fmt.Errorf("%s's invoice: %w", name, err)
		}
		for _, p := range plan {
			if err := s.payInvoice(fin, invoice, p.amount, p.method, p.ref, head, &p.at); err != nil {
				return fmt.Errorf("payment on %s: %w", inv.Number, err)
			}
		}
		if len(sampled) == 0 && inv.PaidMinor > 0 {
			if err := s.payInvoice(fin, invoice, inv.PaidMinor, "bank", fmt.Sprintf("FAKE-%d", i+1), head, &early); err != nil {
				return fmt.Errorf("payment on %s: %w", inv.Number, err)
			}
		}
	}
	return nil
}

// familyBill is what a sample invoice bills: its fee items at the amounts its lines give, and its due date.
func familyBill(inv apiInvoice, items map[int64]finance.FeeItem) ([]finance.FeeItem, *time.Time, error) {
	lines := make([]finance.FeeItem, 0, len(inv.Lines))
	for _, l := range inv.Lines {
		item, ok := items[l.FeeItem]
		if !ok {
			return nil, nil, fmt.Errorf("line %q names fee item %d, which the sample doesn't have", l.Description, l.FeeItem)
		}
		item.AmountMinor = l.AmountMinor
		if l.Description != "" {
			item.Name = l.Description
		}
		lines = append(lines, item)
	}
	if inv.DueDate == "" {
		return lines, nil, nil
	}
	due, err := time.Parse(time.DateOnly, inv.DueDate)
	if err != nil {
		return nil, nil, fmt.Errorf("due date %q: %w", inv.DueDate, err)
	}
	return lines, &due, nil
}

// familyPayment is one payment billFamily records on a sample invoice.
type familyPayment struct {
	amount int64
	method string
	ref    string
	at     time.Time
}

// familyPayments is when a sample invoice goes out (when term opens, or the morning of its first payment if that
// came sooner) and its payments that have happened, oldest first, each at paymentHour on its own day.
func familyPayments(sampled []apiPayment, opens, now time.Time) (time.Time, []familyPayment) {
	issued := opens
	var plan []familyPayment
	for _, p := range sampled {
		done, err := time.Parse(time.RFC3339, p.CompletedAt)
		if err != nil {
			continue
		}
		d := done.In(seedZone)
		at := time.Date(d.Year(), d.Month(), d.Day(), paymentHour, 0, 0, 0, seedZone)
		if at.After(now) {
			continue
		}
		if morning := at.Add((8 - paymentHour) * time.Hour); morning.Before(issued) {
			issued = morning
		}
		plan = append(plan, familyPayment{amount: p.AmountMinor, method: p.Method, ref: "family-" + p.ReceiptNumber, at: at})
	}
	slices.SortFunc(plan, func(a, b familyPayment) int { return a.at.Compare(b.at) })
	return issued, plan
}
