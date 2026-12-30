// Package schoolacademics serves a school's Academic Structure page (Edwin's design of 23 Dec 2026): its campuses,
// academic years, terms, grade streams, subject matrix, grading scales and competency frameworks. Timetable,
// Rosters, Report Cards, Attendance and the teachers' class spaces read what is set here.
//
// Only the school's leaders (roles.Leaders) read or change it, and every statement is tied to the school in the
// path, so one school never reaches another's rows. The page holds no learner's name: streams carry counts.
package schoolacademics

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/academic-structure/"

// Handler serves the page.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

// NewHandler serves the page from pool.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, now: time.Now}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Get(basePath+"export/", h.export)
		r.Post(basePath+"template/", h.importTemplate)
		r.Post(basePath+"campuses/", h.write(h.addCampus, http.StatusCreated))
		r.Patch(basePath+"campuses/{id}/", h.write(h.editCampus, http.StatusOK))
		r.Post(basePath+"years/", h.write(h.addYear, http.StatusCreated))
		r.Patch(basePath+"years/{id}/", h.write(h.editYear, http.StatusOK))
		r.Post(basePath+"terms/", h.write(h.addTerm, http.StatusCreated))
		r.Patch(basePath+"terms/{id}/", h.write(h.editTerm, http.StatusOK))
		r.Get(basePath+"terms/{id}/closing/", h.closingPage)
		r.Post(basePath+"terms/{id}/close/", h.write(h.closeTerm, http.StatusOK))
		r.Post(basePath+"streams/", h.write(h.addStream, http.StatusCreated))
		r.Patch(basePath+"streams/{id}/", h.write(h.editStream, http.StatusOK))
		r.Post(basePath+"subject-classes/", h.write(h.addSubjectClass, http.StatusCreated))
		r.Patch(basePath+"subject-classes/{id}/", h.write(h.editSubjectClass, http.StatusOK))
		r.Put(basePath+"subjects/{id}/", h.write(h.saveSubject, http.StatusOK))
		r.Post(basePath+"scales/", h.write(h.addScale, http.StatusCreated))
		r.Patch(basePath+"scales/{id}/", h.write(h.editScale, http.StatusOK))
		r.Post(basePath+"frameworks/", h.write(h.addFramework, http.StatusCreated))
		r.Patch(basePath+"frameworks/{id}/", h.write(h.editFramework, http.StatusOK))
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// refusal is a request the page turns down, with the status and words it answers with.
type refusal struct {
	status int
	code   string
	msg    string
}

func (e refusal) Error() string { return e.msg }

func invalid(format string, args ...any) error {
	return refusal{http.StatusBadRequest, "invalid", fmt.Sprintf(format, args...)}
}

func duplicate(msg string) error { return refusal{http.StatusConflict, "duplicate", msg} }

var errNotFound = refusal{http.StatusNotFound, "not_found", "That wasn't found in this school."}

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
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders set up its academic structure.")
		return 0, false
	}
	return id, true
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	out, err := h.load(r.Context(), h.pool, school, positive(r.URL.Query().Get("year")))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// change is one write to the structure: it runs in a transaction and answers with the id of what it wrote.
type change func(r *http.Request, tx pgx.Tx, school, user int64) (int64, error)

// write checks the leader, runs a change in a transaction and answers with the id it wrote.
func (h *Handler) write(do change, status int) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		school, ok := h.school(w, r)
		if !ok {
			return
		}
		var id int64
		err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			var err error
			id, err = do(r, tx, school, identity.UserFrom(r.Context()).ID)
			return err
		})
		if err != nil {
			fail(w, r, err)
			return
		}
		httpx.WriteJSON(w, status, map[string]any{"id": id})
	}
}

// decode reads a request body into dst.
func decode(r *http.Request, dst any) error {
	if err := httpx.DecodeJSON(r, dst); err != nil {
		return invalid("%s", "Send the fields this form takes, as JSON.")
	}
	return nil
}

func positive(s string) int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

// name trims a name and checks its length.
func cleanName(s, what string, max int) (string, error) {
	s = strings.Join(strings.Fields(s), " ")
	if s == "" || len(s) > max {
		return "", invalid("Give %s a name of up to %d characters.", what, max)
	}
	return s, nil
}

// day reads a date such as 2026-02-02.
func day(s string) (time.Time, error) {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return d, invalid("%s", "Dates look like 2026-02-02.")
	}
	return d, nil
}

// isUnique says whether err is a row that already exists.
func isUnique(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.msg)
		return
	}
	if msg, ok := curriculum.SetupMessage(err); ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	slog.ErrorContext(r.Context(), "schoolacademics", "path", r.URL.Path, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
