// Package recruitment serves Recruitment & transitions (school admin, School Connect, Edwin's brief of 18 Dec 2026):
// the School Network applications a school received, its offers of a place and its confirmed enrolments, the
// discovery-to-admission funnel, and the learners who moved into the school, each counted once.
//
// Only the school's leaders and registrar (roles.Admissions) use it. A learner is named once they take a step towards
// the school (prospects.go), without contact details until they send an application; figures about visitors stay hidden
// below network.MinCohort people.
package recruitment

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath = "/api/v1/schools/{school}/recruitment/"
	noteKind = "school_admission"
	maxNote  = 1000
)

var (
	errNotFound = errors.New("recruitment: not found")
	errStage    = errors.New("recruitment: wrong stage")
)

// Handler serves the page and the school's decisions.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	blobs       media.Blobs
}

// WithBlobs lets the school open the files applicants attached, from where network keeps them.
func (h *Handler) WithBlobs(b media.Blobs) *Handler {
	h.blobs = b
	return h
}

// NewHandler serves recruitment from pool.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Post(basePath+"invitations/", h.invite)
		r.Post(basePath+"applications/{app}/admit/", h.admit)
		r.Post(basePath+"applications/{app}/decline/", h.decline)
		r.Post(basePath+"applications/{app}/enrol/", h.enrol)
		if h.blobs != nil {
			r.Get(basePath+"applications/{app}/documents/{key}/", h.document)
		}
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// school is the school in the path when the signed-in person runs its admissions.
func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	var ok bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`,
		id, identity.UserFrom(r.Context()).ID, roles.Admissions).Scan(&ok); err != nil {
		fail(w, r, err)
		return 0, false
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar see its recruitment.")
		return 0, false
	}
	return id, true
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That application wasn't found.")
	case errors.Is(err, errStage):
		httpx.WriteError(w, http.StatusConflict, "wrong_stage", "That can't be done at this stage of the application.")
	case errors.Is(err, errNotProspect):
		httpx.WriteError(w, http.StatusBadRequest, "not_prospect", "Only learners who showed an interest and haven't applied yet can be invited. Refresh the page and try again.")
	case errors.Is(err, errUnlisted):
		httpx.WriteError(w, http.StatusConflict, "not_listed", "Learners can apply once your school's public profile is published.")
	default:
		slog.ErrorContext(r.Context(), "recruitment", "path", r.URL.Path, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

func appID(r *http.Request) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, "app"), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

// note is the optional note a decision carries.
func note(w http.ResponseWriter, r *http.Request) (string, bool) {
	var in struct {
		Note string `json:"note"`
	}
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
			return "", false
		}
	}
	if len(in.Note) > maxNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The note can be up to 1,000 characters.")
		return "", false
	}
	return in.Note, true
}

// document opens a file an applicant attached to the application they sent this school (audit D-22). Another
// school's application, or one not yet sent, reads as not found.
func (h *Handler) document(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	network.ServeFile(w, r, h.pool, h.blobs, `SELECT f.blob_key, f.mime_type, f.file_name FROM network_application_files f
		JOIN network_applications a ON a.id = f.application_id
		WHERE f.application_id = $1 AND f.doc_key = $2 AND a.school_id = $3 AND a.status <> 'started'`,
		appID(r), chi.URLParam(r, "key"), school)
}
