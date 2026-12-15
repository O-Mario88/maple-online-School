// Package counselling serves guidance and counselling for staff (docs/curriculum-ncdc.md section 14, N8c): a guide in
// Maple's words with the pages of NCDC's books, for every member of staff, and a confidential record of the sessions
// a counsellor holds. A session is read by its author alone; a school's headteacher, deputy and director of studies
// see how many were held and which follow-ups are due, never what was said or with whom. Nothing here reaches a
// learner, a parent, a report, the School Network or any AI, and a concern for a child's safety goes through
// Safeguarding & Support as before.
package counselling

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	pathMine   = "/api/v1/counselling/"
	pathSchool = "/api/v1/schools/{school}/counselling/"
)

var (
	errNotStaff     = errors.New("not on any school's staff")
	errNotCounsel   = errors.New("does not counsel at the school")
	errNoSession    = errors.New("no such session of the user's")
	errNoSchool     = errors.New("no such school")
	errNotLead      = errors.New("does not lead the school")
	errLearnerOrKin = errors.New("a learner or parent")
)

// errBad is a request the rules refuse, with what to tell the user.
type errBad struct{ msg string }

func (e errBad) Error() string { return e.msg }

func bad(format string, args ...any) error { return errBad{fmt.Sprintf(format, args...)} }

// Handler serves the guide, the counsellor's own record and the leaders' summary.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathMine+"guide/", h.getGuide)
		r.Get(pathMine, h.getMine)
		r.Post(pathMine, h.createSession)
		r.Put(pathMine+"{session}/", h.updateSession)
		r.Get(pathSchool, h.getSchool)
		r.Post(pathSchool+"counsellors/", h.nameCounsellor)
		r.Delete(pathSchool+"counsellors/{user}/", h.unnameCounsellor)
	})
}

func writeError(w http.ResponseWriter, err error) {
	var b errBad
	switch {
	case errors.As(err, &b):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", b.msg)
	case errors.Is(err, errLearnerOrKin), errors.Is(err, errNotStaff):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Guidance and counselling in Maple is for school staff.")
	case errors.Is(err, errNotCounsel):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's counsellors, and the teachers it names to counsel, record sessions there.")
	case errors.Is(err, errNoSession):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such session of yours.")
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errNotLead):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's headteacher, deputy and director of studies see its counselling summary and name its counsellors.")
	default:
		slog.Error("counselling", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

// urlID reads a numeric path parameter; a malformed one is a missing thing.
func urlID(r *http.Request, name string, missing error) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	if err != nil || id <= 0 {
		return 0, missing
	}
	return id, nil
}

func decode(r *http.Request, dst any) error {
	if err := httpx.DecodeJSON(r, dst); err != nil {
		return bad("The request could not be read.")
	}
	return nil
}

// parseDate reads "2006-01-02"; an empty or missing date is none unless required.
func parseDate(s *string, required bool) (pgtype.Date, error) {
	if s == nil || *s == "" {
		if required {
			return pgtype.Date{}, bad("Give the session's date.")
		}
		return pgtype.Date{}, nil
	}
	d, err := time.Parse(time.DateOnly, *s)
	if err != nil {
		return pgtype.Date{}, bad("Give the date as year, month and day, such as 2026-11-04.")
	}
	return pgtype.Date{Time: d, Valid: true}, nil
}

func dateString(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format(time.DateOnly)
	return &s
}
