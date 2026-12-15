// Package admissions serves Admissions & Leads (school admin › Admissions): the families who deliberately asked a
// school to contact them, as inquiries moving through its admissions pipeline; the term's admissions figures; the
// school's campaigns on its School Network profile; and exports of inquiries, each logged with its purpose.
//
// A family's contact details reach the school only while the family's consent to that school stands, and only on the
// channels they allowed; nothing moves past New until they authorise contact. Only the school's leaders and registrar
// (roles.Admissions) use the page.
package admissions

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
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/admissions/"

// growthPath is School Growth, for the same people as admissions.
const growthPath = "/api/v1/schools/{school}/growth/"

type Handler struct {
	pool        *pgxpool.Pool
	q           *dbgen.Queries
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, q: dbgen.New(pool), requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Get(growthPath, h.growthPage)
		r.Post(basePath+"inquiries/{id}/advance/", h.advance)
		r.Post(basePath+"exports/", h.export)
		r.Post(basePath+"campaigns/", h.createCampaign)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// school is the school in the path when the signed-in person runs its admissions; it answers for itself otherwise.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return 0, false
	}
	held, err := h.q.AdmissionsViewerRoles(r.Context(), dbgen.AdmissionsViewerRolesParams{InstitutionID: id, UserID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		serverError(w, "viewer roles", err)
		return 0, false
	}
	for _, role := range held {
		if slices.Contains(roles.Admissions, role) {
			return id, true
		}
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar see its admissions.")
	return 0, false
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("admissions: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// refusal is an answer the school can act on: a status, a code and what to do.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	serverError(w, action, err)
}
