package main

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

const (
	currency   = "UGX"
	paidStatus = "successful"
)

// minor is a design amount (whole shillings) in the API's minor units. UGX has no smaller unit, so
// the API's minor unit is the shilling itself (openapi: "Whole minor units (for UGX, shillings)").
func minor(shillings int64) int64 { return shillings }

// seedZone is Kampala's clock (UTC+3 all year), the day the school keeps its books in.
var seedZone = time.FixedZone("EAT", 3*60*60)

// planDays: the design's installments fall due this many days into term, so on the seeding day
// the first three are 45, 28 and 15 days past (the ages of the debts the fees design lists) and
// the last is still to come.
var planDays = []int{15, 32, 45, 75}

// paymentHour is when the designs' payments reach the bursar on their day.
const paymentHour = 10

// earlyPaymentDays: the sample API's payments came in this many days into term, before the
// designed ones, so receipt numbers follow the dates.
const earlyPaymentDays = 3

// termStart is 08:00 on the term's first day, when the term's invoices go out.
func termStart(now time.Time) time.Time {
	d := now.In(seedZone).AddDate(0, 0, -termDaysBefore)
	return time.Date(d.Year(), d.Month(), d.Day(), 8, 0, 0, 0, seedZone)
}

// installmentDue is when the i-th installment of the design's plan falls due.
func installmentDue(start time.Time, i int) time.Time {
	return start.AddDate(0, 0, planDays[min(i, len(planDays)-1)])
}

// paidOn is a design payment's day ("Oct 10, 2026") at 10:00: never before the invoice went out,
// and nil (now) for a day still to come.
func paidOn(day string, issued, now time.Time) *time.Time {
	d, err := time.ParseInLocation("Jan 2, 2006", day, seedZone)
	if err != nil {
		return nil
	}
	at := d.Add(paymentHour * time.Hour)
	switch {
	case at.After(now):
		return nil
	case at.Before(issued):
		at = issued.Add(2 * time.Hour)
	}
	return &at
}

// designAppliesToPrimaryFour: the fee structures that apply to Primary 4 (its own and "All Grades").
func designAppliesToPrimaryFour(grade string) bool {
	return grade == "Primary 4" || grade == "All Grades"
}

// method maps the designs' payment methods to the API's.
func method(name, ref string) string {
	switch {
	case name == "Cash":
		return "cash"
	case name == "Bank Transfer":
		return "bank"
	case strings.HasPrefix(ref, "AIRTEL"):
		return "airtel_money"
	default:
		return "mtn_momo"
	}
}

// seedFinance posts fees, invoices and payments through the API's own finance code, so the
// school ledger balances exactly as it would for a real school.
func (s *seeder) seedFinance() error {
	fin := finance.NewPostgresStore(s.pool)
	head, err := s.user(s.data.Accounts["institution"].FullName)
	if err != nil {
		return err
	}
	// The design school keeps its own chart of accounts, so its fees post to the design's accounts.
	if err := s.seedSchoolBooks(s.schools[1], head, time.Now()); err != nil {
		return fmt.Errorf("the school's books: %w", err)
	}
	// The design's fee structures are set up first, so the page lists them in the design's order.
	primaryFour, err := s.designFeeItems(fin)
	if err != nil {
		return err
	}
	// The ledger design's learner is billed first, so his invoice is the term's first and the class bills pass him.
	if err := s.seedStudentLedger(fin, s.schools[1]); err != nil {
		return fmt.Errorf("the student ledger: %w", err)
	}
	if err := s.fakeFinance(fin, head); err != nil {
		return err
	}
	return s.designFinance(fin, head, primaryFour)
}

// feeAudience is who the design says pays a fee ("Boarding Students"), as the API keeps it.
func feeAudience(to string) string {
	switch to {
	case "Boarding Students":
		return "boarding"
	case "Day Scholars", "Day Students":
		return "day"
	default:
		return "all"
	}
}

// feeGroup is the design's grade when it names every primary or every secondary class rather than one level.
func feeGroup(grade string) *string {
	if grade != "Primary" && grade != "Secondary" {
		return nil
	}
	return &grade
}

func (s *seeder) feeItem(fin *finance.PostgresStore, school int64, name string, amountMinor int64, level *int64) (finance.FeeItem, error) {
	return s.feeItemFor(fin, finance.FeeItem{School: school, Name: name, AmountMinor: amountMinor, ClassLevel: level})
}

func (s *seeder) feeItemFor(fin *finance.PostgresStore, f finance.FeeItem) (finance.FeeItem, error) {
	term := s.terms[f.School]
	f.Currency, f.Term = currency, &term
	item, err := fin.CreateFeeItem(s.ctx, f)
	if err != nil {
		return finance.FeeItem{}, fmt.Errorf("fee item %s: %w", f.Name, err)
	}
	return item, nil
}

// bill invoices a class at the term's start, due on the day given (nil: no due date).
func (s *seeder) bill(fin *finance.PostgresStore, class, by int64, items []finance.FeeItem, due *time.Time) error {
	school := s.classSchool[class]
	term := s.terms[school]
	issued := termStart(time.Now())
	if _, _, err := fin.GenerateInvoices(s.ctx, finance.Generate{School: school, Class: class, Term: &term, Items: items, By: by, Due: due, IssuedAt: &issued}); err != nil {
		return fmt.Errorf("bill class %d: %w", class, err)
	}
	return nil
}

