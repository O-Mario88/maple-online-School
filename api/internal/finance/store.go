package finance

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/finaudit"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Generate is a request to invoice a class for a term.
type Generate struct {
	School, Class int64
	Term          *int64
	Items         []FeeItem
	Due           *time.Time
	By            int64
	// IssuedAt dates the invoices when a school's past records are imported; nil means now.
	IssuedAt *time.Time
	// Student bills one learner of the class (one admitted late); nil bills the whole class.
	Student *int64
	// Number keeps an imported invoice's own number; empty numbers it next. Only for one learner's invoice.
	Number string
}

// NewPayment is money to record or collect.
type NewPayment struct {
	Invoice        Invoice
	AmountMinor    int64
	Method         string
	Status         string
	Phone          string
	Provider       string
	IdempotencyKey string
	// Reference is the payment's own reference (a bank slip, a mobile money transaction) when the bursar records it.
	Reference string
	By        int64
	// ReceivedAt is when the bursar was handed the money, if not now (cash banked yesterday, imported history).
	ReceivedAt *time.Time
	// ConfirmDuplicate records a cash or bank payment even when the same amount was entered on the
	// invoice within duplicateWindow.
	ConfirmDuplicate bool
}

// DuplicateError is a cash or bank payment held for confirmation: the same amount was entered on
// the same invoice a moment ago (audit PV-001).
type DuplicateError struct {
	Receipt    string
	RecordedAt time.Time
}

func (e *DuplicateError) Error() string {
	return "possible duplicate of " + e.Receipt
}

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
	// now is the store's clock; tests move it to check time windows.
	now func() time.Time
}

// duplicateWindow is how long after a manual payment the same amount on the same invoice is
// held for confirmation (audit PV-001).
const duplicateWindow = 2 * time.Minute

// pendingHold is how long an unanswered mobile-money prompt holds back its amount of an invoice's
// balance. After it, cash or a new prompt may take that balance; if the old prompt is confirmed later
// and would over-settle, settle fails it and tells the school to refund it.
const pendingHold = 30 * time.Minute

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool), now: time.Now}
}

// Audit adds an event to the school's finance audit trail.
func (s *PostgresStore) Audit(ctx context.Context, e finaudit.Event) error {
	return finaudit.Record(ctx, s.q, e)
}

func (s *PostgresStore) Viewer(ctx context.Context, userID int64, role string) (Viewer, error) {
	v := Viewer{UserID: userID, Finance: []int64{}, Access: map[int64]finaccess.Access{}, Learners: []int64{}}
	schools, err := s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Staff})
	if err != nil {
		return v, fmt.Errorf("load staff schools: %w", err)
	}
	for _, school := range schools {
		a, err := finaccess.Load(ctx, s.q, school, userID)
		if err != nil {
			return v, err
		}
		if a.Can(finaccess.View) {
			v.Finance = append(v.Finance, school)
			v.Access[school] = a
		}
	}
	switch role {
	case "student":
		v.Learners = []int64{userID}
	case "parent":
		kids, err := s.q.ApprovedChildren(ctx, userID)
		if err != nil {
			return v, fmt.Errorf("load children: %w", err)
		}
		for _, k := range kids {
			v.Learners = append(v.Learners, k.UserID)
		}
	}
	return v, nil
}

// ---- fee items ----------------------------------------------------------------------

func (s *PostgresStore) CreateFeeItem(ctx context.Context, f FeeItem) (FeeItem, error) {
	if f.AppliesTo == "" {
		f.AppliesTo = "all"
	}
	r, err := s.q.CreateFeeItem(ctx, dbgen.CreateFeeItemParams{
		SchoolID: f.School, Name: f.Name, AmountMinor: f.AmountMinor, Currency: f.Currency,
		TermID: id(f.Term), ClassLevelID: id(f.ClassLevel), AppliesTo: f.AppliesTo, GradeGroup: textOf(f.GradeGroup),
	})
	if err != nil {
		return FeeItem{}, fmt.Errorf("create fee item: %w", err)
	}
	return toFeeItem(r), nil
}

func (s *PostgresStore) FeeItems(ctx context.Context, schools []int64) ([]FeeItem, error) {
	rows, err := s.q.ListFeeItems(ctx, schools)
	if err != nil {
		return nil, fmt.Errorf("list fee items: %w", err)
	}
	return mapItems(rows), nil
}

func (s *PostgresStore) FeeItemsByID(ctx context.Context, ids []int64) ([]FeeItem, error) {
	rows, err := s.q.FeeItemsByID(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("load fee items: %w", err)
	}
	return mapItems(rows), nil
}

func (s *PostgresStore) ClassSchool(ctx context.Context, classID int64) (int64, error) {
	r, err := s.q.FinanceClass(ctx, classID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("load class: %w", err)
	}
	return r.InstitutionID, nil
}

