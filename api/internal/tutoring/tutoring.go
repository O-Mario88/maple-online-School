// Package tutoring is instant tutoring ("15-minute Homework Rescue"): learners see the tutors taking
// sessions now and book one that starts once it is paid, by mobile money or card (payments.go). The same
// tap twice (same Idempotency-Key) books, and charges, once.
package tutoring

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	prefix      = "/api/v1/tutoring/"
	walletPath  = "/api/v1/wallet/"
	currency    = "UGX"
	maxIdemKey  = 100
	learnerRole = "student"
)

// Tutor is a tutor taking sessions, as a learner sees them.
type Tutor struct {
	ID         int64   `json:"id"`
	Name       string  `json:"name"`
	Subject    string  `json:"subject"`
	Short      string  `json:"short"`
	Levels     string  `json:"levels"`
	PriceMinor int64   `json:"price_minor"`
	Currency   string  `json:"currency"`
	Minutes    int     `json:"minutes"`
	Rating     float64 `json:"rating"`
	Reviews    int     `json:"reviews"`
	PhotoURL   *string `json:"photo_url"`
}

// Booking is one rescue session.
type Booking struct {
	ID          int64  `json:"id"`
	Learner     int64  `json:"learner"`
	LearnerName string `json:"learner_name"`
	Tutor       int64  `json:"tutor"`
	TutorName   string `json:"tutor_name"`
	Subject     string `json:"subject"`
	// No time yet while a request waits for the tutor to schedule it.
	StartsAt   *time.Time `json:"starts_at"`
	EndsAt     *time.Time `json:"ends_at"`
	Minutes    int        `json:"minutes"`
	PriceMinor int64      `json:"price_minor"`
	Currency   string     `json:"currency"`
	Status     string     `json:"status"`
	// Kind is a rescue now, a parent's request, or a 1:1 or group place at a set time (slot, group).
	Kind string `json:"kind"`
	// MeetingLink is the tutor's room, once the place is paid for ("" before).
	MeetingLink string `json:"meeting_link"`
	// Payer is who paid when it wasn't the learner (a parent booking for their child), else 0.
	Payer int64 `json:"payer"`
}

// Entry is one wallet movement.
type Entry struct {
	ID          int64     `json:"id"`
	AmountMinor int64     `json:"amount_minor"`
	Currency    string    `json:"currency"`
	Kind        string    `json:"kind"`
	Reference   string    `json:"reference"`
	CreatedAt   time.Time `json:"created_at"`
}

// Wallet is a person's balance and latest movements.
type Wallet struct {
	BalanceMinor int64   `json:"balance_minor"`
	Currency     string  `json:"currency"`
	Entries      []Entry `json:"entries"`
}

var errNoTutor = errors.New("no such tutor")

// Photos gives people's photo links (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Store is what the handler needs from the database.
type Store interface {
	Tutors(ctx context.Context, subject string) ([]Tutor, error)
	Book(ctx context.Context, learner, tutor int64, key string, pay Pay) (Booking, bool, error)
	PayAgain(ctx context.Context, user, id int64, pay Pay) (Booking, error)
	Bookings(ctx context.Context, user int64) ([]Booking, error)
	Wallet(ctx context.Context, user int64) (Wallet, error)
	Schedule(ctx context.Context, tutor, id int64, at time.Time) (Booking, error)
	Decline(ctx context.Context, tutor, id int64) (Booking, error)
	BookTime(ctx context.Context, in TimeBooking) (Booking, bool, error)
	MyLearners(ctx context.Context, teacher int64) ([]Learner, error)
	CreateSession(ctx context.Context, teacher int64, in SessionInput) (Session, error)
	OpenSessions(ctx context.Context, learner int64, now time.Time) ([]OpenSession, error)
}

type PostgresStore struct {
	pool      *pgxpool.Pool
	q         *dbgen.Queries
	providers map[string]finance.Provider
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) Tutors(ctx context.Context, subject string) ([]Tutor, error) {
	rows, err := s.q.AvailableTutors(ctx, pgtype.Text{String: subject, Valid: subject != ""})
	if err != nil {
		return nil, fmt.Errorf("tutors: %w", err)
	}
	out := make([]Tutor, 0, len(rows))
	for _, r := range rows {
		out = append(out, Tutor{ID: r.UserID, Name: r.FullName, Subject: r.Subject, Short: r.Short, Levels: r.Levels,
			PriceMinor: r.PriceMinor, Currency: r.Currency, Minutes: int(r.SessionMinutes), Rating: math.Round(r.Rating*10) / 10, Reviews: int(r.Reviews)})
	}
	return out, nil
}

