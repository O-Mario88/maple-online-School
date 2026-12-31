// Package bootcamps is Maple's short courses of live sessions: learners browse and enrol (paid from
// their wallet when the bootcamp has a price), see their sessions on the Classes hub, join each one in
// its meeting room and watch the replay after. Progress counts the sessions held so far.
package bootcamps

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	prefix      = "/api/v1/bootcamps/"
	learnerRole = "student"
	parentRole  = "parent"
	// A session's room opens this long before it starts.
	joinEarly = 10 * time.Minute
	// The longest range of days the schedule returns at once.
	maxRangeDays = 62
)

var kampala = schoolday.Zone

// Bootcamp is one bootcamp with its schedule and the learner's place in it.
type Bootcamp struct {
	ID          int64  `json:"id"`
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Subject     string `json:"subject"`
	HostName    string `json:"host_name"`
	Certificate bool   `json:"certificate"`
	PriceMinor  int64  `json:"price_minor"`
	Currency    string `json:"currency"`
	StartsOn    string `json:"starts_on"`
	EndsOn      string `json:"ends_on"`
	Total       int    `json:"total"`
	Done        int    `json:"done"`
	Status      string `json:"status"`
	Enrolled    bool   `json:"enrolled"`
}

// Session is one live session of a learner's bootcamp.
type Session struct {
	ID            int64  `json:"id"`
	Bootcamp      int64  `json:"bootcamp"`
	BootcampTitle string `json:"bootcamp_title"`
	Subject       string `json:"subject"`
	Position      int    `json:"position"`
	Title         string `json:"title"`
	Short         string `json:"short"`
	// Detail is the line under the session's name, such as "S3 CBC Double Period (80 min)"; empty for the default.
	Detail    string    `json:"detail"`
	HostName  string    `json:"host_name"`
	StartsAt  time.Time `json:"starts_at"`
	EndsAt    time.Time `json:"ends_at"`
	Attended  bool      `json:"attended"`
	ReplayURL *string   `json:"replay_url"`
}

var (
	errNotFound = errors.New("not found")
	errNotOpen  = errors.New("not open yet")
	errEnded    = errors.New("ended")
	errFull     = errors.New("fully booked")
	errNotChild = errors.New("not the parent's child")
)

type shortfall struct{ balance, price int64 }

func (s shortfall) Error() string { return "wallet short" }