// ---- invoices -------------------------------------------------------------------------

// GenerateInvoices bills every student enrolled in the class now. Students
// who already have an open invoice for the term are skipped, so running it
// twice can't bill anyone twice.
func (s *PostgresStore) GenerateInvoices(ctx context.Context, g Generate) (created, skipped int, err error) {
	if g.Number != "" && g.Student == nil {
		return 0, 0, errors.New("an invoice number is for one learner's invoice, not a whole class")
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		accts, err := ledgerAccounts(ctx, q, g.School)
		if err != nil {
			return err
		}
		students, err := q.ActiveRosterIDs(ctx, g.Class)
		if err != nil {
			return fmt.Errorf("load class list: %w", err)
		}
		var total int64
		for _, item := range g.Items {
			total += item.AmountMinor
		}
		for _, student := range students {
			if g.Student != nil && student != *g.Student {
				continue
			}
			if g.Term != nil {
				open, err := q.OpenInvoiceForTerm(ctx, dbgen.OpenInvoiceForTermParams{SchoolID: g.School, StudentID: student, TermID: id(g.Term)})
				if err != nil {
					return fmt.Errorf("check existing invoice: %w", err)
				}
				if open {
					skipped++
					continue
				}
			}
			if err := invoiceOne(ctx, q, accts, g, student, total); err != nil {
				return err
			}
			created++
		}
		return nil
	})
	return created, skipped, err
}

func invoiceOne(ctx context.Context, q *dbgen.Queries, accts map[string]int64, g Generate, student, total int64) error {
	number := g.Number
	if number == "" {
		count, err := q.CountSchoolInvoices(ctx, g.School)
		if err != nil {
			return fmt.Errorf("number invoice: %w", err)
		}
		number = fmt.Sprintf("INV-%06d", count+1)
	}
	currency := g.Items[0].Currency
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
		SchoolID: g.School, Kind: "invoice", Reference: number, Memo: "School fees", CreatedBy: person(g.By), CreatedAt: stamp(g.IssuedAt),
	})
	if err != nil {
		return fmt.Errorf("open journal: %w", err)
	}
	if err := post(ctx, q, journal, accts[acctReceivable], student, currency, total, 0); err != nil {
		return err
	}
	for _, item := range g.Items {
		if err := post(ctx, q, journal, accts[acctFeeIncome], student, currency, 0, item.AmountMinor); err != nil {
			return err
		}
	}
	due := pgtype.Date{}
	if g.Due != nil {
		due = pgtype.Date{Time: *g.Due, Valid: true}
	}
	invoice, err := q.CreateInvoice(ctx, dbgen.CreateInvoiceParams{
		SchoolID: g.School, StudentID: student, TermID: id(g.Term), ClassID: pgtype.Int8{Int64: g.Class, Valid: true},
		Number: number, Currency: currency, TotalMinor: total, DueDate: due, JournalID: journal, IssuedBy: person(g.By),
		CreatedAt: stamp(g.IssuedAt),
	})
	if err != nil {
		return fmt.Errorf("create invoice: %w", err)
	}
	for _, item := range g.Items {
		fee := item.ID
		err := q.AddInvoiceLine(ctx, dbgen.AddInvoiceLineParams{
			InvoiceID: invoice, FeeItemID: id(&fee), Description: item.Name, AmountMinor: item.AmountMinor,
		})
		if err != nil {
			return fmt.Errorf("add invoice line: %w", err)
		}
	}
	body := money(total, currency) + " for school fees."
	if g.Due != nil {
		body += " Due " + g.Due.Format("2 January 2006") + "."
	}
	return inbox.NotifyFamily(ctx, q, student, inbox.Note{Kind: "invoice", Title: "New invoice " + number, Body: body, Link: "/fees"})
}

