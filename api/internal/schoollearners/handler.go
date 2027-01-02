// Package schoollearners is the list of a school's learners on Rosters: the class each is in, their parents and
// whether they have a sign-in badge, with what the school does for one of them. The school's leaders and registrar
// open it; nobody at another school does.
package schoollearners

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/promotion"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	listPath   = "/api/v1/schools/{school}/learners/"
	classPath  = listPath + "{learner}/class/"
	leavePath  = listPath + "{learner}/departure/"
	letterPath = listPath + "{learner}/transfer-letter.pdf"
	badgesPath = "/api/v1/schools/{school}/sign-in-badges/"
)

// Handler serves the school's learners.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	mail        signup.Mailer
	appURL      string
}

// NewHandler serves the school's learners from pool.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(listPath, h.list)
		r.Put(classPath, h.putInClass)
		r.Post(leavePath, h.depart)
		r.Delete(leavePath, h.keep)
		r.Get(letterPath, h.letter)
		r.Post(badgesPath, h.makeBadges)
		r.Get(yearMovePath, h.yearMove)
		r.Post(yearMovePath, h.moveUp)
		r.With(identity.RateLimit(inviteLimit, inviteWindow)).Post(invitePath, h.invite)
		r.Get(minePath, h.mine)
		r.Post(answerPath, h.answer)
	})
	h.mountLink(r)
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// refusal is a request turned down, with the status and words it answers with.
type refusal struct {
	status    int
	code, msg string
}

func (e refusal) Error() string { return e.msg }

func invalid(format string, args ...any) error {
	return refusal{http.StatusBadRequest, "invalid", fmt.Sprintf(format, args...)}
}

var errNotHere = refusal{http.StatusNotFound, "not_found", "That learner isn't at your school."}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.msg)
		return
	}
	var promo promotion.Refusal
	if errors.As(err, &promo) {
		status, code, msg := promo.Answer()
		httpx.WriteError(w, status, code, msg)
		return
	}
	slog.ErrorContext(r.Context(), "schoollearners", "path", r.URL.Path, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// school is the school in the path when the signed-in person runs its admissions, else it writes why not.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id := pathID(r, "school")
	var runs bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`,
		id, identity.UserFrom(r.Context()).ID, roles.Admissions).Scan(&runs); err != nil {
		fail(w, r, fmt.Errorf("who runs admissions: %w", err))
		return 0, false
	}
	if !runs {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar manage its learners.")
		return 0, false
	}
	return id, true
}

// pathID is an id in the path, or 0, which no row has.
func pathID(r *http.Request, name string) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	if err != nil || id < 0 {
		return 0
	}
	return id
}
