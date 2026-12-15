package main

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

// awardsPerBursary: how many of the design's learners in arrears each sample bursary goes to, in
// order, so every bursary has learners and the counts on the page are the records'.
var awardsPerBursary = []int{2, 1, 2}

// percentOf reads the design's "40%" as 40.
func percentOf(text string) int {
	n, _ := strconv.Atoi(strings.TrimSuffix(strings.TrimSpace(text), "%"))
	return n
}

// coversOf reads the design's "50% tuition" or "10% all fees" as a percent and what it covers.
func coversOf(text string) (int, string) {
	share, rest, _ := strings.Cut(strings.TrimSpace(text), " ")
	if strings.Contains(rest, "tuition") {
		return percentOf(share), "tuition"
	}
	return percentOf(share), "all"
}

// shillingsOf reads the design's "UGX 5,400,000" as 5400000.
func shillingsOf(text string) int64 {
	digits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, text)
	n, _ := strconv.ParseInt(digits, 10, 64)
	return n
}

// seedPlan sets the design's installment plan on the term, each share due on its day.
func (s *seeder) seedPlan(fin *finance.PostgresStore, school int64, start time.Time) error {
	var steps []finance.NewInstallment
	for i, in := range s.data.School.Fees.Installments {
		steps = append(steps, finance.NewInstallment{Title: in.Title, Due: installmentDue(start, i), Percent: percentOf(in.Pct)})
	}
	if _, err := fin.SetInstallments(s.ctx, school, s.terms[school], steps); err != nil {
		return fmt.Errorf("installment plan: %w", err)
	}
	return nil
}

// seedBursaries creates the design's bursaries and awards each to some of the learners in arrears.
func (s *seeder) seedBursaries(fin *finance.PostgresStore, school, head int64) error {
	learners := s.data.School.Fees.Arrears
	next := 0
	for i, sc := range s.data.School.Fees.Scholarships {
		percent, applies := coversOf(sc.Covers)
		id, err := fin.CreateBursary(s.ctx, finance.NewBursary{School: school, Name: sc.Name, Percent: percent, AppliesTo: applies, BudgetMinor: minor(shillingsOf(sc.Budget)), Currency: currency, By: head})
		if err != nil {
			return fmt.Errorf("bursary %s: %w", sc.Name, err)
		}
		for want := awardsPerBursary[i%len(awardsPerBursary)]; want > 0 && next < len(learners); next++ {
			done, err := s.award(fin, id, learners[next].Name, head)
			if err != nil {
				return err
			}
			if done {
				want--
			}
		}
	}
	return nil
}

// award applies the bursary to the learner's invoice; a learner who has already paid in full is
// skipped (false), so the bursary goes to the next learner who still owes.
func (s *seeder) award(fin *finance.PostgresStore, bursary int64, learner string, by int64) (bool, error) {
	student, err := s.user(learner)
	if err != nil {
		return false, err
	}
	invoiceID, err := s.scalar(`SELECT id FROM fin_invoices WHERE student_id = $1 AND voided_at IS NULL ORDER BY id LIMIT 1`, student)
	if err != nil {
		return false, fmt.Errorf("no invoice for %s's bursary: %w", learner, err)
	}
	inv, err := fin.Invoice(s.ctx, invoiceID)
	if err != nil {
		return false, err
	}
	if inv.BalanceMinor == 0 {
		return false, nil
	}
	if _, err := fin.AwardBursary(s.ctx, bursary, inv, by); err != nil {
		return false, fmt.Errorf("award %s: %w", learner, err)
	}
	return true, nil
}