func (s *PostgresStore) Invoices(ctx context.Context, v Viewer, student *int64, status *string, page httpx.Page) ([]Invoice, int64, error) {
	count, err := s.q.CountInvoices(ctx, dbgen.CountInvoicesParams{
		FinanceSchools: v.Finance, LearnerIds: v.Learners, Student: id(student), Status: text(status),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("count invoices: %w", err)
	}
	rows, err := s.q.ListInvoices(ctx, dbgen.ListInvoicesParams{
		FinanceSchools: v.Finance, LearnerIds: v.Learners, Student: id(student), Status: text(status),
		PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list invoices: %w", err)
	}
	out := make([]Invoice, 0, len(rows))
	ids := make([]int64, 0, len(rows))
	for _, r := range rows {
		out = append(out, toInvoice(dbgen.GetInvoiceRow(r)))
		ids = append(ids, r.ID)
	}
	return s.withLines(ctx, out, ids, count)
}

func (s *PostgresStore) withLines(ctx context.Context, invoices []Invoice, ids []int64, count int64) ([]Invoice, int64, error) {
	lines, err := s.q.InvoiceLines(ctx, ids)
	if err != nil {
		return nil, 0, fmt.Errorf("load invoice lines: %w", err)
	}
	byInvoice := map[int64][]Line{}
	for _, l := range lines {
		byInvoice[l.InvoiceID] = append(byInvoice[l.InvoiceID], Line{ID: l.ID, FeeItem: optID(l.FeeItemID), Description: l.Description, AmountMinor: l.AmountMinor})
	}
	for i := range invoices {
		invoices[i].Lines = byInvoice[invoices[i].ID]
		if invoices[i].Lines == nil {
			invoices[i].Lines = []Line{}
		}
	}
	return invoices, count, nil
}

func (s *PostgresStore) Invoice(ctx context.Context, invoiceID int64) (Invoice, error) {
	r, err := s.q.GetInvoice(ctx, invoiceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Invoice{}, ErrNotFound
	}
	if err != nil {
		return Invoice{}, fmt.Errorf("get invoice: %w", err)
	}
	out, _, err := s.withLines(ctx, []Invoice{toInvoice(r)}, []int64{r.ID}, 1)
	if err != nil {
		return Invoice{}, err
	}
	return out[0], nil
}

// VoidInvoice cancels an unpaid invoice with a reversing journal; its bursary awards are kept, marked reversed.
func (s *PostgresStore) VoidInvoice(ctx context.Context, inv Invoice, by int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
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
		if current.PaidMinor > 0 {
			return ErrHasPayments
		}
		if current.Status == "void" {
			return nil
		}
		journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
			SchoolID: inv.School, Kind: "void", Reference: inv.Number, Memo: "Invoice cancelled", CreatedBy: person(by),
		})
		if err != nil {
			return fmt.Errorf("open journal: %w", err)
		}
		if err := post(ctx, q, journal, accts[acctFeeIncome], inv.Student, inv.Currency, current.TotalMinor, 0); err != nil {
			return err
		}
		if current.CreditedMinor > 0 {
			if err := post(ctx, q, journal, accts[acctBursary], inv.Student, inv.Currency, 0, current.CreditedMinor); err != nil {
				return err
			}
			if err := q.ReverseInvoiceBursaryAwards(ctx, dbgen.ReverseInvoiceBursaryAwardsParams{
				InvoiceID: inv.ID, JournalID: pgtype.Int8{Int64: journal, Valid: true},
			}); err != nil {
				return fmt.Errorf("reverse bursary awards on void: %w", err)
			}
			if err := q.ReverseInvoiceAdjustments(ctx, dbgen.ReverseInvoiceAdjustmentsParams{
				InvoiceID: inv.ID, JournalID: pgtype.Int8{Int64: journal, Valid: true},
			}); err != nil {
				return fmt.Errorf("reverse adjustments on void: %w", err)
			}
		}
		if receivable := current.TotalMinor - current.CreditedMinor; receivable > 0 {
			if err := post(ctx, q, journal, accts[acctReceivable], inv.Student, inv.Currency, 0, receivable); err != nil {
				return err
			}
		}
		return q.SetInvoiceStatus(ctx, dbgen.SetInvoiceStatusParams{ID: inv.ID, Status: "void"})
	})
}

// ---- payments --------------------------------------------------------------------------

// RecordPayment stores a payment. A successful one (cash, bank) is posted at
// once; a pending one waits for its provider. The same idempotency key
// returns the first payment instead of recording money twice.
func (s *PostgresStore) RecordPayment(ctx context.Context, p NewPayment) (int64, bool, error) {
	var paymentID int64
	created := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockSchoolLedger(ctx, p.Invoice.School); err != nil {
			return fmt.Errorf("lock ledger: %w", err)
		}
		existing, err := q.PaymentByIdempotencyKey(ctx, dbgen.PaymentByIdempotencyKeyParams{
			SchoolID: p.Invoice.School, IdempotencyKey: pgtype.Text{String: p.IdempotencyKey, Valid: true},
		})
		if err == nil {
			paymentID = existing
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("check idempotency key: %w", err)
		}
		current, err := q.GetInvoice(ctx, p.Invoice.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("reload invoice: %w", err)
		}
		pending, err := q.InvoicePendingMinor(ctx, dbgen.InvoicePendingMinorParams{
			InvoiceID: pgtype.Int8{Int64: p.Invoice.ID, Valid: true},
			Since:     pgtype.Timestamptz{Time: s.now().Add(-pendingHold), Valid: true},
		})
		if err != nil {
			return fmt.Errorf("check pending payments: %w", err)
		}
		remaining := current.TotalMinor - current.PaidMinor - current.CreditedMinor - pending
		if current.Status == "void" || current.Status == "paid" || p.AmountMinor > remaining {
			return ErrExceedsBalance
		}
		now := s.now()
		if p.Status == statusSucceeded && !p.ConfirmDuplicate {
			if err := heldAsDuplicate(ctx, q, p, now); err != nil {
				return err
			}
		}
		invoice := p.Invoice.ID
		paymentID, err = q.CreatePayment(ctx, dbgen.CreatePaymentParams{
			SchoolID: p.Invoice.School, StudentID: p.Invoice.Student, InvoiceID: id(&invoice), AmountMinor: p.AmountMinor,
			Currency: p.Invoice.Currency, Method: p.Method, Status: statusPending, PayerPhone: p.Phone, Provider: p.Provider,
			PayerReference: pgtype.Text{String: p.Reference, Valid: p.Reference != ""},
			IdempotencyKey: pgtype.Text{String: p.IdempotencyKey, Valid: true}, InitiatedBy: person(p.By),
			CreatedAt: stamp(p.ReceivedAt), RecordedAt: pgtype.Timestamptz{Time: now, Valid: true},
		})
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.ConstraintName == "fin_payments_payer_reference" {
			return ErrDuplicateReference
		}
		if err != nil {
			return fmt.Errorf("record payment: %w", err)
		}
		created = true
		if p.Status != statusSucceeded {
			return nil
		}
		return settle(ctx, q, paymentID, p.By, p.ReceivedAt)
	})
	return paymentID, created, err
}