func toBooking(id, learner int64, learnerName string, tutor int64, tutorName, subject string, starts pgtype.Timestamptz, minutes int32, price int64, cur, status, kind, link string, payer int64) Booking {
	if status != statusBooked && status != statusDone {
		link = ""
	}
	b := Booking{ID: id, Learner: learner, LearnerName: learnerName, Tutor: tutor, TutorName: tutorName, Subject: subject,
		Minutes: int(minutes), PriceMinor: price, Currency: cur, Status: status, Kind: kind, MeetingLink: link, Payer: payer}
	if starts.Valid {
		at, end := starts.Time, starts.Time.Add(time.Duration(minutes)*time.Minute)
		b.StartsAt, b.EndsAt = &at, &end
	}
	return b
}

func (s *PostgresStore) booking(ctx context.Context, q *dbgen.Queries, id int64) (Booking, error) {
	r, err := q.GetBooking(ctx, id)
	if err != nil {
		return Booking{}, fmt.Errorf("get booking: %w", err)
	}
	return toBooking(r.ID, r.LearnerID, r.LearnerName, r.TutorID, r.TutorName, r.Subject, r.StartsAt, r.Minutes, r.PriceMinor, r.Currency, r.Status, r.Kind, r.MeetingLink, r.PayerID), nil
}

// Book books a session with the tutor, waiting for the learner's payment, and sends the payment to its
// provider: the session starts when the provider confirms it (Confirm). created is false when the same key
// booked before (that booking comes back, and nothing is charged again). A provider that won't start the
// payment leaves the booking payment_failed and returns ErrNoProvider or ErrChargeFailed with it.
func (s *PostgresStore) Book(ctx context.Context, learner, tutor int64, key string, pay Pay) (Booking, bool, error) {
	var id int64
	created := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		// One booking at a time per learner, so the same key twice can't book twice.
		if err := q.LockWalletOwner(ctx, learner); err != nil {
			return fmt.Errorf("lock learner: %w", err)
		}
		var err error
		if id, err = q.BookingByKey(ctx, dbgen.BookingByKeyParams{LearnerID: learner, IdempotencyKey: key}); err == nil {
			return nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("check key: %w", err)
		}
		t, err := q.GetTutor(ctx, tutor)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !t.Available) {
			return errNoTutor
		}
		if err != nil {
			return fmt.Errorf("get tutor: %w", err)
		}
		if id, err = q.CreateUnpaidBooking(ctx, dbgen.CreateUnpaidBookingParams{LearnerID: learner, TutorID: tutor, Subject: t.Subject,
			Minutes: t.SessionMinutes, PriceMinor: t.PriceMinor, Currency: t.Currency, IdempotencyKey: key, Kind: kindRescue}); err != nil {
			return fmt.Errorf("create booking: %w", err)
		}
		created = true
		return addPayment(ctx, q, id, learner, pay, t.PriceMinor, t.Currency)
	})
	if err != nil {
		return Booking{}, false, err
	}
	var chargeErr error
	if created {
		chargeErr = s.StartCharge(ctx, id)
	}
	out, err := s.booking(ctx, s.q, id)
	if err != nil {
		return Booking{}, false, err
	}
	return out, created, chargeErr
}

func (s *PostgresStore) Bookings(ctx context.Context, user int64) ([]Booking, error) {
	rows, err := s.q.MyBookings(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("bookings: %w", err)
	}
	out := make([]Booking, 0, len(rows))
	for _, r := range rows {
		out = append(out, toBooking(r.ID, r.LearnerID, r.LearnerName, r.TutorID, r.TutorName, r.Subject, r.StartsAt, r.Minutes, r.PriceMinor, r.Currency, r.Status, r.Kind, r.MeetingLink, r.PayerID))
	}
	return out, nil
}

