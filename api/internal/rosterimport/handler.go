// Package rosterimport serves the Roster Manager (school admin › Rosters): a school's admissions staff upload a CSV or
// Excel file of students, teachers or parents, check which field each column fills, fix or remove the rows that need
// it, and import the rest. Imported students become the school's learners (placed in the class the file names, when
// the school has it); teachers and parents are invited by email. For imported learners the page prints or texts
// their parents' claim codes. Only the school's leaders and registrar (roles.Admissions) use it.
package rosterimport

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

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/roster-imports/"

// Schools is what the import needs of the school store to invite teachers and parents.
type Schools interface {
	UserVerified(ctx context.Context, userID int64) (bool, error)
	SchoolVerified(ctx context.Context, schoolID int64) (bool, error)
	InviteOn(ctx context.Context, q *dbgen.Queries, school int64, emails []string, role string) ([]institutions.Invitee, string, error)
}

// Claims issues parent claim codes (internal/family).
type Claims interface {
	Viewer(ctx context.Context, userID int64) (family.Viewer, error)
	IssueClaimCode(ctx context.Context, v family.Viewer, student int64) (family.IssuedCode, error)
	ReplaceClaimCode(ctx context.Context, v family.Viewer, student int64) (family.IssuedCode, error)
}

type Handler struct {
	pool        *pgxpool.Pool
	q           *dbgen.Queries
	requireUser func(http.Handler) http.Handler
	schools     Schools
	invites     institutions.Inviter
	claims      Claims
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, schools Schools, invites institutions.Inviter, claims Claims) *Handler {
	return &Handler{pool: pool, q: dbgen.New(pool), requireUser: requireUser, schools: schools, invites: invites, claims: claims, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Post(basePath, h.upload)
		r.Post(basePath+"rows/", h.addRow)
		r.Put(basePath+"{id}/mapping/", h.setMapping)
		r.Patch(basePath+"{id}/rows/{n}/", h.fixRow)
		r.Post(basePath+"{id}/remove/", h.removeRows)
		r.Post(basePath+"{id}/import/", h.importRows)
		r.Post(basePath+"{id}/claim-codes/", h.claimCodes)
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
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	held, err := h.q.RosterViewerRoles(r.Context(), dbgen.RosterViewerRolesParams{InstitutionID: id, UserID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		serverError(w, "roster viewer roles", err)
		return 0, false
	}
	for _, role := range held {
		if slices.Contains(roles.Admissions, role) {
			return id, true
		}
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar manage its rosters.")
	return 0, false
}

// importID is the import in the path.
func importID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	return id, true
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("rosterimport: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// refusal is an answer the school can act on: a status, a code and what to do.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func badRequest(detail string) error { return refusal{http.StatusBadRequest, "invalid", detail} }

var errNoOpenImport = refusal{http.StatusNotFound, "not_found", "That import is no longer open; upload the file again."}

// answer writes err as the school sees it, or the reply.
func answer(w http.ResponseWriter, action string, status int, reply any, err error) {
	var r refusal
	var u ErrUnreadable
	switch {
	case errors.As(err, &r):
		httpx.WriteError(w, r.status, r.code, r.detail)
	case errors.As(err, &u):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", u.Why)
	case err != nil:
		serverError(w, action, err)
	default:
		httpx.WriteJSON(w, status, reply)
	}
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	p, err := h.readPage(r.Context(), school)
	answer(w, "read the roster page", http.StatusOK, p, err)
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	in, err := readUpload(w, r)
	if err != nil {
		answer(w, "read the upload", 0, nil, err)
		return
	}
	id, err := h.startImport(r.Context(), school, identity.UserFrom(r.Context()).ID, in)
	answer(w, "start an import", http.StatusCreated, map[string]any{"id": id}, err)
}

func (h *Handler) addRow(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in struct {
		Audience string            `json:"audience"`
		Fields   map[string]string `json:"fields"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	n, err := h.addByHand(r.Context(), school, identity.UserFrom(r.Context()).ID, in.Audience, in.Fields)
	answer(w, "add a row", http.StatusCreated, map[string]any{"n": n}, err)
}

func (h *Handler) setMapping(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	id, ok := importID(w, r)
	if !ok {
		return
	}
	var in struct {
		Mapping []string `json:"mapping"`
		Reset   bool     `json:"reset"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	err := h.mapColumns(r.Context(), school, id, in.Mapping, in.Reset)
	answer(w, "map the columns", http.StatusOK, map[string]any{"detail": "Mapping saved."}, err)
}

func (h *Handler) fixRow(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	id, ok := importID(w, r)
	if !ok {
		return
	}
	n, err := strconv.Atoi(chi.URLParam(r, "n"))
	if err != nil || n <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in struct {
		Fixes map[string]string `json:"fixes"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	status, err := h.fix(r.Context(), school, id, n, in.Fixes)
	answer(w, "fix a row", http.StatusOK, map[string]any{"status": status}, err)
}

// rowsRequest is the rows an action is for, by their numbers.
type rowsRequest struct {
	Rows []int32 `json:"rows"`
	Send string  `json:"send"`
}

func (h *Handler) rowsAction(w http.ResponseWriter, r *http.Request, action string, run func(ctx context.Context, school, id int64, in rowsRequest) (any, error)) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	id, ok := importID(w, r)
	if !ok {
		return
	}
	var in rowsRequest
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if len(in.Rows) > MaxRows {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose fewer rows.")
		return
	}
	reply, err := run(r.Context(), school, id, in)
	answer(w, action, http.StatusOK, reply, err)
}

func (h *Handler) removeRows(w http.ResponseWriter, r *http.Request) {
	h.rowsAction(w, r, "remove rows", func(ctx context.Context, school, id int64, in rowsRequest) (any, error) {
		return h.remove(ctx, school, id, in.Rows)
	})
}

func (h *Handler) importRows(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	h.rowsAction(w, r, "import rows", func(ctx context.Context, school, id int64, in rowsRequest) (any, error) {
		return h.importSelected(ctx, school, id, user, in.Rows)
	})
}

func (h *Handler) claimCodes(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context()).ID
	h.rowsAction(w, r, "parent claim codes", func(ctx context.Context, school, id int64, in rowsRequest) (any, error) {
		return h.issueCodes(ctx, school, id, user, in)
	})
}