// heldAsDuplicate returns a DuplicateError when the same amount was entered on the invoice within
// duplicateWindow of now. It runs under the school's ledger lock, so two entries can't both pass it.
func heldAsDuplicate(ctx context.Context, q *dbgen.Queries, p NewPayment, now time.Time) error {
	earlier, err := q.RecentPaymentLike(ctx, dbgen.RecentPaymentLikeParams{
		InvoiceID: pgtype.Int8{Int64: p.Invoice.ID, Valid: true}, AmountMinor: p.AmountMinor,
		RecordedAt: pgtype.Timestamptz{Time: now.Add(-duplicateWindow), Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check for a duplicate payment: %w", err)
	}
	return &DuplicateError{Receipt: earlier.ReceiptNumber, RecordedAt: earlier.RecordedAt.Time}
}

func (s *PostgresStore) SetProviderReference(ctx context.Context, paymentID int64, ref string) error {
	err := s.q.SetPaymentProviderReference(ctx, dbgen.SetPaymentProviderReferenceParams{ID: paymentID, ProviderReference: pgtype.Text{String: ref, Valid: true}})
	if err != nil {
		return fmt.Errorf("save provider reference: %w", err)
	}
	return nil
}

func (s *PostgresStore) FailPayment(ctx context.Context, paymentID int64, reason string) error {
	if err := s.q.FailPayment(ctx, dbgen.FailPaymentParams{ID: paymentID, FailureReason: reason}); err != nil {
		return fmt.Errorf("fail payment: %w", err)
	}
	return nil
}

// Confirm applies a provider's verdict on a payment, once. A repeat delivery
// changes nothing; an amount or currency that doesn't match is refused.
func (s *PostgresStore) Confirm(ctx context.Context, provider, ref string, succeeded bool, amount int64, currency, reason string) error {
	overSettled := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		p, err := q.LockPaymentByProviderReference(ctx, dbgen.LockPaymentByProviderReferenceParams{
			Provider: provider, ProviderReference: pgtype.Text{String: ref, Valid: true},
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("find payment: %w", err)
		}
		if p.Status != statusPending {
			return nil // already settled or failed
		}
		if !succeeded {
			return q.FailPayment(ctx, dbgen.FailPaymentParams{ID: p.ID, FailureReason: reason})
		}
		if p.AmountMinor != amount || p.Currency != currency {
			return ErrMismatch
		}
		if err := settle(ctx, q, p.ID, 0, nil); errors.Is(err, ErrExceedsBalance) {
			overSettled = true
			return nil // commit the FailPayment status update recorded inside settle
		} else {
			return err
		}
	})
	if err != nil {
		return err
	}
	if overSettled {
		return ErrExceedsBalance
	}
	return nil
}

// settle posts a pending payment to the ledger, numbers its receipt and
// updates its invoice.
// settle posts a payment to the ledger. at is the day the money was received when it wasn't now.
func settle(ctx context.Context, q *dbgen.Queries, paymentID, by int64, at *time.Time) error {
	p, err := q.LockPayment(ctx, paymentID)
	if err != nil {
		return fmt.Errorf("lock payment: %w", err)
	}
	if err := q.LockSchoolLedger(ctx, p.SchoolID); err != nil {
		return fmt.Errorf("lock ledger: %w", err)
	}
	if p.InvoiceID.Valid {
		inv, err := q.GetInvoice(ctx, p.InvoiceID.Int64)
		if err != nil {
			return fmt.Errorf("reload invoice: %w", err)
		}
		remaining := inv.TotalMinor - inv.PaidMinor - inv.CreditedMinor
		if inv.Status == "void" || p.AmountMinor > remaining {
			slog.Error("finance: over-settlement refused", "payment", p.ID, "invoice", inv.ID, "amount_minor", p.AmountMinor, "remaining_minor", remaining)
			if failErr := q.FailPayment(ctx, dbgen.FailPaymentParams{ID: p.ID, FailureReason: refundDueReason}); failErr != nil {
				return fmt.Errorf("fail over-settled payment: %w", failErr)
			}
			if err := noticeRefundDue(ctx, q, p, inv); err != nil {
				return err
			}
			return ErrExceedsBalance
		}
	}
	accts, err := ledgerAccounts(ctx, q, p.SchoolID)
	if err != nil {
		return err
	}
	count, err := q.CountSchoolReceipts(ctx, p.SchoolID)
	if err != nil {
		return fmt.Errorf("number receipt: %w", err)
	}
	receipt := fmt.Sprintf("RCT-%06d", count+1)
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
		SchoolID: p.SchoolID, Kind: "payment", Reference: receipt, Memo: "Fee payment (" + p.Method + ")", CreatedBy: person(by),
		CreatedAt: stamp(at),
	})
	if err != nil {
		return fmt.Errorf("open journal: %w", err)
	}
	if err := post(ctx, q, journal, accts[accountFor(p.Method)], p.StudentID, p.Currency, p.AmountMinor, 0); err != nil {
		return err
	}
	if err := post(ctx, q, journal, accts[acctReceivable], p.StudentID, p.Currency, 0, p.AmountMinor); err != nil {
		return err
	}
	err = q.CompletePayment(ctx, dbgen.CompletePaymentParams{
		ID: p.ID, JournalID: pgtype.Int8{Int64: journal, Valid: true}, ReceiptNumber: pgtype.Text{String: receipt, Valid: true},
		Backdated: at != nil,
	})
	if err != nil {
		return fmt.Errorf("complete payment: %w", err)
	}
	if err := inbox.NotifyFamily(ctx, q, p.StudentID, inbox.Note{
		Kind: "payment", Title: "Payment received · " + receipt,
		Body: money(p.AmountMinor, p.Currency) + " by " + methodName(p.Method) + ". Thank you.", Link: "/fees",
	}); err != nil {
		return err
	}
	if !p.InvoiceID.Valid {
		return nil
	}
	inv, err := q.GetInvoice(ctx, p.InvoiceID.Int64)
	if err != nil {
		return fmt.Errorf("reload invoice: %w", err)
	}
	return settleStatus(ctx, q, inv)
}

