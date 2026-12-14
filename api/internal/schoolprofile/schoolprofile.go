// Package schoolprofile serves School admin › School Profile: a school's public School Network profile as its
// leaders and registrar (roles.Admissions) edit it. Save Changes keeps the form as a draft; Publish Updates checks
// it and writes it to the school's listing (network_profiles), which learners and teachers see once the listing is
// verified and published. Curricula, results and gallery photos are Maple's to confirm: a school sends results and
// photos for Maple to check, and they appear only once Maple has approved them.
package schoolprofile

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
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/profile/"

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
		r.Get(basePath, h.page)
		r.Put(basePath, h.save)
		r.Post(basePath+"publish/", h.publish)
		r.Post(basePath+"results/", h.submitResults)
		r.Post(basePath+"photos/", h.submitPhoto)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// school is the school in the path when the signed-in person edits its profile; it answers for itself otherwise.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	rows, err := h.pool.Query(r.Context(), `SELECT role FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`, id, identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, "viewer roles", err)
		return 0, false
	}
	defer rows.Close()
	for rows.Next() {
		var role string
		if err := rows.Scan(&role); err != nil {
			serverError(w, "viewer roles", err)
			return 0, false
		}
		if slices.Contains(roles.Admissions, role) {
			return id, true
		}
	}
	if err := rows.Err(); err != nil {
		serverError(w, "viewer roles", err)
		return 0, false
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar edit its School Network profile.")
	return 0, false
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("schoolprofile: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// refusal is an answer the school can act on: a status, a code and what to do.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) refusal {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	serverError(w, action, err)
}
