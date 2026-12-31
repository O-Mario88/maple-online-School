package tutoring

// Tutoring is paid directly, by mobile money or card, when it is booked (Edwin's decision of 10 Dec 2026, platform
// audit P10): Maple doesn't hold customers' money for spending with teachers, so no tutoring passes through a
// wallet. A booking waits as awaiting_payment until the provider's signed confirmation arrives (finance hands
// tutoring's references to Confirm). A rescue then starts; a parent's request waits for the tutor's time. A
// refused payment leaves the booking payment_failed, and whoever pays for it may pay again. A paid session that is
// cancelled is refunded to the number that paid.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	statusAwaitingPayment = "awaiting_payment"
	statusPaymentFailed   = "payment_failed"
	statusRequested       = "requested"
	statusInvited         = "invited"
	statusBooked          = "booked"
	statusDone            = "done"
	kindRescue            = "rescue"
	kindRequest           = "request"
	methodCard            = "card"
	refundDue             = "refund_due"
	refunded              = "refunded"
	maxReason             = 200
)

var (
	phonePattern = regexp.MustCompile(`^\+?[0-9]{9,15}$`)
	methods      = map[string]bool{"mtn_momo": true, "airtel_money": true, methodCard: true}

	// ErrNoProvider is a payment method no provider collects here.
	ErrNoProvider = errors.New("no provider for this payment method")
	// ErrChargeFailed is a provider that wouldn't start the payment.
	ErrChargeFailed  = errors.New("the provider didn't start the payment")
	errPaymentWaits  = errors.New("a payment is already waiting")
	errNotPayable    = errors.New("this booking isn't waiting for a payment")
	errInvalidPaying = errors.New("invalid payment details")
)

// Pay is how a booking is paid: mtn_momo, airtel_money or card, and the mobile money number that pays.
type Pay struct {
	Method string `json:"method"`
	Phone  string `json:"phone"`
}

// InvalidPay says what is wrong with the payment details.
type InvalidPay struct{ Detail string }

func (e InvalidPay) Error() string   { return e.Detail }
func (e InvalidPay) Is(t error) bool { return t == errInvalidPaying }

// Clean checks the payment details and returns them tidied: the method lower case, the number without spaces.
func (p Pay) Clean() (Pay, error) {
	out := Pay{Method: strings.ToLower(strings.TrimSpace(p.Method)), Phone: strings.ReplaceAll(strings.TrimSpace(p.Phone), " ", "")}
	switch {
	case !methods[out.Method]:
		return out, InvalidPay{"Choose MTN Mobile Money, Airtel Money or a card."}
	case out.Method != methodCard && !phonePattern.MatchString(out.Phone):
		return out, InvalidPay{"Enter the mobile money number that pays, for example +256772000111."}
	}
	return out, nil
}

// PostgresStore settles tutoring payments from finance's webhook.
var _ finance.Confirmer = (*PostgresStore)(nil)

// WithProviders sets who collects each payment method (finance's providers).
func (s *PostgresStore) WithProviders(p map[string]finance.Provider) *PostgresStore {
	s.providers = p
	return s
}

// addPayment records an attempt to pay for a booking, not yet sent to the provider.
func addPayment(ctx context.Context, q *dbgen.Queries, booking, payer int64, pay Pay, amount int64, cur string) error {
	if _, err := q.AddTutoringPayment(ctx, dbgen.AddTutoringPaymentParams{BookingID: booking, PayerID: payer, Method: pay.Method,
		Phone: pay.Phone, AmountMinor: amount, Currency: cur}); err != nil {
		return fmt.Errorf("add payment: %w", err)
	}
	return nil
}

// StartCharge sends a booking's waiting payment to its provider. A booking whose payment has already gone to the
// provider is left alone, so calling it twice charges once. If the provider won't start it, the attempt fails and
// the booking is left payment_failed.
func (s *PostgresStore) StartCharge(ctx context.Context, booking int64) error {
	var outcome error
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		p, err := q.WaitingTutoringPayment(ctx, booking)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("waiting payment: %w", err)
		}
		provider, ok := s.providers[p.Method]
		if !ok {
			outcome = ErrNoProvider
			return failAttempt(ctx, q, p.ID, "This payment method isn't connected yet.")
		}
		ref, err := provider.Charge(ctx, finance.Charge{PaymentID: p.ID, AmountMinor: p.AmountMinor, Currency: p.Currency, Phone: p.Phone, Method: p.Method})
		if err != nil {
			slog.Warn("tutoring: charge", "payment", p.ID, "err", err)
			outcome = ErrChargeFailed
			return failAttempt(ctx, q, p.ID, "The provider couldn't start the payment.")
		}
		return q.SetTutoringPaymentReference(ctx, dbgen.SetTutoringPaymentReferenceParams{ID: p.ID, Provider: provider.Name(),
			ProviderReference: pgtype.Text{String: ref, Valid: true}})
	})
	if err != nil {
		return err
	}
	return outcome
}