// refundDueReason is why a payment that arrived after its invoice was settled is failed.
const refundDueReason = "The invoice no longer owed this amount when the payment arrived, so it wasn't applied. The school refunds it."

// noticeRefundDue tells the school's finance staff and the learner's family that money arrived for an
// invoice that no longer owed it, so the school must refund it (LP-002: fail the payment "with an alert").
func noticeRefundDue(ctx context.Context, q *dbgen.Queries, p dbgen.LockPaymentRow, inv dbgen.GetInvoiceRow) error {
	amount := money(p.AmountMinor, p.Currency)
	ref := fmt.Sprintf("PAY-%06d", p.ID)
	staff, err := q.SchoolBursars(ctx, dbgen.SchoolBursarsParams{SchoolID: p.SchoolID, StaffRoles: roles.Staff})
	if err != nil {
		return fmt.Errorf("find finance staff: %w", err)
	}
	school := inbox.Note{
		Kind:  "payment_refund_due",
		Title: "Payment to refund · " + ref,
		Body:  fmt.Sprintf("%s (%s) for %s's %s arrived after the invoice no longer owed it, so it wasn't applied. Refund it to the payer.", amount, ref, inv.StudentName, inv.Number),
		Link:  "/admin/finance/fees",
	}
	for _, user := range staff {
		if err := inbox.Notify(ctx, q, user, school); err != nil {
			return fmt.Errorf("notify finance staff: %w", err)
		}
	}
	return inbox.NotifyFamily(ctx, q, p.StudentID, inbox.Note{
		Kind:  "payment_refund_due",
		Title: "Payment not applied · " + ref,
		Body:  fmt.Sprintf("Your %s payment (%s) arrived after %s no longer owed it. The school will refund it.", amount, ref, inv.Number),
		Link:  "/fees",
	})
}

