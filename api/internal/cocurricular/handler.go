// Package cocurricular serves a school's co-curricular programme and the record its patrons keep
// (docs/curriculum-ncdc.md section 14, N8a). A school's headteacher, deputy and director of studies set up the
// programme in Admin › Academics; each activity's patrons keep its members, meetings, rosters and the term's record
// in Teach › Class spaces. The record describes a learner in the guideline's words and never scores them.
package cocurricular

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	pathProgramme = "/api/v1/schools/{school}/co-curricular/"
	pathActivity  = "/api/v1/co-curricular/{activity}/"
)

var (
	errNoSchool   = errors.New("no such school")
	errNotLead    = errors.New("does not lead the school's programme")
	errNoActivity = errors.New("no such activity")
	errNotPatron  = errors.New("not the activity's patron")
)

// errBad is a request the rules refuse, with what to tell the user.
type errBad struct{ msg string }

func (e errBad) Error() string { return e.msg }

func bad(format string, args ...any) error { return errBad{fmt.Sprintf(format, args...)} }

// Handler serves the programme and its activities.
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
		r.Get(pathProgramme, h.getProgramme)
		r.Post(pathProgramme, h.createActivity)
		r.Put(pathProgramme+"{activity}/", h.updateActivity)
		r.Delete(pathProgramme+"{activity}/", h.archiveActivity)

		r.Get("/api/v1/teacher/co-curricular/", h.patronActivities)
		r.Get(pathActivity, h.getActivity)
		r.Post(pathActivity+"members/", h.addMember)
		r.Delete(pathActivity+"members/{learner}/", h.removeMember)
		r.Put(pathActivity+"members/{learner}/consent/", h.setConsent)
		r.Post(pathActivity+"meetings/", h.createMeeting)
		r.Put(pathActivity+"meetings/{meeting}/", h.updateMeeting)
		r.Put(pathActivity+"records/{learner}/", h.saveRecord)
		r.Post(pathActivity+"turns/", h.createTurn)
		r.Delete(pathActivity+"turns/{turn}/", h.deleteTurn)
		r.Put(pathActivity+"visit/", h.saveVisit)

		// The learner's side (N8b): their record and their parents' view of it, joining, and the leaders' list of
		// learners with no record before the term's report cards are published.
		r.Get("/api/v1/learner/co-curricular/", h.learnerView)
		r.Post("/api/v1/learner/co-curricular/{activity}/join/", h.join)
		r.Get(pathProgramme+"unrecorded/", h.unrecorded)
	})
}

func writeError(w http.ResponseWriter, err error) {
	if schoolterm.Refused(w, err) {
		return
	}
	var b errBad
	switch {
	case errors.As(err, &b):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", b.msg)
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errNotLead):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's headteacher, deputy and director of studies run its co-curricular programme.")
	case errors.Is(err, errNoActivity):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such activity.")
	case errors.Is(err, errNotLearner):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only a learner joins an activity, for themselves.")
	case errors.Is(err, errNotOpen):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This activity is not open to your class. Ask its patron.")
	case errors.Is(err, errNotPatron):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the activity's patrons and the school's leaders keep it.")
	default:
		slog.Error("cocurricular", "err", err)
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

// parseClock reads "15:04" into a time of day; an empty string is none.
func parseClock(s string) (pgtype.Time, error) {
	if s == "" {
		return pgtype.Time{}, nil
	}
	t, err := time.Parse("15:04", s)
	if err != nil {
		return pgtype.Time{}, bad("Give times as hours and minutes, such as 14:55.")
	}
	return pgtype.Time{Microseconds: int64(t.Hour()*3600+t.Minute()*60) * 1_000_000, Valid: true}, nil
}

func clock(t pgtype.Time) string {
	if !t.Valid {
		return ""
	}
	mins := t.Microseconds / 60_000_000
	return fmt.Sprintf("%02d:%02d", mins/60, mins%60)
}

// parseDate reads "2006-01-02"; an empty string is none unless required.
func parseDate(s string, required bool) (pgtype.Date, error) {
	if s == "" && !required {
		return pgtype.Date{}, nil
	}
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return pgtype.Date{}, bad("Give the date as year, month and day, such as 2026-11-04.")
	}
	return pgtype.Date{Time: d, Valid: true}, nil
}

func dateString(d pgtype.Date) string {
	if !d.Valid {
		return ""
	}
	return d.Time.Format(time.DateOnly)
}

func optText(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

func user8(id int64) pgtype.Int8 { return pgtype.Int8{Int64: id, Valid: true} }
