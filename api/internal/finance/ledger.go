package finance

// The Student Ledger (school admin › Student Ledger): one learner's fees account for a term as the ledger holds it,
// with the totals, each fee item's share of what was settled, the months' payments and balance, and every posting
// in order. Fee adjustments waive part of an invoice with a reason; the Bursar posts one above
// adjustmentApprovalMinor only on the Director's or Head Teacher's independent authorization.

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// adjustmentApprovalMinor is the largest adjustment the Bursar posts without an authorization (UGX 500,000).
	adjustmentApprovalMinor = 500_000
	minReasonLen            = 5
	maxReasonLen            = 300
	trendMonths             = 5
	noValue                 = "-"
	systemName              = "System"
)

var (
	// ErrVoid is an invoice that was cancelled.
	ErrVoid = errors.New("invoice void")
	// ErrDuplicateReference is a payment reference the school already recorded for the same method.
	ErrDuplicateReference = errors.New("payment reference already recorded")
)

type Adjustment struct {
	ID          int64     `json:"id"`
	Invoice     int64     `json:"invoice"`
	Student     int64     `json:"student"`
	Reference   string    `json:"reference"`
	AmountMinor int64     `json:"amount_minor"`
	Currency    string    `json:"currency"`
	Reason      string    `json:"reason"`
	CreatedAt   time.Time `json:"created_at"`
}

// Adjust waives amount of an invoice for reason: Dr bursaries and discounts, Cr the learner's fees receivable. at
// dates an adjustment imported from a school's past records; nil means now.
func (s *PostgresStore) Adjust(ctx context.Context, inv Invoice, amount int64, reason string, by int64, at *time.Time) (Adjustment, error) {
	return s.adjust(ctx, inv, amount, reason, by, at, false)
}

// AdjustAuthorized is Adjust for a member of staff: an adjustment above adjustmentApprovalMinor spends an
// independent authorization on the invoice in the same transaction, or is refused with finaccess.ErrNotAuthorized.
func (s *PostgresStore) AdjustAuthorized(ctx context.Context, inv Invoice, amount int64, reason string, by int64) (Adjustment, error) {
	return s.adjust(ctx, inv, amount, reason, by, nil, amount > adjustmentApprovalMinor)
}

func (s *PostgresStore) adjust(ctx context.Context, inv Invoice, amount int64, reason string, by int64, at *time.Time, authorize bool) (Adjustment, error) {
	var out Adjustment
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockSchoolLedger(ctx, inv.School); err != nil {
			return fmt.Errorf("lock ledger: %w", err)
		}
		accts, err := ledgerAccounts(ctx, q, inv.School)
		if err != nil {
			return err
		}
		current, err := q.GetInvoice(ctx, inv.ID)
		if err != nil {
			return fmt.Errorf("reload invoice: %w", err)
		}
		if current.Status == "void" {
			return ErrVoid
		}
		if amount > current.TotalMinor-current.PaidMinor-current.CreditedMinor {
			return ErrExceedsBalance
		}
		if authorize {
			if err := finaccess.UseAuthorization(ctx, q, inv.School, finaccess.OnInvoice, inv.ID, "fee_adjusted", by); err != nil {
				return err
			}
		}
		count, err := q.CountSchoolAdjustments(ctx, inv.School)
		if err != nil {
			return fmt.Errorf("number adjustment: %w", err)
		}
		ref := fmt.Sprintf("ADJ-%06d", count+1)
		journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
			SchoolID: inv.School, Kind: "adjustment", Reference: ref, Memo: reason, CreatedBy: person(by), CreatedAt: stamp(at),
		})
		if err != nil {
			return fmt.Errorf("open journal: %w", err)
		}
		if err := post(ctx, q, journal, accts[acctBursary], inv.Student, inv.Currency, amount, 0); err != nil {
			return err
		}
		if err := post(ctx, q, journal, accts[acctReceivable], inv.Student, inv.Currency, 0, amount); err != nil {
			return err
		}
		row, err := q.CreateFeeAdjustment(ctx, dbgen.CreateFeeAdjustmentParams{
			SchoolID: inv.School, InvoiceID: inv.ID, StudentID: inv.Student, AmountMinor: amount, Reason: reason,
			JournalID: journal, AdjustedBy: person(by), CreatedAt: stamp(at),
		})
		if err != nil {
			return fmt.Errorf("record adjustment: %w", err)
		}
		reloaded, err := q.GetInvoice(ctx, inv.ID)
		if err != nil {
			return fmt.Errorf("reload invoice: %w", err)
		}
		if err := settleStatus(ctx, q, reloaded); err != nil {
			return err
		}
		left := reloaded.TotalMinor - reloaded.PaidMinor - reloaded.CreditedMinor
		note := inbox.Note{
			Kind: "fee_adjustment", Title: "Fees adjusted on " + inv.Number,
			Body: money(amount, inv.Currency) + " of " + inv.Number + " was waived: " + reason + ". " + money(left, inv.Currency) + " is left to pay.",
			Link: "/fees",
		}
		if err := inbox.NotifyFamily(ctx, q, inv.Student, note); err != nil {
			return err
		}
		out = Adjustment{ID: row.ID, Invoice: inv.ID, Student: inv.Student, Reference: ref, AmountMinor: amount, Currency: inv.Currency, Reason: reason, CreatedAt: row.CreatedAt.Time}
		return nil
	})
	return out, err
}

