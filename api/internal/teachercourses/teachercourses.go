// Package teachercourses serves Teacher › Course editor (docs/teacher-course-builder.md): the course a teacher writes,
// with its modules and lessons in order, each lesson's content, and its publishing. Only the course's teacher reads
// or changes it; anyone else is told there is no such course.
package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath   = "/api/v1/teacher/courses/"
	coursePath = basePath + "{id}/"
	modulePath = basePath + "modules/{id}/"
	lessonPath = basePath + "lessons/{id}/"
	filePath   = basePath + "files/{id}/"
)

type Handler struct {
	pool        *pgxpool.Pool
	gate        *access.Gate
	writer      messages.TeacherWriter
	requireUser func(http.Handler) http.Handler
	blobs       media.Blobs
	links       *media.Signer
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, gate: access.NewGate(pool), writer: messages.NewPostgresStore(pool), requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	// A file's signed link is its own key, so learners and the reader open it without a session.
	r.Get(filePath+"download/", h.serveFile)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.list)
		r.Post(basePath, h.create)
		r.Get(basePath+"studio/", h.studioChoices)
		r.Post(basePath+"studio/", h.studioBuild)
		r.Get(coursePath, h.get)
		r.Patch(coursePath, h.setup)
		r.Post(coursePath+"duplicate/", h.duplicate)
		r.Post(coursePath+"publish/", h.publish)
		r.Post(coursePath+"modules/", h.addModule)
		r.Post(coursePath+"order/", h.order)
		r.Put(coursePath+"objectives/", h.putObjectives)
		r.Get(coursePath+"files/", h.files)
		r.Post(coursePath+"files/", h.upload)
		r.Delete(filePath, h.removeFile)
		r.Patch(modulePath, h.renameModule)
		r.Delete(modulePath, h.removeModule)
		r.Post(modulePath+"lessons/", h.addLesson)
		r.Get(lessonPath, h.getLesson)
		r.Patch(lessonPath, h.editLesson)
		r.Put(lessonPath+"blocks/", h.putBlocks)
		r.Put(lessonPath+"questions/", h.putQuestions)
		r.Delete(lessonPath, h.removeLesson)
		r.Get(learnerCoursePath, h.learnerCourse)
		r.Get(learnerLessonPath, h.learnerLesson)
		r.Put(learnerLessonPath+"opened/", h.openLesson)
		r.Put(learnerLessonPath+"notes-read/", h.readNotes)
		r.Put(learnerLessonPath+"progress/", h.watch)
		r.With(identity.RateLimit(messages.FaultsAMinute, time.Minute)).Post(learnerLessonPath+"video-fault/", h.videoFault)
		r.Post(learnerLessonPath+"check/", h.pick)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// refusal is an answer the teacher is given in words, with its status.
type refusal struct {
	status       int
	code, detail string
}

func (r refusal) Error() string { return r.detail }

var (
	errNotTeacher  = refusal{http.StatusForbidden, "forbidden", "Only teachers write courses."}
	errNoCourse    = refusal{http.StatusNotFound, "not_found", "There is no such course."}
	errNoModule    = refusal{http.StatusNotFound, "not_found", "There is no such module."}
	errNoLesson    = refusal{http.StatusNotFound, "not_found", "There is no such lesson."}
	errLastLesson  = refusal{http.StatusConflict, "last_lesson", "A course needs at least one lesson."}
	errBadOrder    = refusal{http.StatusBadRequest, "invalid_order", "Give every module of the course, each with every one of its lessons, once."}
	errBadJSON     = refusal{http.StatusBadRequest, "invalid_json", "Send the change as JSON."}
	errTitleNeeded = refusal{http.StatusBadRequest, "invalid_title", "Give it a title."}
)

func invalid(detail string) refusal {
	return refusal{http.StatusBadRequest, "invalid", detail}
}

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var r refusal
	if errors.As(err, &r) {
		httpx.WriteError(w, r.status, r.code, r.detail)
		return
	}
	slog.Error("teacher courses", "action", action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// teacher is the signed-in person, if they teach: a teacher's account, or a teaching position at a school.
func (h *Handler) teacher(r *http.Request) (int64, error) {
	user := identity.UserFrom(r.Context())
	if user.Role == "teacher" {
		return user.ID, nil
	}
	var staff bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE user_id = $1 AND status = 'active' AND role = ANY($2))`, user.ID, roles.Staff).Scan(&staff); err != nil {
		return 0, fmt.Errorf("the person's position: %w", err)
	}
	if !staff {
		return 0, errNotTeacher
	}
	return user.ID, nil
}

// pathID is the {id} in the path, or 0.
func pathID(r *http.Request) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0
	}
	return id
}

// decode reads the request's JSON into dst.
func decode(r *http.Request, dst any) error {
	if err := httpx.DecodeJSON(r, dst); err != nil {
		return errBadJSON
	}
	return nil
}

// title trims a title and refuses one that is empty or longer than max.
func title(raw string, max int) (string, error) {
	t := strings.TrimSpace(raw)
	if t == "" {
		return "", errTitleNeeded
	}
	if len([]rune(t)) > max {
		return "", invalid(fmt.Sprintf("Keep the title to %d characters.", max))
	}
	return t, nil
}

// change runs fn in a transaction holding the teacher's course row, so two edits of one course go one after the other.
// The course is found by a module or lesson id when kind says so.
func (h *Handler) change(ctx context.Context, teacher int64, kind string, id int64, fn func(tx pgx.Tx, course int64) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		course, err := owned(ctx, tx, teacher, kind, id, true)
		if err != nil {
			return err
		}
		if err := fn(tx, course); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET updated_at = now() WHERE id = $1`, course); err != nil {
			return fmt.Errorf("touch the course: %w", err)
		}
		return nil
	})
}

// read runs fn in a read-only transaction, so the course is one consistent view.
func (h *Handler) read(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return pgx.BeginTxFunc(ctx, h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly, IsoLevel: pgx.RepeatableRead}, fn)
}

// owned is the course the teacher owns that holds the course, module or lesson with the id; anything else is not
// found. lock holds the course row for the transaction.
func owned(ctx context.Context, tx pgx.Tx, teacher int64, kind string, id int64, lock bool) (int64, error) {
	var query string
	var missing error
	switch kind {
	case "module":
		query, missing = `SELECT c.id FROM teacher_courses c JOIN teacher_course_modules m ON m.course_id = c.id
			WHERE m.id = $1 AND c.teacher_id = $2`, errNoModule
	case "lesson":
		query, missing = `SELECT c.id FROM teacher_courses c JOIN teacher_course_modules m ON m.course_id = c.id
			JOIN teacher_course_lessons l ON l.module_id = m.id WHERE l.id = $1 AND c.teacher_id = $2`, errNoLesson
	default:
		query, missing = `SELECT c.id FROM teacher_courses c WHERE c.id = $1 AND c.teacher_id = $2`, errNoCourse
	}
	if lock {
		query += " FOR UPDATE OF c"
	}
	var course int64
	err := tx.QueryRow(ctx, query, id, teacher).Scan(&course)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, missing
	}
	if err != nil {
		return 0, fmt.Errorf("find the %s: %w", kind, err)
	}
	return course, nil
}
