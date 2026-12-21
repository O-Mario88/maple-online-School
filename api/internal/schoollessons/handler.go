// Package schoollessons serves the school admin's Lessons page (Edwin, 21 Dec 2026): how the school's live lessons are
// going. It says which scheduled lessons each teacher held, which they missed, whether they started on time, and how
// many learners came and came on time.
//
// Only the school's leaders (roles.Leaders) read it. It holds the school's own classes: a teacher's private tutoring is
// never the school's to see. It reads the records teaching already leaves and stores nothing.
package schoollessons

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath = "/api/v1/schools/{school}/lessons/"
	// maxBack is how many days, weeks or months back the page goes.
	maxBack = 52
	// defaultPage and maxPage bound one page of the list; a saved report asks for the most.
	defaultPage = 20
	maxPage     = 500
)

var (
	errNotFound = errors.New("schoollessons: not found")
	errNoTerm   = errors.New("schoollessons: no term")
)

// PhotoLinks signs people's profile photos.
type PhotoLinks interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Handler serves the page.
type Handler struct {
	pool        *pgxpool.Pool
	photos      PhotoLinks
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

// NewHandler serves the page from pool; photos may be nil.
func NewHandler(pool *pgxpool.Pool, photos PhotoLinks, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, photos: photos, requireUser: requireUser, now: time.Now}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Get(basePath+"{session}/", h.lesson)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// school is the school in the path when the signed-in person leads it, else it writes why not.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id := positive(chi.URLParam(r, "school"))
	if id == 0 {
		fail(w, r, errNotFound)
		return 0, false
	}
	var leads bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`,
		id, identity.UserFrom(r.Context()).ID, roles.Leaders).Scan(&leads); err != nil {
		fail(w, r, err)
		return 0, false
	}
	if !leads {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders follow its lessons.")
		return 0, false
	}
	return id, true
}

// filter narrows the list of lessons; the figures always count the whole school.
type filter struct {
	teacher, class int64
	state          string
	page, size     int
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	period := q.Get("period")
	if period == "" {
		period = periodWeek
	}
	back, backErr := whole(q.Get("back"), 0)
	f := filter{teacher: positive(q.Get("teacher")), class: positive(q.Get("class")), state: q.Get("state")}
	page, pageErr := whole(q.Get("page"), 1)
	size, sizeErr := whole(q.Get("page_size"), defaultPage)
	switch {
	case !slices.Contains(periods, period):
		badRequest(w, "period must be day, week, month or term.")
		return
	case backErr != nil || back > maxBack || (period == periodTerm && back > 0):
		badRequest(w, "back must be 0 to 52, and 0 for a term.")
		return
	case f.state != "" && !slices.Contains(states, f.state):
		badRequest(w, "That isn't a state a lesson can be in.")
		return
	case pageErr != nil || page < 1 || sizeErr != nil || size < 1 || size > maxPage:
		badRequest(w, "page starts at 1, and page_size is 1 to 500.")
		return
	}
	f.page, f.size = page, size
	out, err := h.load(r.Context(), school, period, back, f)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) lesson(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	out, err := h.detail(r.Context(), school, positive(chi.URLParam(r, "session")))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func positive(s string) int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

// whole reads a whole number from 0 up, or the default when there is none.
func whole(s string, otherwise int) (int, error) {
	if s == "" {
		return otherwise, nil
	}
	n, err := strconv.Atoi(s)
	if err == nil && n < 0 {
		return 0, strconv.ErrRange
	}
	return n, err
}

func badRequest(w http.ResponseWriter, detail string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", detail)
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That lesson wasn't found.")
	case errors.Is(err, errNoTerm):
		httpx.WriteError(w, http.StatusConflict, "no_term", "The school hasn't set a term yet. Set one in Academic Structure.")
	default:
		slog.ErrorContext(r.Context(), "schoollessons", "path", r.URL.Path, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}