// ---- the ledger -------------------------------------------------------------------------------------------------

type LedgerStudent struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Admission string `json:"admission"`
	Class     string `json:"class"`
	Residence string `json:"residence"`
	Active    bool   `json:"active"`
	// PhotoURL is a signed link to the learner's profile photo; nil without one (the app draws an initial).
	PhotoURL *string `json:"photo_url"`
}

type LedgerTerm struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Start string `json:"start"`
	End   string `json:"end"`
}

type LedgerTotals struct {
	FeesMinor        int64 `json:"fees_minor"`
	PaidMinor        int64 `json:"paid_minor"`
	OutstandingMinor int64 `json:"outstanding_minor"`
	AdjustedMinor    int64 `json:"adjusted_minor"`
	RefundedMinor    int64 `json:"refunded_minor"`
}

type LedgerFee struct {
	Item        string `json:"item"`
	AmountMinor int64  `json:"amount_minor"`
	PaidMinor   int64  `json:"paid_minor"`
	Status      string `json:"status"`
}

type LedgerMonth struct {
	Month            string `json:"month"`
	PaidMinor        int64  `json:"paid_minor"`
	OutstandingMinor int64  `json:"outstanding_minor"`
}

type LedgerLine struct {
	Journal      int64     `json:"journal"`
	Date         time.Time `json:"date"`
	Description  string    `json:"description"`
	Type         string    `json:"type"`
	Method       string    `json:"method"`
	Reference    string    `json:"reference"`
	DebitMinor   int64     `json:"debit_minor"`
	CreditMinor  int64     `json:"credit_minor"`
	BalanceMinor int64     `json:"balance_minor"`
	By           string    `json:"by"`
	Payment      *int64    `json:"payment"`
	Invoice      *int64    `json:"invoice"`
}

type StudentLedger struct {
	School       int64         `json:"school"`
	Currency     string        `json:"currency"`
	Student      LedgerStudent `json:"student"`
	Term         LedgerTerm    `json:"term"`
	Totals       LedgerTotals  `json:"totals"`
	Breakdown    []LedgerFee   `json:"breakdown"`
	Trend        []LedgerMonth `json:"trend"`
	Transactions []LedgerLine  `json:"transactions"`
}

