package tutoring

// Sessions booked for someone else: a parent books a tutor for their child (from a recommendation on their
// dashboard, internal/ops). The parent's wallet pays when they book; the session waits as 'requested' until
// the tutor schedules it as a live session (it becomes 'booked', and the child and parent are told when) or
// declines it (it is cancelled and the payer refunded in full).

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
}

// RequestSession books the tutor for the learner, paid now from the payer's wallet, waiting for the tutor to
// set a time. It runs in the caller's transaction (q) and returns the booking.
func RequestSession(ctx context.Context, q *dbgen.Queries, r SessionRequest) (int64, error) {
	if err := q.LockWalletOwner(ctx, r.Payer); err != nil {
		return 0, fmt.Errorf("lock wallet: %w", err)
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
	balance, err := q.WalletBalance(ctx, dbgen.WalletBalanceParams{UserID: r.Payer, Currency: t.Currency})
	if err != nil {
		return 0, fmt.Errorf("wallet balance: %w", err)
	}
	if balance < t.PriceMinor {
		return 0, Shortfall{Balance: balance, Price: t.PriceMinor}
	}
	id, err := q.CreateSessionRequest(ctx, dbgen.CreateSessionRequestParams{
		LearnerID: r.Learner, TutorID: r.Tutor, Subject: t.Subject, Minutes: t.SessionMinutes, PriceMinor: t.PriceMinor,
		Currency: t.Currency, IdempotencyKey: r.Key, PayerID: pgtype.Int8{Int64: r.Payer, Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("request session: %w", err)
	}
	if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{
		UserID: r.Payer, AmountMinor: -t.PriceMinor, Currency: t.Currency, Kind: "booking", Reference: fmt.Sprintf("TUTOR-%06d", id),
	}); err != nil {
		return 0, fmt.Errorf("charge wallet: %w", err)
	}
	b, err := q.GetBooking(ctx, id)
	if err != nil {
		return 0, fmt.Errorf("get booking: %w", err)
	}
	return id, inbox.Notify(ctx, q, r.Tutor, inbox.Note{
		Kind: "tutoring_request", Title: "Tutoring request: " + t.Subject, Link: "/",
		Body: fmt.Sprintf("%s's parent booked %d minutes with you. Set a time for the live session.", b.LearnerName, t.SessionMinutes),
	})
}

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

// Decline cancels a requested session and refunds whoever paid, in full.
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
		payer := b.PayerID
		if payer == 0 {
			payer = b.LearnerID
		}
		if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{
			UserID: payer, AmountMinor: b.PriceMinor, Currency: b.Currency, Kind: "refund", Reference: fmt.Sprintf("REFUND-%06d", id),
		}); err != nil {
			return fmt.Errorf("refund: %w", err)
		}
		if out, err = s.booking(ctx, q, id); err != nil {
			return err
		}
		return tell(ctx, q, b, inbox.Note{
			Kind: "tutoring", Title: "Tutoring not available: " + b.Subject, Link: "/",
			Body: fmt.Sprintf("%s can't take this session, so it's cancelled and the full amount is back in the wallet.", out.TutorName),
		})
	})
	return out, err
}

func bookingError(w http.ResponseWriter, err error) {
	switch {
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