func (s *seeder) pay(fin *finance.PostgresStore, studentName string, amountMinor int64, how, ref string, by int64, at *time.Time) error {
	student, err := s.schoolLearner(studentName)
	if err != nil {
		return err
	}
	invoiceID, err := s.scalar(`SELECT id FROM fin_invoices WHERE student_id = $1 AND voided_at IS NULL ORDER BY id LIMIT 1`, student)
	if err != nil {
		return fmt.Errorf("no invoice for %s to pay: %w", studentName, err)
	}
	if err := s.payInvoice(fin, invoiceID, amountMinor, how, ref, by, at); err != nil {
		return fmt.Errorf("payment by %s: %w", studentName, err)
	}
	return nil
}

// payInvoice records a payment on the invoice, up to its balance.
func (s *seeder) payInvoice(fin *finance.PostgresStore, invoiceID, amountMinor int64, how, ref string, by int64, at *time.Time) error {
	invoice, err := fin.Invoice(s.ctx, invoiceID)
	if err != nil {
		return err
	}
	_, _, err = fin.RecordPayment(s.ctx, finance.NewPayment{
		Invoice: invoice, AmountMinor: min(amountMinor, invoice.BalanceMinor), Method: how, Status: paidStatus,
		IdempotencyKey: "design-" + ref, By: by, ReceivedAt: at,
		// Sample history: two equal installments on one invoice are meant, not a slip.
		ConfirmDuplicate: true,
	})
	return err
}

func (s *seeder) fakeFinance(fin *finance.PostgresStore, head int64) error {
	items, err := apiList[apiFeeItem](s.data, "/api/v1/finance/fee-items/")
	if err != nil {
		return err
	}
	classes, err := apiList[apiClass](s.data, "/api/v1/classes/")
	if err != nil {
		return err
	}
	levelName := map[int64]string{} // the fake API's class_level ids -> their names
	for _, c := range classes {
		levelName[c.ClassLevel] = c.ClassLevelName
	}
	created := map[int64]finance.FeeItem{}
	for _, it := range items {
		var level *int64
		if it.ClassLevel != nil {
			id, err := s.level(levelName[*it.ClassLevel])
			if err != nil {
				return err
			}
			level = &id
		}
		item, err := s.sampleFeeItem(fin, it.Name, it.AmountMinor, level)
		if err != nil {
			return err
		}
		created[it.ID] = item
	}
	s.fakeFeeItems = created
	return nil
}

// sampleFeeItem is the school's fee item the sample API names: the school's own when it has one of the same name
// and amount (the Activity Fee the ledger bills and retires, so the fee structures page still leaves it off), else a
// new one.
func (s *seeder) sampleFeeItem(fin *finance.PostgresStore, name string, amountMinor int64, level *int64) (finance.FeeItem, error) {
	school := s.schools[1]
	item := finance.FeeItem{School: school, Name: name, AmountMinor: amountMinor, ClassLevel: level}
	err := s.pool.QueryRow(s.ctx, `SELECT id, currency, term_id, applies_to FROM fin_fee_items
		WHERE school_id = $1 AND term_id = $2 AND name = $3 AND amount_minor = $4 AND class_level_id IS NOT DISTINCT FROM $5
		ORDER BY id LIMIT 1`, school, s.terms[school], name, amountMinor, level).Scan(&item.ID, &item.Currency, &item.Term, &item.AppliesTo)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.feeItem(fin, school, name, amountMinor, level)
	}
	if err != nil {
		return finance.FeeItem{}, fmt.Errorf("fee item %s: %w", name, err)
	}
	return item, nil
}

// designFeeItems sets up every fee structure the fees design lists, saying who pays each, and answers the ones that
// apply to Primary 4.
func (s *seeder) designFeeItems(fin *finance.PostgresStore) ([]finance.FeeItem, error) {
	school := s.schools[1]
	var primaryFour []finance.FeeItem
	for _, st := range s.data.School.Fees.Structures {
		var level *int64
		if strings.HasPrefix(st.Grade, "Primary ") || strings.HasPrefix(st.Grade, "Secondary ") {
			if id, err := s.level(strings.Replace(st.Grade, "Secondary", "Senior", 1)); err == nil {
				level = &id
			}
		}
		item, err := s.feeItemFor(fin, finance.FeeItem{
			School: school, Name: st.Item, AmountMinor: minor(st.Amount), ClassLevel: level, AppliesTo: feeAudience(st.To), GradeGroup: feeGroup(st.Grade),
		})
		if err != nil {
			return nil, err
		}
		if designAppliesToPrimaryFour(st.Grade) {
			primaryFour = append(primaryFour, item)
		}
	}
	return primaryFour, nil
}

// designFinance: Primary 4A–4C billed for the design's fee structures that apply to Primary 4, and the payments it
// lists (their balances are the design's arrears).
func (s *seeder) designFinance(fin *finance.PostgresStore, head int64, primaryFour []finance.FeeItem) error {
	school := s.schools[1]
	now := time.Now()
	start := termStart(now)
	if err := s.seedPlan(fin, school, start); err != nil {
		return err
	}
	// Each invoice falls due with the plan's last installment; arrears follow the plan before then.
	due := installmentDue(start, len(s.data.School.Fees.Installments)-1)
	for _, title := range s.data.School.Timetable.Classes {
		if err := s.bill(fin, s.designClasses[title], head, primaryFour, &due); err != nil {
			return err
		}
	}
	for _, p := range s.data.School.Fees.Payments {
		if err := s.pay(fin, p.Name, minor(p.Amount), method(p.Method, p.Ref), p.Ref, head, paidOn(p.Date, start, now)); err != nil {
			return err
		}
	}
	return s.seedBursaries(fin, school, head)
}