// settleStatus marks an invoice issued, part paid or paid from its payments and bursary awards together.
func settleStatus(ctx context.Context, q *dbgen.Queries, inv dbgen.GetInvoiceRow) error {
	settled := inv.PaidMinor + inv.CreditedMinor
	status := "partially_paid"
	switch {
	case settled <= 0:
		status = "issued"
	case settled >= inv.TotalMinor:
		status = "paid"
	}
	return q.SetInvoiceStatus(ctx, dbgen.SetInvoiceStatusParams{ID: inv.ID, Status: status})
}

// ReversePayment posts a reversing journal for a settled payment, restores the invoice balance,
// and notifies the learner's family (audit PV-002).
func (s *PostgresStore) ReversePayment(ctx context.Context, paymentID int64, reason string, by int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		p, err := q.LockPayment(ctx, paymentID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock payment: %w", err)
		}
		if err := q.LockSchoolLedger(ctx, p.SchoolID); err != nil {
			return fmt.Errorf("lock ledger: %w", err)
		}
		if p.Status == statusReversed {
			return ErrAlreadyReversed
		}
		if p.Status != statusSucceeded {
			return ErrCannotReverse
		}
		// A refund goes ahead only on the Director's or Head Teacher's independent authorization (spec §7).
		if err := finaccess.UseAuthorization(ctx, q, p.SchoolID, finaccess.OnPayment, p.ID, "payment_reversed", by); err != nil {
			return err
		}
		accts, err := ledgerAccounts(ctx, q, p.SchoolID)
		if err != nil {
			return err
		}
		ref := p.ReceiptNumber
		if ref == "" {
			ref = fmt.Sprintf("PAY-%06d", p.ID)
		}
		journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
			SchoolID: p.SchoolID, Kind: "reversal", Reference: ref,
			Memo: "Payment reversed: " + reason, CreatedBy: person(by),
		})
		if err != nil {
			return fmt.Errorf("open reversal journal: %w", err)
		}
		if err := post(ctx, q, journal, accts[acctReceivable], p.StudentID, p.Currency, p.AmountMinor, 0); err != nil {
			return err
		}
		if err := post(ctx, q, journal, accts[accountFor(p.Method)], p.StudentID, p.Currency, 0, p.AmountMinor); err != nil {
			return err
		}
		if err := q.ReversePayment(ctx, dbgen.ReversePaymentParams{
			ID: p.ID, ReversalReason: reason, ReversalJournalID: pgtype.Int8{Int64: journal, Valid: true},
		}); err != nil {
			return fmt.Errorf("mark payment reversed: %w", err)
		}
		if p.InvoiceID.Valid {
			inv, err := q.GetInvoice(ctx, p.InvoiceID.Int64)
			if err != nil {
				return fmt.Errorf("reload invoice: %w", err)
			}
			if err := settleStatus(ctx, q, inv); err != nil {
				return err
			}
		}
		return inbox.NotifyFamily(ctx, q, p.StudentID, inbox.Note{
			Kind:  "payment_reversal",
			Title: "Payment reversed · " + ref,
			Body:  money(p.AmountMinor, p.Currency) + " (" + ref + ") was reversed: " + reason + ".",
			Link:  "/fees",
		})
	})
}

func (s *PostgresStore) Payment(ctx context.Context, paymentID int64) (Payment, error) {
	r, err := s.q.GetPayment(ctx, paymentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Payment{}, ErrNotFound
	}
	if err != nil {
		return Payment{}, fmt.Errorf("get payment: %w", err)
	}
	return toPayment(r), nil
}

func toPayment(r dbgen.GetPaymentRow) Payment {
	return Payment{
		ID: r.ID, School: r.SchoolID, SchoolName: r.SchoolName, Student: r.StudentID, StudentName: r.StudentName,
		Invoice: optID(r.InvoiceID), InvoiceNumber: r.InvoiceNumber, AmountMinor: r.AmountMinor, Currency: r.Currency,
		Method: r.Method, Status: r.Status, PayerPhone: r.PayerPhone, Provider: r.Provider,
		ProviderReference: r.ProviderReference.String, FailureReason: r.FailureReason, ReceiptNumber: optText(r.ReceiptNumber),
		CreatedAt: r.CreatedAt.Time, CompletedAt: optTime(r.CompletedAt),
	}
}

// SchoolPayments lists one school's payments, newest first, a page at a time.
func (s *PostgresStore) SchoolPayments(ctx context.Context, school int64, page httpx.Page) ([]Payment, int64, error) {
	count, err := s.q.CountSchoolPayments(ctx, school)
	if err != nil {
		return nil, 0, fmt.Errorf("count payments: %w", err)
	}
	rows, err := s.q.ListSchoolPayments(ctx, dbgen.ListSchoolPaymentsParams{SchoolID: school, PageLimit: page.Limit, PageOffset: page.Offset})
	if err != nil {
		return nil, 0, fmt.Errorf("list payments: %w", err)
	}
	out := make([]Payment, 0, len(rows))
	for _, r := range rows {
		out = append(out, toPayment(dbgen.GetPaymentRow(r)))
	}
	return out, count, nil
}

