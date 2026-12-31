// Package teacherattendance serves the register a teacher reviews after a live class
// (/teach/attendance/{session}): each enrolled learner's time in the room and engagement, the status
// Maple works out from them, the teacher's audited changes to it, the class recording's chapters and
// the register as a CSV report. Saving the register also writes lessons_lessonattendance, the record
// learners' progress, parents' reports and the school's oversight read.
package teacherattendance

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathRegister = "/api/v1/teacher/attendance/"
	pathSession  = pathRegister + "{session}/"
	pathReport   = pathSession + "report/"
	// siteImages is where the site's stored pictures are served (a class's cover, a recording's picture).
	siteImages = site.AssetPrefix
)

// ReasonCodes are the reasons a teacher may give for setting a learner's status by hand.
var ReasonCodes = []string{"Technical Issue", "Power Outage", "Medical Excuse", "School Event", guardianNote}

// guardianNote is the reason of an absence a parent explained on their Attendance page.
const guardianNote = "Guardian Note"

// Photos signs links to people's profile photos (media.PhotoLinks), read on the connection of q.
type Photos interface {
	LinksOn(ctx context.Context, q *dbgen.Queries, users []int64) (map[int64]string, error)
}

// Handler serves the post-class register.
type Handler struct {
	pool        *pgxpool.Pool
	photos      Photos
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

// NewHandler serves the register from pool; photos may be nil (no profile photos are shown).
func NewHandler(pool *pgxpool.Pool, photos Photos, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, photos: photos, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathRegister, h.get)
		r.Put(pathSession, h.save)
		r.Get(pathReport, h.report)
		r.Get(pathReview, h.review)
	})
}

// db is a pool or a transaction.
type db interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

var errNotFound = errors.New("no such live class")

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ws, ok := teacherscope.ResolveOrWrite(ctx, dbgen.New(h.pool), w, r, user)
	if !ok {
		return
	}
	var sessionID int64
	if raw := r.URL.Query().Get("session"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "bad_request", "session must be a live class's number.")
			return
		}
		sessionID = id
	} else {
		id, err := latestSession(ctx, h.pool, user.ID, ws, h.now())
		if errors.Is(err, errNotFound) {
			httpx.WriteJSON(w, http.StatusOK, Register{Students: []Row{}, ReasonCodes: ReasonCodes})
			return
		}
		if err != nil {
			failed(w, "find the latest live class", err)
			return
		}
		sessionID = id
	}
	meta, ok := h.allowed(w, r, h.pool, ws, sessionID)
	if !ok {
		return
	}
	reg, err := h.load(ctx, h.pool, meta)
	if err != nil {
		failed(w, "load the register", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, reg)
}

// allowed loads the session if the signed-in user is its class's teacher or one of its school's leaders,
// and it belongs to the workspace the request is for (a class's live class is never in the personal one).
func (h *Handler) allowed(w http.ResponseWriter, r *http.Request, q db, ws teacherscope.Workspace, sessionID int64) (sessionMeta, bool) {
	ctx := r.Context()
	meta, err := loadMeta(ctx, q, sessionID)
	if err == nil && ws.Filter != teacherscope.All && meta.school != ws.School() {
		err = errNotFound
	}
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That live class doesn't exist.")
		return meta, false
	}
	if err != nil {
		failed(w, "load the live class", err)
		return meta, false
	}
	user := identity.UserFrom(ctx)
	if meta.teacher == user.ID {
		return meta, true
	}
	led, err := dbgen.New(h.pool).StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: user.ID, StaffRoles: roles.Leaders})
	if err != nil {
		failed(w, "load the schools you lead", err)
		return meta, false
	}
	for _, school := range led {
		if school == meta.school {
			return meta, true
		}
	}
	httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the class's teacher and the school's leaders see its register.")
	return meta, false
}

// allowedHere is allowed for the workspace the request names.
func (h *Handler) allowedHere(w http.ResponseWriter, r *http.Request, q db, sessionID int64) (sessionMeta, bool) {
	ws, ok := teacherscope.ResolveOrWrite(r.Context(), dbgen.New(h.pool), w, r, identity.UserFrom(r.Context()))
	if !ok {
		return sessionMeta{}, false
	}
	return h.allowed(w, r, q, ws, sessionID)
}

func failed(w http.ResponseWriter, action string, err error) {
	slog.Error("teacherattendance: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
