// Package tutoring is instant tutoring ("15-minute Homework Rescue"): learners see the tutors taking
// sessions now and book one that starts at once, paid from their Maple wallet. A booking checks the
// balance and spends it in one step, and the same tap twice (same Idempotency-Key) books once.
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

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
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
	StartsAt    *time.Time `json:"starts_at"`
	EndsAt      *time.Time `json:"ends_at"`
	Minutes     int        `json:"minutes"`
	PriceMinor  int64      `json:"price_minor"`
	Currency    string     `json:"currency"`
	Status      string     `json:"status"`
	MeetingLink string     `json:"meeting_link"`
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

var (
	errNoTutor = errors.New("no such tutor")
	// errShort carries the balance and price when the wallet can't pay.
	errShort = errors.New("wallet short")
)

// Shortfall is a wallet that can't pay: its balance and the price.
type Shortfall struct{ Balance, Price int64 }

func (s Shortfall) Error() string   { return errShort.Error() }
func (s Shortfall) Is(t error) bool { return t == errShort }

// Photos gives people's photo links (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Store is what the handler needs from the database.
type Store interface {
	Tutors(ctx context.Context, subject string) ([]Tutor, error)
	Book(ctx context.Context, learner, tutor int64, key string, now time.Time) (Booking, bool, error)
	Bookings(ctx context.Context, user int64) ([]Booking, error)
	Wallet(ctx context.Context, user int64) (Wallet, error)
	Schedule(ctx context.Context, tutor, id int64, at time.Time) (Booking, error)
	Decline(ctx context.Context, tutor, id int64) (Booking, error)
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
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

func toBooking(id, learner int64, learnerName string, tutor int64, tutorName, subject string, starts pgtype.Timestamptz, minutes int32, price int64, cur, status, link string, payer int64) Booking {
	b := Booking{ID: id, Learner: learner, LearnerName: learnerName, Tutor: tutor, TutorName: tutorName, Subject: subject,
		Minutes: int(minutes), PriceMinor: price, Currency: cur, Status: status, MeetingLink: link, Payer: payer}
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
	return toBooking(r.ID, r.LearnerID, r.LearnerName, r.TutorID, r.TutorName, r.Subject, r.StartsAt, r.Minutes, r.PriceMinor, r.Currency, r.Status, r.MeetingLink, r.PayerID), nil
}

// Book books a session with the tutor starting now, paid from the learner's wallet. created is false
// when the same key booked before (that booking comes back, and nothing is charged again).
func (s *PostgresStore) Book(ctx context.Context, learner, tutor int64, key string, now time.Time) (Booking, bool, error) {
	var out Booking
	created := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockWalletOwner(ctx, learner); err != nil {
			return fmt.Errorf("lock wallet: %w", err)
		}
		if id, err := q.BookingByKey(ctx, dbgen.BookingByKeyParams{LearnerID: learner, IdempotencyKey: key}); err == nil {
			out, err = s.booking(ctx, q, id)
			return err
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
		balance, err := q.WalletBalance(ctx, dbgen.WalletBalanceParams{UserID: learner, Currency: t.Currency})
		if err != nil {
			return fmt.Errorf("wallet balance: %w", err)
		}
		if balance < t.PriceMinor {
			return Shortfall{Balance: balance, Price: t.PriceMinor}
		}
		id, err := q.CreateBooking(ctx, dbgen.CreateBookingParams{LearnerID: learner, TutorID: tutor, Subject: t.Subject,
			StartsAt: pgtype.Timestamptz{Time: now, Valid: true}, Minutes: t.SessionMinutes, PriceMinor: t.PriceMinor, Currency: t.Currency, IdempotencyKey: key})
		if err != nil {
			return fmt.Errorf("create booking: %w", err)
		}
		ref := fmt.Sprintf("RESCUE-%06d", id)
		if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{UserID: learner, AmountMinor: -t.PriceMinor, Currency: t.Currency, Kind: "booking", Reference: ref}); err != nil {
			return fmt.Errorf("charge wallet: %w", err)
		}
		if out, err = s.booking(ctx, q, id); err != nil {
			return err
		}
		created = true
		return inbox.Notify(ctx, q, tutor, inbox.Note{Kind: "tutoring", Title: "Homework Rescue now: " + t.Subject,
			Body: out.LearnerName + " booked " + fmt.Sprint(t.SessionMinutes) + " minutes with you, starting now. Open your room.", Link: "/teach"})
	})
	return out, created, err
}

func (s *PostgresStore) Bookings(ctx context.Context, user int64) ([]Booking, error) {
	rows, err := s.q.MyBookings(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("bookings: %w", err)
	}
	out := make([]Booking, 0, len(rows))
	for _, r := range rows {
		out = append(out, toBooking(r.ID, r.LearnerID, r.LearnerName, r.TutorID, r.TutorName, r.Subject, r.StartsAt, r.Minutes, r.PriceMinor, r.Currency, r.Status, r.MeetingLink, r.PayerID))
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
		r.Post(prefix+"bookings/{id}/schedule/", h.schedule)
		r.Post(prefix+"bookings/{id}/decline/", h.decline)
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
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Tutor <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the tutor to book.")
		return
	}
	b, created, err := h.store.Book(r.Context(), user.ID, in.Tutor, key, time.Now())
	var short Shortfall
	switch {
	case errors.Is(err, errNoTutor):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That tutor isn't taking sessions right now.")
	case errors.As(err, &short):
		httpx.WriteError(w, http.StatusPaymentRequired, "wallet_short",
			fmt.Sprintf("Your wallet has UGX %d and this session costs UGX %d. Top up your wallet to book.", short.Balance, short.Price))
	case err != nil:
		serverError(w, err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, b)
	default:
		httpx.WriteJSON(w, http.StatusOK, b)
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
