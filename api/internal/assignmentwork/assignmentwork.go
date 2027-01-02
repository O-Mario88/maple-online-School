// Package assignmentwork serves a learner's Assignment Workspace: one piece of work with its instructions, the
// solution they type, the pages they scan, the files and spoken explanation they add, and handing it all in. What is
// handed in is kept as it was at that moment, and is what the teacher who set the work reads.
package assignmentwork

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

const (
	pathAssignments = "/api/v1/learner/assignments/"
	pathSubmissions = "/api/v1/teacher/submissions/"

	learnerRole = "student"
)

// Handler serves the workspace.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	files       *media.Signer
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// WithLibrary signs the links to library files a teacher attached.
func (h *Handler) WithLibrary(files *media.Signer) *Handler {
	return &Handler{pool: h.pool, requireUser: h.requireUser, files: files}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathAssignments+"{ref}/work/", h.getWork)
		r.Put(pathAssignments+"{ref}/work/", h.saveWork)
		r.Post(pathAssignments+"{ref}/start/", h.start)
		r.Post(pathAssignments+"{ref}/submit/", h.submit)
		r.Put(pathAssignments+"{ref}/reflection/", h.reflect)
		r.Post(pathAssignments+"{ref}/uploads/", h.upload)
		r.Get(pathAssignments+"{ref}/uploads/{upload}/", h.openUpload)
		r.Delete(pathAssignments+"{ref}/uploads/{upload}/", h.removeUpload)
		r.Get(pathAssignments+"{ref}/files/{key}/", h.openFile)
		r.Get(pathAssignments+"{ref}/attempts/{n}/files/{key}", h.openAttemptFile)
		r.Get(pathSubmissions+"{id}/files/{key}", h.openSubmittedFile)
		r.Get(pathSubmissions+"{id}/attempts/{n}/files/{key}", h.openTeacherAttemptFile)
		r.Get(pathSubmissions+"{id}/returns/{return}/files/{key}", h.openReturnedFile)
	})
}

func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Assignments are for learners.")
		return user, false
	}
	return user, true
}

// refusal is why the work can't be changed as asked, told to the learner.
type refusal struct {
	status       int
	code, detail string
	missing      []string
}

func (e refusal) Error() string { return e.detail }

var (
	errMarked     = refusal{status: http.StatusConflict, code: "marked", detail: "This work has been marked, so it can't be changed."}
	errNoAttempts = refusal{status: http.StatusConflict, code: "no_attempts", detail: "You have used all your attempts for this assignment."}
	errWithdrawn  = refusal{status: http.StatusConflict, code: "withdrawn", detail: "Your teacher withdrew this work, so there is nothing to hand in."}
	errUnchanged  = refusal{status: http.StatusConflict, code: "unchanged", detail: "This is the work your teacher returned. Make the changes they asked for, then hand it in."}
	errReviewing  = refusal{status: http.StatusConflict, code: "reviewing", detail: "You have read a classmate's work, so yours can't be handed in again unless your teacher returns it."}
	errPaper      = refusal{status: http.StatusConflict, code: "paper", detail: "This is a past paper. Open it to sit it and hand it in."}
	errClosed     = refusal{status: http.StatusConflict, code: "closed", detail: "The time for handing in this assignment has passed."}
)

// fail answers err: the learner's own reason when there is one, else an apology with the cause kept in the log.
func fail(w http.ResponseWriter, doing string, err error) {
	var no refusal
	switch {
	case errors.As(err, &no):
		body := map[string]any{"detail": no.detail, "code": no.code}
		if no.missing != nil {
			body["missing"] = no.missing
		}
		httpx.WriteJSON(w, no.status, body)
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That assignment isn't one of yours.")
	default:
		slog.Error("assignment work: "+doing, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
	}
}
