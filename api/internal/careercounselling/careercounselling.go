// Package careercounselling serves one-to-one career counselling in a learner's Career Compass
// (/learn/careers?tab=counselor and /counseling/:session): the counsellors Maple has checked, the times they offer,
// and the learner's own bookings. Each session meets in its own private Jitsi room, whose link is given only while
// the room is open, from ten minutes before the session until it ends.
package careercounselling

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	learnerRole  = "student"
	basePath     = "/api/v1/learner/counselling/"
	sessionsPath = basePath + "sessions/"
	assetsPath   = "/api/v1/site/assets/"
	// RoomsURL is where sessions meet: a Jitsi room named for the booking.
	RoomsURL = "https://meet.jit.si/"
	// JoinEarly is how long before a session its room opens.
	JoinEarly = 10 * time.Minute
	// OfferAhead is how far ahead free times are offered.
	OfferAhead = 28 * 24 * time.Hour
	// UpcomingLimit is how many sessions a learner may have coming at once.
	UpcomingLimit = 1
	roomLetters   = "abcdefghijklmnopqrstuvwxyz0123456789"
	roomLength    = 20
)

// Topics are what a learner may ask a counsellor about; the counsellor sees the topic, not the learner's grades.
var Topics = []string{"Exploring careers", "Choosing A-Level subjects", "University and program choices", "Scholarships and funding", "Application review"}

var (
	errTaken    = errors.New("taken")
	errUpcoming = errors.New("one upcoming")
	errNotYours = errors.New("no such session")
)

// Counsellor is a counsellor Maple has checked. Verified is the month Maple checked them ("2006-01"), or empty.
type Counsellor struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Title     string   `json:"title"`
	About     string   `json:"about"`
	Location  string   `json:"location"`
	Languages []string `json:"languages"`
	Focus     []string `json:"focus"`
	Areas     []string `json:"areas"`
	Photo     string   `json:"photo"`
	Verified  string   `json:"verified"`
}

// Slot is a free time.
type Slot struct {
	ID           int64     `json:"id"`
	CounsellorID int64     `json:"counsellor_id"`
	StartsAt     time.Time `json:"starts_at"`
	Minutes      int32     `json:"minutes"`
}

// Booked is one of the learner's sessions.
type Booked struct {
	ID           int64     `json:"id"`
	CounsellorID int64     `json:"counsellor_id"`
	StartsAt     time.Time `json:"starts_at"`
	Minutes      int32     `json:"minutes"`
	Topic        string    `json:"topic"`
}

// Counselling is GET /api/v1/learner/counselling/.
type Counselling struct {
	Counsellors   []Counsellor `json:"counsellors"`
	Slots         []Slot       `json:"slots"`
	Sessions      []Booked     `json:"sessions"`
	Topics        []string     `json:"topics"`
	UpcomingLimit int          `json:"upcoming_limit"`
}

// SessionCounsellor is who a session is with.
type SessionCounsellor struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Title string `json:"title"`
	Photo string `json:"photo"`
}

// Session is GET /api/v1/learner/counselling/sessions/{id}/. State is early, open or ended; JoinURL is set only
// while the room is open.
type Session struct {
	ID         int64             `json:"id"`
	Topic      string            `json:"topic"`
	StartsAt   time.Time         `json:"starts_at"`
	Minutes    int32             `json:"minutes"`
	OpensAt    time.Time         `json:"opens_at"`
	State      string            `json:"state"`
	JoinURL    *string           `json:"join_url"`
	Counsellor SessionCounsellor `json:"counsellor"`
}

