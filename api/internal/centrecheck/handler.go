// Package centrecheck serves Maple Command › Centre verification (Edwin's School Connect mockup 19): the examination
// centres, yearly results and public profiles schools have sent, for Maple's admins to approve or send back. Nothing a
// school sends is shown to learners before someone here approves it, and an approval is Maple's own: it says nothing on
// the examination board's behalf.
package centrecheck

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath  = "/api/v1/command/centre-verification/"
	adminRole = "admin"
	// noteKind is the notice a school gets of Maple's decision.
	noteKind = "school_verification"
	// queueLimit is the most of each kind drawn at once; the counts are of all that wait.
	queueLimit = 100
	maxNote    = 500

	centreLink     = "/admin/exam-centre"
	prospectusLink = "/admin/school-prospectus"
)

// Handler serves the page and its decisions.
type Handler struct {
	pool        *pgxpool.Pool
	blobs       media.Blobs
	links       *media.PhotoLinks
	requireUser func(http.Handler) http.Handler
}

// NewHandler reads centres' documents from blobs and signs links to other files with links.
func NewHandler(pool *pgxpool.Pool, blobs media.Blobs, links *media.PhotoLinks, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, blobs: blobs, links: links, requireUser: requireUser}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, adminsOnly)
		r.Get(basePath, h.page)
		r.Post(basePath+"centres/{id}/check/", h.checkCentre)
		r.Post(basePath+"centres/{id}/approve/", h.approveCentre)
		r.Post(basePath+"centres/{id}/return/", h.returnCentre)
		r.Get(basePath+"centres/{id}/documents/{doc}/file/", h.centreFile)
		r.Post(basePath+"results/{id}/approve/", h.approveResults)
		r.Post(basePath+"results/{id}/return/", h.returnResults)
		r.Post(basePath+"profiles/{id}/approve/", h.approveProfile)
		r.Post(basePath+"profiles/{id}/return/", h.returnProfile)
	})
}

func adminsOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if identity.UserFrom(r.Context()).Role != adminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's admins use Maple Command.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// refusal is an answer the reviewer can act on.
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

var errDecided = conflict("decided", "This one isn't waiting any more. Someone may have decided on it already.")

func answer(w http.ResponseWriter, action string, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("centre verification: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// decide reads the request into in, runs fn in one transaction and answers with the page as it then stands.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request, action string, in any, fn func(ctx context.Context, tx pgx.Tx, id, by int64) error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if in != nil {
		if err := httpx.DecodeJSON(r, in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
			return
		}
	}
	var out Page
	by := identity.UserFrom(r.Context()).ID
	if err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := fn(r.Context(), tx, id, by); err != nil {
			return err
		}
		var err error
		out, err = h.load(r.Context(), tx)
		return err
	}); err != nil {
		answer(w, action, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// noteOf is what the school is asked to put right, in the reviewer's words.
func noteOf(text string) (string, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return "", invalid("Say what the school should put right.")
	}
	if utf8.RuneCountInString(text) > maxNote {
		return "", invalid(fmt.Sprintf("Keep it to %d characters.", maxNote))
	}
	return text, nil
}

// tell gives the school's leaders and registrar the decision.
func tell(ctx context.Context, tx pgx.Tx, school int64, title, body, link string) error {
	rows, err := tx.Query(ctx, `SELECT DISTINCT user_id FROM institutions_institutionmembership
		WHERE institution_id = $1 AND status = 'active' AND role = ANY($2)`, school, roles.Admissions)
	if err != nil {
		return fmt.Errorf("the school's staff: %w", err)
	}
	staff, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("the school's staff: %w", err)
	}
	q := dbgen.New(tx)
	for _, id := range staff {
		if err := inbox.Notify(ctx, q, id, inbox.Note{Kind: noteKind, Title: title, Body: body, Link: link}); err != nil {
			return err
		}
	}
	return nil
}

// day is a date as the page sends it, or nil when it can't be read.
func day(text string) *time.Time {
	d, err := time.Parse(time.DateOnly, strings.TrimSpace(text))
	if err != nil {
		return nil
	}
	return &d
}