// Store is what the handler needs from the database.
type Store interface {
	Bootcamps(ctx context.Context, learner int64, mine bool, now time.Time) ([]Bootcamp, error)
	// Enrol puts learner on the bootcamp, paid with payer's Study Credits: the learner's own, or a linked parent's.
	Enrol(ctx context.Context, payer, learner, bootcamp int64) (bool, error)
	Sessions(ctx context.Context, learner int64, from, to time.Time) ([]Session, error)
	Join(ctx context.Context, learner, session int64, now time.Time) (string, error)
	Page(ctx context.Context, slug string, now time.Time) (BootcampPage, error)
	Next(ctx context.Context, now time.Time) (string, error)
	Saved(ctx context.Context, user int64) ([]int64, error)
	Save(ctx context.Context, user, bootcamp int64) error
	Unsave(ctx context.Context, user, bootcamp int64) error
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func at(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func statusOf(first, last, now time.Time) string {
	switch {
	case now.Before(first):
		return "upcoming"
	case !now.Before(last):
		return "completed"
	default:
		return "ongoing"
	}
}

func (s *PostgresStore) Bootcamps(ctx context.Context, learner int64, mine bool, now time.Time) ([]Bootcamp, error) {
	rows, err := s.q.Bootcamps(ctx, dbgen.BootcampsParams{Now: at(now), Learner: learner, Mine: mine})
	if err != nil {
		return nil, fmt.Errorf("bootcamps: %w", err)
	}
	out := make([]Bootcamp, 0, len(rows))
	for _, r := range rows {
		first, last := r.FirstStart.Time, r.LastEnd.Time
		out = append(out, Bootcamp{ID: r.ID, Slug: r.Slug, Title: r.Title, Subject: r.Subject, HostName: r.HostName, Certificate: r.Certificate,
			PriceMinor: r.PriceMinor, Currency: r.Currency, StartsOn: first.In(kampala).Format(time.DateOnly), EndsOn: last.In(kampala).Format(time.DateOnly),
			Total: int(r.Total), Done: int(r.Done), Status: statusOf(first, last, now), Enrolled: r.Enrolled})
	}
	return out, nil
}

// Enrol puts the learner on the bootcamp. One with a price is paid with the payer's Study Credits (Edwin, 10 Dec
// 2026: parents and learners pay for bootcamps with them), which Maple earns at once as B2C revenue
// (docs/maple-wallet-ledger-spec.md, flow 2). A parent pays only for a child whose link they have approved.
// created is false when the learner was already enrolled, and nothing is charged again.
func (s *PostgresStore) Enrol(ctx context.Context, payer, learner, bootcamp int64) (bool, error) {
	created := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if payer != learner {
			var linked bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
				JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
				JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
				WHERE pp.user_id = $1 AND sp.user_id = $2 AND l.consent_status = 'approved')`, payer, learner).Scan(&linked); err != nil {
				return fmt.Errorf("check the parent's link: %w", err)
			}
			if !linked {
				return errNotChild
			}
		}
		b, err := q.GetBootcampForEnrol(ctx, bootcamp)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("get bootcamp: %w", err)
		}
		already, err := q.IsEnrolled(ctx, dbgen.IsEnrolledParams{BootcampID: bootcamp, LearnerID: learner})
		if err != nil {
			return fmt.Errorf("check enrolment: %w", err)
		}
		if already {
			return nil
		}
		seats, err := q.LockBootcampSeats(ctx, bootcamp)
		if err != nil {
			return fmt.Errorf("lock seats: %w", err)
		}
		if seats.Capacity > 0 && seats.Booked >= seats.Capacity {
			return errFull
		}
		if b.PriceMinor > 0 {
			if err := charge(ctx, tx, payer, learner, b); err != nil {
				return err
			}
		}
		if err := q.Enrol(ctx, dbgen.EnrolParams{BootcampID: bootcamp, LearnerID: learner}); err != nil {
			return fmt.Errorf("enrol: %w", err)
		}
		created = true
		return inbox.Notify(ctx, q, b.HostID, inbox.Note{Kind: "bootcamp", Title: "New learner in " + b.Title,
			Body: "A learner enrolled in your bootcamp.", Link: "/teach/calendar"})
	})
	return created, err
}

// charge pays for a learner's place with the payer's Study Credits, once per learner and bootcamp.
func charge(ctx context.Context, tx pgx.Tx, payer, learner int64, b dbgen.GetBootcampForEnrolRow) error {
	if !strings.EqualFold(b.Currency, "UGX") {
		return fmt.Errorf("bootcamp %d is priced in %s; Study Credits are shillings", b.ID, b.Currency)
	}
	_, err := ledger.SpendWallet(ctx, tx, ledger.Spend{Key: fmt.Sprintf("bootcamp:%d:learner:%d", b.ID, learner), Holder: payer, Date: time.Now(),
		Product: ledger.ProductBootcamp, Amount: b.PriceMinor, SourceType: "bootcamp_enrolment", SourceID: fmt.Sprintf("%d:%d", b.ID, learner)})
	if errors.Is(err, ledger.ErrWalletShort) {
		var balance int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT balance_ugx FROM wallet_accounts WHERE holder_id = $1), 0)::bigint`, payer).Scan(&balance); err != nil {
			return fmt.Errorf("read Study Credits: %w", err)
		}
		return shortfall{balance: balance, price: b.PriceMinor}
	}
	if err != nil {
		return fmt.Errorf("pay with Study Credits: %w", err)
	}
	return nil
}

func (s *PostgresStore) Sessions(ctx context.Context, learner int64, from, to time.Time) ([]Session, error) {
	rows, err := s.q.MyBootcampSessions(ctx, dbgen.MyBootcampSessionsParams{Learner: learner, FromAt: at(from), ToAt: at(to)})
	if err != nil {
		return nil, fmt.Errorf("bootcamp sessions: %w", err)
	}
	out := make([]Session, 0, len(rows))
	for _, r := range rows {
		x := Session{ID: r.ID, Bootcamp: r.BootcampID, BootcampTitle: r.BootcampTitle, Subject: r.Subject, Position: int(r.Position),
			Title: r.Title, Short: r.Short, Detail: r.Detail, HostName: r.HostName, StartsAt: r.StartsAt.Time,
			EndsAt: r.StartsAt.Time.Add(time.Duration(r.Minutes) * time.Minute), Attended: r.Attended}
		if r.ReplayUrl.Valid {
			replay := r.ReplayUrl.String
			x.ReplayURL = &replay
		}
		out = append(out, x)
	}
	return out, nil
}