type bookIn struct {
	Slot  int64  `json:"slot"`
	Topic string `json:"topic"`
	// Replaces is a session of the learner's to move to this time; it is kept if the move fails.
	Replaces int64 `json:"replaces,omitempty"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.get)
		r.Post(sessionsPath, h.book)
		r.Get(sessionsPath+"{id}/", h.session)
		r.Delete(sessionsPath+"{id}/", h.cancel)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// learner is the signed-in learner, or false after answering 403 for anyone else.
func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Career counselling is for learners.")
		return identity.User{}, false
	}
	return user, true
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("career counselling", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func photo(key string) string {
	if key == "" {
		return ""
	}
	return assetsPath + key
}

func verified(d pgtype.Date) string {
	if !d.Valid {
		return ""
	}
	return d.Time.Format("2006-01")
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	q := dbgen.New(h.pool)
	people, err := q.CareerCounsellors(r.Context())
	if err != nil {
		failed(w, fmt.Errorf("counsellors: %w", err))
		return
	}
	free, err := q.OpenCareerCounsellingSlots(r.Context(), pgtype.Timestamptz{Time: time.Now().Add(OfferAhead), Valid: true})
	if err != nil {
		failed(w, fmt.Errorf("free times: %w", err))
		return
	}
	mine, err := q.LearnerCareerCounselling(r.Context(), user.ID)
	if err != nil {
		failed(w, fmt.Errorf("the learner's sessions: %w", err))
		return
	}
	out := Counselling{Counsellors: make([]Counsellor, 0, len(people)), Slots: make([]Slot, 0, len(free)), Sessions: make([]Booked, 0, len(mine)), Topics: Topics, UpcomingLimit: UpcomingLimit}
	for _, p := range people {
		out.Counsellors = append(out.Counsellors, Counsellor{ID: p.ID, Name: p.Name, Title: p.Title, About: p.About, Location: p.Location, Languages: p.Languages, Focus: p.Focus, Areas: p.Areas, Photo: photo(p.PhotoKey), Verified: verified(p.VerifiedOn)})
	}
	for _, s := range free {
		out.Slots = append(out.Slots, Slot{ID: s.ID, CounsellorID: s.CounsellorID, StartsAt: s.StartsAt.Time, Minutes: s.Minutes})
	}
	for _, b := range mine {
		out.Sessions = append(out.Sessions, Booked{ID: b.ID, CounsellorID: b.CounsellorID, StartsAt: b.StartsAt.Time, Minutes: b.Minutes, Topic: b.Topic})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) book(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in bookIn
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Slot <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a time to book.")
		return
	}
	topic := strings.TrimSpace(in.Topic)
	if !slices.Contains(Topics, topic) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose what you'd like to talk about.")
		return
	}
	room, err := newRoom()
	if err != nil {
		failed(w, fmt.Errorf("name a room: %w", err))
		return
	}
	var booked Booked
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		booked, err = bookIn{Slot: in.Slot, Topic: topic, Replaces: in.Replaces}.into(r.Context(), dbgen.New(tx), user.ID, room)
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That time isn't offered any more. Pick another.")
	case errors.Is(err, errNotYours):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That session isn't booked, or has already started.")
	case errors.Is(err, errTaken):
		httpx.WriteError(w, http.StatusConflict, "taken", "That time was just taken. Pick another.")
	case errors.Is(err, errUpcoming):
		httpx.WriteError(w, http.StatusConflict, "one_upcoming", "You already have a session coming. You can book another after it.")
	case err != nil:
		failed(w, fmt.Errorf("book a session: %w", err))
	default:
		httpx.WriteJSON(w, http.StatusCreated, booked)
	}
}

// into books the slot for the learner inside a transaction, holding the learner's lock so two bookings at once
// can't both pass the one-upcoming-session rule. A session it replaces is cancelled in the same transaction, so a
// move that fails leaves it booked.
func (in bookIn) into(ctx context.Context, q *dbgen.Queries, learnerID int64, room string) (Booked, error) {
	if err := q.LockLearnerForCounselling(ctx, learnerID); err != nil {
		return Booked{}, err
	}
	if in.Replaces > 0 {
		n, err := q.CancelCareerCounselling(ctx, dbgen.CancelCareerCounsellingParams{BookingID: in.Replaces, LearnerID: learnerID})
		if err != nil {
			return Booked{}, err
		}
		if n == 0 {
			return Booked{}, errNotYours
		}
	}
	upcoming, err := q.LearnerUpcomingCounselling(ctx, learnerID)
	if err != nil {
		return Booked{}, err
	}
	if upcoming >= UpcomingLimit {
		return Booked{}, errUpcoming
	}
	slot, err := q.CareerCounsellingSlotForBooking(ctx, in.Slot)
	if err != nil {
		return Booked{}, err
	}
	id, err := q.AddCareerCounsellingBooking(ctx, dbgen.AddCareerCounsellingBookingParams{SlotID: slot.ID, LearnerID: learnerID, Topic: in.Topic, Room: room})
	if errors.Is(err, pgx.ErrNoRows) {
		return Booked{}, errTaken
	}
	if err != nil {
		return Booked{}, err
	}
	return Booked{ID: id, CounsellorID: slot.CounsellorID, StartsAt: slot.StartsAt.Time, Minutes: slot.Minutes, Topic: in.Topic}, nil
}

func bookingID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That session isn't booked.")
		return 0, false
	}
	return id, true
}

func (h *Handler) session(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, ok := bookingID(w, r)
	if !ok {
		return
	}
	b, err := dbgen.New(h.pool).LearnerCareerCounsellingSession(r.Context(), dbgen.LearnerCareerCounsellingSessionParams{BookingID: id, LearnerID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That session isn't booked.")
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("the session: %w", err))
		return
	}
	starts := b.StartsAt.Time
	out := Session{
		ID: b.ID, Topic: b.Topic, StartsAt: starts, Minutes: b.Minutes, OpensAt: starts.Add(-JoinEarly),
		State:      State(starts, b.Minutes, time.Now()),
		Counsellor: SessionCounsellor{ID: b.CounsellorID, Name: b.Name, Title: b.Title, Photo: photo(b.PhotoKey)},
	}
	if out.State == "open" {
		link := RoomsURL + b.Room
		out.JoinURL = &link
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// State is whether a session's room is open: early until JoinEarly before it starts, open until it ends, then ended.
func State(starts time.Time, minutes int32, now time.Time) string {
	switch {
	case now.Before(starts.Add(-JoinEarly)):
		return "early"
	case now.Before(starts.Add(time.Duration(minutes) * time.Minute)):
		return "open"
	default:
		return "ended"
	}
}

func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, ok := bookingID(w, r)
	if !ok {
		return
	}
	n, err := dbgen.New(h.pool).CancelCareerCounselling(r.Context(), dbgen.CancelCareerCounsellingParams{BookingID: id, LearnerID: user.ID})
	if err != nil {
		failed(w, fmt.Errorf("cancel a session: %w", err))
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That session isn't booked, or has already started.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// newRoom names a private room no one can guess.
func newRoom() (string, error) {
	var b strings.Builder
	b.WriteString("maple-")
	limit := big.NewInt(int64(len(roomLetters)))
	for range roomLength {
		n, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", err
		}
		b.WriteByte(roomLetters[n.Int64()])
	}
	return b.String(), nil
}