func (s *PostgresStore) Wallet(ctx context.Context, user int64) (Wallet, error) {
	balance, err := s.q.WalletBalance(ctx, dbgen.WalletBalanceParams{UserID: user, Currency: currency})
	if err != nil {
		return Wallet{}, fmt.Errorf("wallet balance: %w", err)
	}
	rows, err := s.q.WalletEntries(ctx, user)
	if err != nil {
		return Wallet{}, fmt.Errorf("wallet entries: %w", err)
	}
	out := Wallet{BalanceMinor: balance, Currency: currency, Entries: make([]Entry, 0, len(rows))}
	for _, r := range rows {
		out.Entries = append(out.Entries, Entry{ID: r.ID, AmountMinor: r.AmountMinor, Currency: r.Currency, Kind: r.Kind, Reference: r.Reference, CreatedAt: r.CreatedAt.Time})
	}
	return out, nil
}

// Handler serves tutors, bookings and the wallet.
type Handler struct {
	store       Store
	photos      Photos
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, photos Photos, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, photos: photos, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix+"tutors/", h.tutors)
		r.Get(prefix+"bookings/", h.bookings)
		r.Post(prefix+"bookings/", h.book)
		r.Post(prefix+"times/", h.bookTime)
		r.Get(prefix+"sessions/learners/", h.myLearners)
		r.Get(prefix+"sessions/", h.openSessions)
		r.Post(prefix+"sessions/", h.createSession)
		r.Post(prefix+"bookings/{id}/schedule/", h.schedule)
		r.Post(prefix+"bookings/{id}/decline/", h.decline)
		r.Post(prefix+"bookings/{id}/pay/", h.payAgain)
		r.Get(walletPath, h.wallet)
	})
}

func (h *Handler) tutors(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Tutors(r.Context(), strings.TrimSpace(r.URL.Query().Get("subject")))
	if err != nil {
		serverError(w, err)
		return
	}
	ids := make([]int64, 0, len(list))
	for _, t := range list {
		ids = append(ids, t.ID)
	}
	links, err := h.photos.Links(r.Context(), ids)
	if err != nil {
		serverError(w, err)
		return
	}
	for i := range list {
		if link, ok := links[list[i].ID]; ok {
			list[i].PhotoURL = &link
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func (h *Handler) book(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" || len(key) > maxIdemKey {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send an Idempotency-Key header so a second tap can't book twice.")
		return
	}
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Homework Rescue is for learners.")
		return
	}
	var in struct {
		Tutor int64 `json:"tutor"`
		Pay
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Tutor <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the tutor to book.")
		return
	}
	pay, err := in.Pay.Clean()
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	b, created, err := h.store.Book(r.Context(), user.ID, in.Tutor, key, pay)
	switch {
	case errors.Is(err, errNoTutor):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That tutor isn't taking sessions right now.")
	case paymentError(w, err):
	case created:
		// Accepted: the session is booked once the payment is approved on the payer's phone.
		httpx.WriteJSON(w, http.StatusAccepted, b)
	default:
		httpx.WriteJSON(w, http.StatusOK, b)
	}
}

// paymentError writes the answer for a payment that couldn't start, or any other error; false when err is nil.
func paymentError(w http.ResponseWriter, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, ErrNoProvider), errors.Is(err, ErrChargeFailed):
		httpx.WriteError(w, http.StatusBadGateway, "provider_failed", "The payment couldn't be started. Try again, or choose another way to pay.")
	case errors.Is(err, errPaymentWaits):
		httpx.WriteError(w, http.StatusConflict, "payment_waiting", "A payment for this session is already waiting. Approve it on your phone.")
	case errors.Is(err, errNotPayable):
		httpx.WriteError(w, http.StatusConflict, "not_payable", "This session isn't waiting for a payment.")
	case errors.Is(err, errNotTutors):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	default:
		serverError(w, err)
	}
	return true
}

func (h *Handler) payAgain(w http.ResponseWriter, r *http.Request) {
	var in Pay
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send how to pay.")
		return
	}
	pay, err := in.Clean()
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	b, err := h.store.PayAgain(r.Context(), identity.UserFrom(r.Context()).ID, bookingID(r), pay)
	if !paymentError(w, err) {
		httpx.WriteJSON(w, http.StatusAccepted, b)
	}
}

func (h *Handler) bookings(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Bookings(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func (h *Handler) wallet(w http.ResponseWriter, r *http.Request) {
	wallet, err := h.store.Wallet(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, wallet)
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("tutoring", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