// failAttempt fails a payment attempt and leaves its booking waiting to be paid again.
func failAttempt(ctx context.Context, q *dbgen.Queries, payment int64, reason string) error {
	booking, err := q.FailTutoringPayment(ctx, dbgen.FailTutoringPaymentParams{ID: payment, FailureReason: reason})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("fail payment: %w", err)
	}
	b, err := q.LockBooking(ctx, booking)
	if err != nil {
		return fmt.Errorf("lock booking: %w", err)
	}
	if b.Status != statusAwaitingPayment {
		return nil
	}
	return q.SetBookingStatus(ctx, dbgen.SetBookingStatusParams{ID: booking, Status: statusPaymentFailed})
}

// Confirm settles a provider's signed confirmation of a tutoring payment (a finance.Confirmer). It answers
// finance.ErrNotFound for a reference that isn't tutoring's, and changes nothing for one already settled.
func (s *PostgresStore) Confirm(ctx context.Context, provider, ref string, ok bool, amount int64, cur, reason string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		p, err := q.TutoringPaymentByReference(ctx, dbgen.TutoringPaymentByReferenceParams{Provider: provider,
			ProviderReference: pgtype.Text{String: ref, Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) {
			return finance.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("payment: %w", err)
		}
		if p.Status != "pending" {
			return nil
		}
		if !ok {
			return s.refused(ctx, q, p, reason)
		}
		if amount != p.AmountMinor || !strings.EqualFold(cur, p.Currency) {
			return finance.ErrMismatch
		}
		if err := s.paid(ctx, q, p); err != nil {
			return err
		}
		if !strings.EqualFold(p.Currency, ledgerCurrency) {
			return nil
		}
		return postPaid(ctx, tx, tutoringMoney{payment: p.ID, booking: p.BookingID, method: p.Method, gross: p.AmountMinor, settled: time.Now()})
	})
}

func (s *PostgresStore) refused(ctx context.Context, q *dbgen.Queries, p dbgen.TutoringPaymentByReferenceRow, reason string) error {
	if reason = strings.TrimSpace(reason); reason == "" {
		reason = "The payment was declined."
	}
	if len(reason) > maxReason {
		reason = reason[:maxReason]
	}
	if err := failAttempt(ctx, q, p.ID, reason); err != nil {
		return err
	}
	b, err := s.booking(ctx, q, p.BookingID)
	if err != nil {
		return err
	}
	return inbox.Notify(ctx, q, p.PayerID, inbox.Note{Kind: "payment", Title: "Payment not completed: " + b.Subject, Link: "/learn/live",
		Body: fmt.Sprintf("Your payment for %s's session with %s didn't go through (%s). You can pay again.", b.LearnerName, b.TutorName, reason)})
}

