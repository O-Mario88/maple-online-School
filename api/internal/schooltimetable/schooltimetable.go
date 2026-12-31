// Package schooltimetable serves School admin › Timetable (docs/school-timetable.md): a school's leaders lay out the
// school day's periods and breaks, build each class's week of lessons without collisions, place the periods each class
// still needs, resolve double bookings, and arrange covers. Teachers see their lessons on their calendar (TeacherWeek)
// and learners on their study schedule (LearnerWeek).
//
// Lessons are scheduling_timetableslot rows, as the teacher, learner and parent timetables read them. The school day
// is school_timetable_periods, a class's periods per week school_timetable_requirements (else the subject matrix's,
// school_subject_periods), and a cover for one date school_timetable_covers.
package schooltimetable

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath    = "/api/v1/schools/{school}/timetable/"
	lessonPath  = basePath + "lessons/{id}/"
	learnerPath = "/api/v1/learner/timetable/"
	schoolDays  = 5
)

// Photos signs links to people's profile photos (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	photos      Photos
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, now: time.Now}
}

// WithPhotos shows the teachers' profile photos on the page; without it, none are shown.
func (h *Handler) WithPhotos(p Photos) *Handler {
	h.photos = p
	return h
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Get(learnerPath, h.learnerWeek)
		r.Put(basePath+"periods/", h.setPeriods)
		r.Put(basePath+"requirements/", h.setRequirements)
		r.Post(basePath+"lessons/", h.addLesson)
		r.Patch(lessonPath, h.editLesson)
		r.Delete(lessonPath, h.removeLesson)
		r.Post(lessonPath+"duplicate/", h.duplicate)
		r.Get(lessonPath+"substitutes/", h.substitutes)
		r.Post(lessonPath+"covers/", h.cover)
		r.Post(basePath+"schedule/", h.schedule)
		r.Post(basePath+"auto-schedule/", h.autoSchedule)
		r.Post(basePath+"conflicts/{id}/resolve/", h.resolve)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// viewer is the signed-in leader and the school whose timetable they keep.
type viewer struct{ id, school int64 }

// refusal is an answer worded for the person.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) refusal {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

var (
	errNotLeader = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders keep its timetable."}
	errNoLesson  = refusal{status: http.StatusNotFound, code: "not_found", detail: "That lesson isn't on your school's timetable."}
	errNoTerm    = invalid("Add a term to the school year first.")
)

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var r refusal
	if errors.As(err, &r) {
		httpx.WriteError(w, r.status, r.code, r.detail)
		return
	}
	var c clashError
	if errors.As(err, &c) {
		httpx.WriteJSON(w, http.StatusConflict, map[string]any{"code": "clash", "detail": c.Error(), "clashes": c.clashes})
		return
	}
	slog.Error("school timetable", "action", action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// leader checks the person leads the school in the path.
func (h *Handler) leader(r *http.Request) (viewer, error) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		return viewer{}, errNotLeader
	}
	v := viewer{id: identity.UserFrom(r.Context()).ID, school: school}
	var ok bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE user_id = $1 AND institution_id = $2 AND status = 'active' AND role = ANY($3))`, v.id, school, roles.Leaders).Scan(&ok); err != nil {
		return viewer{}, fmt.Errorf("the person's position: %w", err)
	}
	if !ok {
		return viewer{}, errNotLeader
	}
	return v, nil
}

// pathID is the {id} in the path, or 0.
func pathID(r *http.Request) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0
	}
	return id
}

// change runs fn in a transaction holding the school's timetable lock, the lock the scheduling API takes too, so two
// leaders can't book the same room at once.
func (h *Handler) change(ctx context.Context, school int64, fn func(tx pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, fmt.Sprintf("timetable:%d", school)); err != nil {
			return fmt.Errorf("lock the timetable: %w", err)
		}
		return fn(tx)
	})
}

// read runs fn in a read-only transaction, so the page is one consistent view.
func (h *Handler) read(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return pgx.BeginTxFunc(ctx, h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly, IsoLevel: pgx.RepeatableRead}, fn)
}
