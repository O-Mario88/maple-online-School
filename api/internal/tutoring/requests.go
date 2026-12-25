package tutoring

// Sessions booked for someone else: a parent books a tutor for their child (from a recommendation on their
// dashboard, internal/ops). The parent pays by mobile money or card when they book (payments.go); once the
// payment is confirmed the session waits as 'requested' until the tutor schedules it as a live session (it
// becomes 'booked', and the child and parent are told when) or declines it (it is cancelled and the payment
// refunded in full to the number that paid).

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	// ErrNoTutor is a tutor who doesn't exist or isn't taking sessions.
	ErrNoTutor = errNoTutor
	// errNotTutors is a booking that isn't the viewer's to schedule (or doesn't exist).
	errNotTutors = errors.New("not your booking")
	// errNotRequested is a booking already scheduled, done or cancelled.
	errNotRequested = errors.New("not waiting for a time")
)

// kampala is how times are written in notes: Maple's schools are in East Africa (UTC+3, no daylight saving).
var kampala = time.FixedZone("EAT", 3*60*60)

// SessionRequest is a session someone pays for on a learner's behalf.
type SessionRequest struct {
	Payer, Learner, Tutor int64
	Key                   string // the same key books once
	Pay                   Pay    // how the payer pays (checked with Pay.Clean)
}

// RequestSession books the tutor for the learner, waiting for the payer's payment. It runs in the caller's
// transaction (q) and returns the booking; once that commits, the caller sends the payment to its provider
// with StartCharge. The tutor is asked for a time when the payment is confirmed.
func RequestSession(ctx context.Context, q *dbgen.Queries, r SessionRequest) (int64, error) {
	pay, err := r.Pay.Clean()
	if err != nil {
		return 0, err
	}
	if err := q.LockWalletOwner(ctx, r.Payer); err != nil {
		return 0, fmt.Errorf("lock payer: %w", err)
	}
	if id, err := q.BookingByKey(ctx, dbgen.BookingByKeyParams{LearnerID: r.Learner, IdempotencyKey: r.Key}); err == nil {
		return id, nil
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("check key: %w", err)
	}
	t, err := q.GetTutor(ctx, r.Tutor)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !t.Available) {
		return 0, errNoTutor
	}
	if err != nil {
		return 0, fmt.Errorf("get tutor: %w", err)
	}
	id, err := q.CreateUnpaidBooking(ctx, dbgen.CreateUnpaidBookingParams{
		LearnerID: r.Learner, TutorID: r.Tutor, Subject: t.Subject, Minutes: t.SessionMinutes, PriceMinor: t.PriceMinor,
		Currency: t.Currency, IdempotencyKey: r.Key, PayerID: pgtype.Int8{Int64: r.Payer, Valid: true}, Kind: kindRequest,
	})
	if err != nil {
		return 0, fmt.Errorf("request session: %w", err)
	}
	return id, addPayment(ctx, q, id, r.Payer, pay, t.PriceMinor, t.Currency)
}

// IsInvalidPay is payment details RequestSession refused; its message says what to fix.
func IsInvalidPay(err error) bool { return errors.Is(err, errInvalidPaying) }

// tell lets the learner and the payer (if someone else paid) know what happened to a session.
func tell(ctx context.Context, q *dbgen.Queries, b dbgen.LockBookingRow, note inbox.Note) error {
	if err := inbox.Notify(ctx, q, b.LearnerID, note); err != nil {
		return err
	}
	if b.PayerID != 0 && b.PayerID != b.LearnerID {
		return inbox.Notify(ctx, q, b.PayerID, note)
	}
	return nil
}

// tutorsRequest locks a booking the tutor may act on: theirs and still waiting for a time.
func tutorsRequest(ctx context.Context, q *dbgen.Queries, tutor, id int64) (dbgen.LockBookingRow, error) {
	b, err := q.LockBooking(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && b.TutorID != tutor) {
		return b, errNotTutors
	}
	if err != nil {
		return b, fmt.Errorf("lock booking: %w", err)
	}
	if b.Status != "requested" {
		return b, errNotRequested
	}
	return b, nil
}