// RemindArrears notes each learner in arrears (and their confirmed parents) once a day at most.
func (s *PostgresStore) RemindArrears(ctx context.Context, school int64) (Reminders, error) {
	var out Reminders
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		owed, err := q.OverdueBalances(ctx, school)
		if err != nil {
			return fmt.Errorf("overdue balances: %w", err)
		}
		for _, o := range owed {
			recent, err := q.RemindedRecently(ctx, o.StudentID)
			if err != nil {
				return fmt.Errorf("reminded recently: %w", err)
			}
			if recent {
				out.Skipped++
				continue
			}
			if err := inbox.NotifyFamily(ctx, q, o.StudentID, reminderNote(o)); err != nil {
				return err
			}
			out.Reminded++
		}
		return nil
	})
	return out, err
}

func reminderNote(o dbgen.OverdueBalancesRow) inbox.Note {
	return inbox.Note{
		Kind:  "fee_reminder",
		Title: "School fees reminder",
		Body: o.SchoolName + ": " + money(o.BalanceMinor, o.Currency) + " for " + o.StudentName +
			" has been due since " + o.OldestDue.Time.Format("2 January 2006") + ". Pay the bursar, or pay in the app.",
		Link: "/fees",
	}
}

// ---- statements and reports --------------------------------------------------------------

func (s *PostgresStore) Statement(ctx context.Context, school, student int64) (Statement, error) {
	rows, err := s.q.StudentStatement(ctx, dbgen.StudentStatementParams{SchoolID: school, StudentID: pgtype.Int8{Int64: student, Valid: true}})
	if err != nil {
		return Statement{}, fmt.Errorf("statement: %w", err)
	}
	st := Statement{School: school, Student: student, Lines: make([]StatementLine, 0, len(rows))}
	for _, r := range rows {
		st.BalanceMinor += r.DebitMinor - r.CreditMinor
		st.Lines = append(st.Lines, StatementLine{
			Date: r.CreatedAt.Time, Kind: r.Kind, Reference: r.Reference, Memo: r.Memo, Currency: r.Currency,
			DebitMinor: r.DebitMinor, CreditMinor: r.CreditMinor, BalanceMinor: st.BalanceMinor,
		})
	}
	return st, nil
}

// Summary counts the term's invoices and adds what the school brought forward for the term, as Fees & Finance does,
// so a school's fee totals are the same on every page.
func (s *PostgresStore) Summary(ctx context.Context, school int64, term *int64, currency string) (Summary, error) {
	term, err := s.feesTerm(ctx, school, term)
	if err != nil {
		return Summary{}, err
	}
	own, err := s.q.SchoolFeesCurrency(ctx, school)
	if err != nil {
		return Summary{}, fmt.Errorf("the school's currency: %w", err)
	}
	own = cmp.Or(own, defaultCurrency)
	currency = cmp.Or(currency, own)
	r, err := s.q.SchoolSummary(ctx, dbgen.SchoolSummaryParams{SchoolID: school, Currency: currency, TermID: id(term)})
	if err != nil {
		return Summary{}, fmt.Errorf("summary: %w", err)
	}
	sum := Summary{School: school, Term: term, Currency: currency, BilledMinor: r.BilledMinor, CollectedMinor: r.CollectedMinor,
		OutstandingMinor: r.OutstandingMinor, PendingPayments: r.PendingPayments}
	if term == nil || currency != own {
		return sum, nil
	}
	forward, err := s.BroughtForward(ctx, school, *term)
	if err != nil {
		return Summary{}, err
	}
	sum.BilledMinor += forward["billed"]
	sum.CollectedMinor += forward["collected"]
	sum.OutstandingMinor += forward["outstanding"]
	return sum, nil
}

// feesTerm is the school's term asked for (errNoFeesTerm when it isn't the school's), or the one Fees & Finance opens
// on; nil when the school has no terms.
func (s *PostgresStore) feesTerm(ctx context.Context, school int64, term *int64) (*int64, error) {
	if term != nil {
		owner, err := s.TermSchool(ctx, *term)
		if errors.Is(err, ErrNotFound) || (err == nil && owner != school) {
			return nil, errNoFeesTerm
		}
		if err != nil {
			return nil, fmt.Errorf("load term: %w", err)
		}
		return term, nil
	}
	id, err := s.q.FeesTerm(ctx, school)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the school's current term: %w", err)
	}
	return &id, nil
}

func (s *PostgresStore) Export(ctx context.Context, school int64) ([]dbgen.JournalExportRow, error) {
	rows, err := s.q.JournalExport(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("export: %w", err)
	}
	return rows, nil
}

// ---- helpers ------------------------------------------------------------------------------