// Ledger is the learner's fees account at the school for a term (nil: the term under way).
func (s *PostgresStore) Ledger(ctx context.Context, school, student int64, term *int64, now time.Time) (StudentLedger, error) {
	who, err := s.q.LedgerStudent(ctx, dbgen.LedgerStudentParams{SchoolID: school, StudentID: student})
	if err != nil {
		return StudentLedger{}, fmt.Errorf("ledger student: %w", err)
	}
	t, err := s.q.LedgerTerm(ctx, dbgen.LedgerTermParams{SchoolID: school, ID: id(term)})
	if err != nil {
		return StudentLedger{}, fmt.Errorf("ledger term: %w", err)
	}
	entries, err := s.q.LedgerEntries(ctx, dbgen.LedgerEntriesParams{SchoolID: school, StudentID: pgtype.Int8{Int64: student, Valid: true}})
	if err != nil {
		return StudentLedger{}, fmt.Errorf("ledger entries: %w", err)
	}
	from := dayStart(t.StartDate.Time)
	to := dayStart(t.EndDate.Time).AddDate(0, 0, 1)
	out := StudentLedger{
		School: school, Currency: defaultCurrency,
		Student: LedgerStudent{ID: student, Name: who.FullName, Admission: who.Admission, Class: who.ClassTitle, Residence: who.Residence, Active: who.Active},
		Term:    LedgerTerm{ID: t.ID, Name: t.Name, Start: t.StartDate.Time.Format(time.DateOnly), End: t.EndDate.Time.Format(time.DateOnly)},
	}
	out.Transactions, out.Totals = ledgerLines(entries, from, to)
	out.Trend = ledgerTrend(entries, from, now)
	fees, err := s.q.LedgerInvoiceLines(ctx, dbgen.LedgerInvoiceLinesParams{SchoolID: school, StudentID: student, TermID: pgtype.Int8{Int64: t.ID, Valid: true}})
	if err != nil {
		return StudentLedger{}, fmt.Errorf("ledger fees: %w", err)
	}
	var boarding []dbgen.SchoolBoardingItemsRow
	if who.Residence == "day" {
		if boarding, err = s.q.SchoolBoardingItems(ctx, school); err != nil {
			return StudentLedger{}, fmt.Errorf("boarding items: %w", err)
		}
	}
	out.Breakdown = feeBreakdown(fees, boarding, out.Totals.PaidMinor+out.Totals.AdjustedMinor)
	return out, nil
}

func dayStart(d time.Time) time.Time {
	return time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, schoolZone)
}

// ledgerLines are the term's postings after an opening balance, the balance shown as the design does (what the
// learner owes is negative), and the term's totals.
func ledgerLines(entries []dbgen.LedgerEntriesRow, from, to time.Time) ([]LedgerLine, LedgerTotals) {
	var owed int64
	var totals LedgerTotals
	lines := []LedgerLine{}
	opened := false
	for _, e := range entries {
		at := e.CreatedAt.Time
		if at.Before(from) {
			owed += e.DebitMinor - e.CreditMinor
			continue
		}
		if !at.Before(to) {
			break
		}
		if !opened {
			lines = append(lines, openingLine(from, owed))
			opened = true
		}
		owed += e.DebitMinor - e.CreditMinor
		countTotals(&totals, e)
		lines = append(lines, ledgerLine(e, -owed))
	}
	if !opened {
		lines = append(lines, openingLine(from, owed))
	}
	totals.OutstandingMinor = max(0, owed)
	return lines, totals
}

func openingLine(from time.Time, owed int64) LedgerLine {
	return LedgerLine{Date: from, Description: "Opening Balance", Type: "Balance", Method: noValue, Reference: noValue, BalanceMinor: -owed, By: systemName}
}

func countTotals(t *LedgerTotals, e dbgen.LedgerEntriesRow) {
	switch e.Kind {
	case "invoice":
		t.FeesMinor += e.DebitMinor - e.CreditMinor
	case "void":
		t.FeesMinor -= e.CreditMinor - e.DebitMinor
	case "payment":
		t.PaidMinor += e.CreditMinor - e.DebitMinor
	case "reversal":
		t.PaidMinor -= e.DebitMinor - e.CreditMinor
	case "adjustment":
		t.AdjustedMinor += e.CreditMinor - e.DebitMinor
	}
}

// paymentLabel is how the ledger names a payment's method, and the line's description.
func paymentLabel(method string) (string, string) {
	switch method {
	case "bank":
		return "Bank Transfer", "Bank Transfer Payment"
	case "mtn_momo":
		return "MTN Mobile Money", "Mobile Money Payment"
	case "airtel_money":
		return "Airtel Money", "Mobile Money Payment"
	case "card":
		return "Card", "Card Payment"
	case "cash":
		return "Cash", "Cash Payment"
	default:
		return method, "Payment"
	}
}