// Join returns the session's room and records that the learner came, while the room is open.
func (s *PostgresStore) Join(ctx context.Context, learner, session int64, now time.Time) (string, error) {
	r, err := s.q.SessionForJoin(ctx, dbgen.SessionForJoinParams{ID: session, LearnerID: learner})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotFound
	}
	if err != nil {
		return "", fmt.Errorf("get session: %w", err)
	}
	start := r.StartsAt.Time
	switch {
	case now.Before(start.Add(-joinEarly)):
		return "", errNotOpen
	case !now.Before(start.Add(time.Duration(r.Minutes) * time.Minute)):
		return "", errEnded
	}
	if err := s.q.MarkAttended(ctx, dbgen.MarkAttendedParams{SessionID: session, LearnerID: learner}); err != nil {
		return "", fmt.Errorf("mark attended: %w", err)
	}
	return r.MeetingLink, nil
}

// Handler serves bootcamps, their sessions, enrolment and joining.
type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Get(prefix+"next/", h.next)
	r.Get(prefix+"{slug}/", h.page)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix, h.list)
		r.Post(prefix+"{id}/enrol/", h.enrol)
		r.Get(prefix+"sessions/", h.sessions)
		r.Post(prefix+"sessions/{id}/join/", h.join)
		r.Get(prefix+"saved/", h.saved)
		r.Put(prefix+"{id}/save/", h.save)
		r.Delete(prefix+"{id}/save/", h.save)
	})
}

func page[T any](list []T) map[string]any {
	return map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list}
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	mine := r.URL.Query().Get("mine") == "1"
	list, err := h.store.Bootcamps(r.Context(), identity.UserFrom(r.Context()).ID, mine, time.Now())
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page(list))
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id, err == nil && id > 0
}

func (h *Handler) enrol(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such bootcamp.")
		return
	}
	learner := user.ID
	switch user.Role {
	case learnerRole:
	case parentRole:
		var in struct {
			Learner int64 `json:"learner_id"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil || in.Learner <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose which of your children to enrol.")
			return
		}
		learner = in.Learner
	default:
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Bootcamps are for learners.")
		return
	}
	created, err := h.store.Enrol(r.Context(), user.ID, learner, id)
	var short shortfall
	switch {
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such bootcamp.")
	case errors.Is(err, errNotChild):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can enrol only your own children.")
	case errors.Is(err, errFull):
		httpx.WriteError(w, http.StatusConflict, "full", "This live class is fully booked.")
	case errors.As(err, &short):
		httpx.WriteError(w, http.StatusPaymentRequired, "wallet_short",
			fmt.Sprintf("Your Study Credits hold UGX %d and this bootcamp costs UGX %d. Top up your Study Credits to enrol.", short.balance, short.price))
	case err != nil:
		serverError(w, err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"bootcamp": id, "enrolled": true})
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"bootcamp": id, "enrolled": true})
	}
}

func (h *Handler) sessions(w http.ResponseWriter, r *http.Request) {
	from, to, ok := schoolday.Range(r, maxRangeDays)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Send from and to as YYYY-MM-DD, at most %d days apart.", maxRangeDays))
		return
	}
	list, err := h.store.Sessions(r.Context(), identity.UserFrom(r.Context()).ID, from, to)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page(list))
}

func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such session.")
		return
	}
	link, err := h.store.Join(r.Context(), identity.UserFrom(r.Context()).ID, id, time.Now())
	switch {
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That session isn't in one of your bootcamps.")
	case errors.Is(err, errNotOpen):
		httpx.WriteError(w, http.StatusConflict, "not_open", fmt.Sprintf("The room opens %d minutes before the session starts.", int(joinEarly.Minutes())))
	case errors.Is(err, errEnded):
		httpx.WriteError(w, http.StatusConflict, "ended", "This session has ended. Watch the replay instead.")
	case err != nil:
		serverError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"meeting_link": link})
	}
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("bootcamps", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