// ledgerAccounts makes sure the school has an account for each role and returns their ids by role.
func ledgerAccounts(ctx context.Context, q *dbgen.Queries, school int64) (map[string]int64, error) {
	if err := q.EnsureSchoolAccounts(ctx, school); err != nil {
		return nil, fmt.Errorf("set up accounts: %w", err)
	}
	out := map[string]int64{}
	for _, role := range []string{acctCash, acctBank, acctMobile, acctCard, acctReceivable, acctFeeIncome, acctBursary} {
		accountID, err := q.SchoolAccountByRole(ctx, dbgen.SchoolAccountByRoleParams{SchoolID: school, Role: pgtype.Text{String: role, Valid: true}})
		if err != nil {
			return nil, fmt.Errorf("find the %s account: %w", role, err)
		}
		out[role] = accountID
	}
	return out, nil
}

func post(ctx context.Context, q *dbgen.Queries, journal, account, student int64, currency string, debit, credit int64) error {
	err := q.AddEntry(ctx, dbgen.AddEntryParams{
		JournalID: journal, AccountID: account, StudentID: pgtype.Int8{Int64: student, Valid: true},
		Currency: currency, DebitMinor: debit, CreditMinor: credit,
	})
	if err != nil {
		return fmt.Errorf("post entry: %w", err)
	}
	return nil
}

// stamp is an optional moment for the database: nil leaves it to now().
func stamp(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func toFeeItem(r dbgen.FinFeeItem) FeeItem {
	item := FeeItem{ID: r.ID, School: r.SchoolID, Name: r.Name, AmountMinor: r.AmountMinor, Currency: r.Currency,
		Term: optID(r.TermID), ClassLevel: optID(r.ClassLevelID), AppliesTo: r.AppliesTo, CreatedAt: r.CreatedAt.Time}
	item.GradeGroup = optText(r.GradeGroup)
	return item
}

func textOf(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

// BroughtForward is the school's Fees & Finance figures for a term from before its records, by measure. The term
// must be the school's (errNoFeesTerm otherwise).
func (s *PostgresStore) BroughtForward(ctx context.Context, school, term int64) (map[string]int64, error) {
	if _, err := s.feesTerm(ctx, school, &term); err != nil {
		return nil, err
	}
	rows, err := s.q.BroughtForward(ctx, dbgen.BroughtForwardParams{SchoolID: school, Page: feesPage, TermID: term})
	if err != nil {
		return nil, fmt.Errorf("load brought-forward figures: %w", err)
	}
	figures := make(map[string]int64, len(rows))
	for _, r := range rows {
		figures[r.Measure] = r.Amount
	}
	return figures, nil
}

func mapItems(rows []dbgen.FinFeeItem) []FeeItem {
	out := make([]FeeItem, 0, len(rows))
	for _, r := range rows {
		out = append(out, toFeeItem(r))
	}
	return out
}

func toInvoice(r dbgen.GetInvoiceRow) Invoice {
	inv := Invoice{
		ID: r.ID, School: r.SchoolID, Student: r.StudentID, StudentName: r.StudentName, Term: optID(r.TermID),
		Class: optID(r.ClassID), Number: r.Number, Currency: r.Currency, TotalMinor: r.TotalMinor, PaidMinor: r.PaidMinor,
		CreditedMinor: r.CreditedMinor, BalanceMinor: r.TotalMinor - r.PaidMinor - r.CreditedMinor, Status: r.Status, CreatedAt: r.CreatedAt.Time, VoidedAt: optTime(r.VoidedAt),
	}
	if inv.Status == "void" {
		inv.BalanceMinor = 0
	}
	if r.DueDate.Valid {
		d := r.DueDate.Time.Format(time.DateOnly)
		inv.DueDate = &d
	}
	return inv
}

func person(userID int64) pgtype.Int8 {
	return pgtype.Int8{Int64: userID, Valid: userID != 0}
}

func id(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func optID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func optText(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

func optTime(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// InvoicePayments are an invoice's settled payments, newest first.
func (s *PostgresStore) InvoicePayments(ctx context.Context, invoice int64) ([]Payment, error) {
	rows, err := s.q.InvoicePayments(ctx, pgtype.Int8{Int64: invoice, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("invoice payments: %w", err)
	}
	out := make([]Payment, 0, len(rows))
	for _, r := range rows {
		out = append(out, toPayment(dbgen.GetPaymentRow(r)))
	}
	return out, nil
}

// StatementNames are the learner and school a printed statement names.
func (s *PostgresStore) StatementNames(ctx context.Context, school, student int64) (string, string, error) {
	r, err := s.q.StatementNames(ctx, dbgen.StatementNamesParams{StudentID: student, SchoolID: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", ErrNotFound
	}
	if err != nil {
		return "", "", fmt.Errorf("statement names: %w", err)
	}
	return r.StudentName, r.SchoolName, nil
}