func ledgerLine(e dbgen.LedgerEntriesRow, balance int64) LedgerLine {
	l := LedgerLine{
		Journal: e.JournalID, Date: e.CreatedAt.Time, Method: noValue, Reference: e.Reference, DebitMinor: e.DebitMinor,
		CreditMinor: e.CreditMinor, BalanceMinor: balance, By: e.PostedBy,
	}
	if l.By == "" {
		l.By = systemName
	}
	if e.InvoiceID > 0 {
		invoice := e.InvoiceID
		l.Invoice = &invoice
	}
	switch e.Kind {
	case "invoice":
		l.Type, l.Description = "Invoice", "Invoice "+e.Reference
		if e.TermName != "" {
			l.Description += " (" + e.TermName + ")"
		}
	case "payment":
		l.Type = "Payment"
		l.Method, l.Description = paymentLabel(e.Method)
		if e.PaymentReference != "" {
			l.Reference = e.PaymentReference
		}
		if e.PaymentID.Valid {
			payment := e.PaymentID.Int64
			l.Payment = &payment
		}
	case "reversal":
		l.Type, l.Description = "Reversal", e.Memo
		if e.PaymentReference != "" {
			l.Method, _ = paymentLabel(e.Method)
		}
	case "void":
		l.Type, l.Description = "Reversal", "Invoice "+e.Reference+" cancelled"
	default:
		l.Type, l.Description = "Adjustment", e.Memo
		if e.Reason != "" {
			l.Description = e.Reason
		}
	}
	return l
}

// ledgerTrend is each month from the earlier of the term's start and trendMonths ago to now: what was paid in it
// and what was owed at its end (now, for this month).
func ledgerTrend(entries []dbgen.LedgerEntriesRow, termStart, now time.Time) []LedgerMonth {
	local := now.In(schoolZone)
	first := time.Date(local.Year(), local.Month()-trendMonths+1, 1, 0, 0, 0, 0, schoolZone)
	if termStart.Before(first) {
		first = time.Date(termStart.Year(), termStart.Month(), 1, 0, 0, 0, 0, schoolZone)
	}
	out := []LedgerMonth{}
	var owed int64
	i := 0
	for m := first; !m.After(local); m = m.AddDate(0, 1, 0) {
		end := m.AddDate(0, 1, 0)
		month := LedgerMonth{Month: m.Format("2006-01")}
		for ; i < len(entries) && entries[i].CreatedAt.Time.Before(end); i++ {
			e := entries[i]
			owed += e.DebitMinor - e.CreditMinor
			if !e.CreatedAt.Time.Before(m) && (e.Kind == "payment" || e.Kind == "reversal") {
				month.PaidMinor += e.CreditMinor - e.DebitMinor
			}
		}
		month.OutstandingMinor = max(0, owed)
		out = append(out, month)
	}
	return out
}

// feeBreakdown spreads what was settled (paid and waived) over the term's fee items in order; a boarding fee the
// day scholar doesn't pay is listed as N/A where it falls in the school's fee structure.
func feeBreakdown(lines []dbgen.LedgerInvoiceLinesRow, boarding []dbgen.SchoolBoardingItemsRow, settled int64) []LedgerFee {
	type row struct {
		item int64
		fee  LedgerFee
	}
	rows := make([]row, 0, len(lines)+len(boarding))
	billed := map[int64]bool{}
	for _, l := range lines {
		share := min(max(settled, 0), l.AmountMinor)
		settled -= share
		status := "Unpaid"
		switch {
		case share == l.AmountMinor:
			status = "Paid"
		case share > 0:
			status = "Partial"
		}
		rows = append(rows, row{item: l.FeeItemID.Int64, fee: LedgerFee{Item: l.Description, AmountMinor: l.AmountMinor, PaidMinor: share, Status: status}})
		billed[l.FeeItemID.Int64] = true
	}
	for _, b := range boarding {
		if !billed[b.ID] {
			rows = append(rows, row{item: b.ID, fee: LedgerFee{Item: b.Name, Status: "N/A"}})
		}
	}
	slices.SortStableFunc(rows, func(a, b row) int { return int(a.item - b.item) })
	out := make([]LedgerFee, len(rows))
	for i, r := range rows {
		out[i] = r.fee
	}
	return out
}

// LedgerJournalLines are the double entries of the journals in a ledger, for an accounting package.
func (s *PostgresStore) LedgerJournalLines(ctx context.Context, student int64, journals []int64) ([]dbgen.LedgerJournalLinesRow, error) {
	rows, err := s.q.LedgerJournalLines(ctx, dbgen.LedgerJournalLinesParams{JournalIds: journals, StudentID: pgtype.Int8{Int64: student, Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("journal lines: %w", err)
	}
	return rows, nil
}