// paid marks a payment received: a rescue starts now, a parent's request waits for the tutor to set a time, and
// the tutor hears about it. A booking cancelled while its payment was waiting is owed a refund instead.
func (s *PostgresStore) paid(ctx context.Context, q *dbgen.Queries, p dbgen.TutoringPaymentByReferenceRow) error {
	if err := q.SucceedTutoringPayment(ctx, p.ID); err != nil {
		return fmt.Errorf("settle payment: %w", err)
	}
	b, err := q.LockBooking(ctx, p.BookingID)
	if err != nil {
		return fmt.Errorf("lock booking: %w", err)
	}
	if b.Status != statusAwaitingPayment && b.Status != statusPaymentFailed {
		return q.SetTutoringRefund(ctx, dbgen.SetTutoringRefundParams{ID: p.ID, RefundStatus: refundDue})
	}
	if b.Kind == kindSlot || b.Kind == kindGroup {
		return s.bookedAtTime(ctx, q, b)
	}
	if b.Kind == kindRescue {
		if err := q.StartPaidRescue(ctx, dbgen.StartPaidRescueParams{ID: b.ID, StartsAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}}); err != nil {
			return fmt.Errorf("start rescue: %w", err)
		}
		out, err := s.booking(ctx, q, b.ID)
		if err != nil {
			return err
		}
		return inbox.Notify(ctx, q, b.TutorID, inbox.Note{Kind: "tutoring", Title: "Homework Rescue now: " + b.Subject,
			Body: out.LearnerName + " booked " + fmt.Sprint(b.Minutes) + " minutes with you, starting now. Open your room.", Link: "/teach-live"})
	}
	if err := q.SetBookingStatus(ctx, dbgen.SetBookingStatusParams{ID: b.ID, Status: statusRequested}); err != nil {
		return fmt.Errorf("request: %w", err)
	}
	out, err := s.booking(ctx, q, b.ID)
	if err != nil {
		return err
	}
	return inbox.Notify(ctx, q, b.TutorID, inbox.Note{Kind: "tutoring_request", Title: "Tutoring request: " + b.Subject, Link: "/",
		Body: fmt.Sprintf("%s's parent booked %d minutes with you. Set a time for the live session.", out.LearnerName, b.Minutes)})
}

// PayAgain starts a new payment for a booking whose last payment failed. Only whoever pays for it may.
func (s *PostgresStore) PayAgain(ctx context.Context, user, id int64, pay Pay) (Booking, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		b, err := q.LockBooking(ctx, id)
		payer := b.PayerID
		if payer == 0 {
			payer = b.LearnerID
		}
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && payer != user) {
			return errNotTutors
		}
		if err != nil {
			return fmt.Errorf("lock booking: %w", err)
		}
		switch b.Status {
		case statusAwaitingPayment:
			return errPaymentWaits
		case statusPaymentFailed, statusInvited:
		default:
			return errNotPayable
		}
		if err := addPayment(ctx, q, id, payer, pay, b.PriceMinor, b.Currency); err != nil {
			return err
		}
		return q.SetBookingStatus(ctx, dbgen.SetBookingStatusParams{ID: id, Status: statusAwaitingPayment})
	})
	if err != nil {
		return Booking{}, err
	}
	chargeErr := s.StartCharge(ctx, id)
	b, err := s.booking(ctx, s.q, id)
	if err != nil {
		return Booking{}, err
	}
	return b, chargeErr
}

// refund sends a cancelled booking's payment back to the number that paid. If the provider can't, the payment
// stays refund_due for Maple's finance team.
func (s *PostgresStore) refund(ctx context.Context, booking int64) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		p, err := q.PaidTutoringPayment(ctx, booking)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("paid payment: %w", err)
		}
		if p.RefundStatus != refundDue {
			return nil
		}
		var refunder finance.Refunder
		for _, provider := range s.providers {
			if r, ok := provider.(finance.Refunder); ok && provider.Name() == p.Provider {
				refunder = r
				break
			}
		}
		if refunder == nil {
			slog.Warn("tutoring: refund due, provider can't refund", "payment", p.ID)
			return nil
		}
		ref, err := refunder.Refund(ctx, p.ProviderReference, p.AmountMinor, p.Currency)
		if err != nil {
			slog.Warn("tutoring: refund failed, still due", "payment", p.ID, "err", err)
			return nil
		}
		if err := q.SetTutoringRefund(ctx, dbgen.SetTutoringRefundParams{ID: p.ID, RefundStatus: refunded, RefundReference: ref}); err != nil {
			return err
		}
		if !strings.EqualFold(p.Currency, ledgerCurrency) {
			return nil
		}
		// The provider has already sent the money back, so the refund's status must stand even if the ledger can't
		// take the entry; the entry is tried in a savepoint and a failure is left for reconciliation to find.
		m := tutoringMoney{payment: p.ID, booking: booking, method: p.Method, gross: p.AmountMinor, settled: p.SettledAt.Time}
		if err := pgx.BeginFunc(ctx, tx, func(sp pgx.Tx) error { return postRefunded(ctx, sp, m, time.Now()) }); err != nil {
			slog.Error("tutoring: refund not posted to the ledger", "payment", p.ID, "err", err)
		}
		return nil
	})
	if err != nil {
		slog.Error("tutoring: refund", "booking", booking, "err", err)
	}
}
