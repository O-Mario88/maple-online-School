// Package prospectus serves School admin › Edit School Prospectus (Edwin's School Connect mockup 18): what a school's
// leaders and registrar (roles.Admissions) prepare for its public profile. It is a draft until they send it to Maple,
// which alone puts it on the profile learners read (internal/network). The school's details stay on School Profile
// (internal/schoolprofile), which is also where results are sent.
package prospectus

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/prospectus/"

type Handler struct {
	pool        *pgxpool.Pool
	links       *media.PhotoLinks
	public      *network.Discovery
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, links *media.PhotoLinks, public *network.Discovery, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, links: links, public: public, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(basePath, h.page)
		r.Put(basePath, h.save)
		r.Get(basePath+"preview/", h.preview)
		r.Post(basePath+"submissions/", h.submit)
	})
}

// school is the school in the path when the signed-in person edits its prospectus; it answers for itself otherwise.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	w.Header().Set("Cache-Control", "no-store")
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	var held []string
	if err := h.pool.QueryRow(r.Context(), `SELECT COALESCE(array_agg(role), '{}') FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`, id, identity.UserFrom(r.Context()).ID).Scan(&held); err != nil {
		answer(w, "viewer roles", err)
		return 0, false
	}
	if !slices.ContainsFunc(held, func(role string) bool { return slices.Contains(roles.Admissions, role) }) {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar edit its prospectus.")
		return 0, false
	}
	return id, true
}

// refusal is an answer the school can act on: a status, a code and what to do.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) error {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

func conflict(code, detail string) error {
	return refusal{status: http.StatusConflict, code: code, detail: detail}
}

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("prospectus: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