// Schedule sets the time of a requested session and tells the learner and the payer.
func (s *PostgresStore) Schedule(ctx context.Context, tutor, id int64, at time.Time) (Booking, error) {
	var out Booking
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		b, err := tutorsRequest(ctx, q, tutor, id)
		if err != nil {
			return err
		}
		// The tutor's own hours stay free of clashes, as when they create a session.
		busy, err := clashes(ctx, tx, tutor, at, at.Add(time.Duration(b.Minutes)*time.Minute))
		if err != nil {
			return err
		}
		if busy {
			return errClash
		}
		if err := q.ScheduleBooking(ctx, dbgen.ScheduleBookingParams{ID: id, StartsAt: pgtype.Timestamptz{Time: at, Valid: true}}); err != nil {
			return fmt.Errorf("schedule: %w", err)
		}
		if out, err = s.booking(ctx, q, id); err != nil {
			return err
		}
		return tell(ctx, q, b, inbox.Note{
			Kind: "tutoring", Title: "Tutoring booked: " + b.Subject, Link: "/learn/live",
			Body: fmt.Sprintf("%s will teach %s on %s for %d minutes. Join from Live Classes.",
				out.TutorName, out.LearnerName, at.In(kampala).Format("Mon 2 Jan at 15:04"), out.Minutes),
		})
	})
	return out, err
}

// Decline cancels a requested session and refunds whoever paid, in full, the way they paid: to the number that
// paid, or to the wallet for a session paid from it before tutoring was paid directly.
func (s *PostgresStore) Decline(ctx context.Context, tutor, id int64) (Booking, error) {
	var out Booking
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		b, err := tutorsRequest(ctx, q, tutor, id)
		if err != nil {
			return err
		}
		if err := q.CancelBooking(ctx, id); err != nil {
			return fmt.Errorf("cancel: %w", err)
		}
		back := "the full amount is being refunded to the number that paid"
		paid, err := q.PaidTutoringPayment(ctx, id)
		switch {
		case err == nil:
			if err := q.SetTutoringRefund(ctx, dbgen.SetTutoringRefundParams{ID: paid.ID, RefundStatus: refundDue}); err != nil {
				return fmt.Errorf("refund due: %w", err)
			}
		case errors.Is(err, pgx.ErrNoRows):
			if err := walletRefund(ctx, q, b); err != nil {
				return err
			}
			back = "the full amount is back in the wallet"
		default:
			return fmt.Errorf("payment: %w", err)
		}
		if out, err = s.booking(ctx, q, id); err != nil {
			return err
		}
		return tell(ctx, q, b, inbox.Note{
			Kind: "tutoring", Title: "Tutoring not available: " + b.Subject, Link: "/",
			Body: fmt.Sprintf("%s can't take this session, so it's cancelled and %s.", out.TutorName, back),
		})
	})
	if err == nil {
		s.refund(ctx, id)
	}
	return out, err
}

// walletRefund returns a session paid from the wallet (before tutoring was paid directly) to the wallet.
func walletRefund(ctx context.Context, q *dbgen.Queries, b dbgen.LockBookingRow) error {
	payer := b.PayerID
	if payer == 0 {
		payer = b.LearnerID
	}
	if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{
		UserID: payer, AmountMinor: b.PriceMinor, Currency: b.Currency, Kind: "refund", Reference: fmt.Sprintf("REFUND-%06d", b.ID),
	}); err != nil {
		return fmt.Errorf("refund: %w", err)
	}
	return nil
}

func bookingError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errClash):
		httpx.WriteError(w, http.StatusConflict, "collision", "That time clashes with something in your calendar. Pick a free slot.")
	case errors.Is(err, errNotTutors):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case errors.Is(err, errNotRequested):
		httpx.WriteError(w, http.StatusConflict, "not_requested", "This session already has a time, or was cancelled.")
	default:
		serverError(w, err)
	}
}

func bookingID(r *http.Request) int64 {
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id
}

func (h *Handler) schedule(w http.ResponseWriter, r *http.Request) {
	var in struct {
		StartsAt time.Time `json:"starts_at"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.StartsAt.IsZero() {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the day and time of the session.")
		return
	}
	if !in.StartsAt.After(time.Now()) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a time that hasn't passed.")
		return
	}
	b, err := h.store.Schedule(r.Context(), identity.UserFrom(r.Context()).ID, bookingID(r), in.StartsAt)
	if err != nil {
		bookingError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, b)
}

func (h *Handler) decline(w http.ResponseWriter, r *http.Request) {
	b, err := h.store.Decline(r.Context(), identity.UserFrom(r.Context()).ID, bookingID(r))
	if err != nil {
		bookingError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, b)
}
