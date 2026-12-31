// Package schoolreportcards serves School admin › Report Cards (docs/school-report-cards.md): a class's marks by
// subject, entered on the page or from a spreadsheet, moderated and signed off, then published as report cards that
// parents are told about and that carry a Maple Learning Passport verification.
//
// Marks are grading_subjectgrade rows and cards grading_reportcard rows, the records the parent term report and the
// learner's portfolio already read (internal/reports). A homeroom class's mark names its subject.
package schoolreportcards

import (
	"context"
	"crypto/ed25519"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/reportrights"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
)

const basePath = "/api/v1/schools/{school}/report-cards/"

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	passport    ed25519.PrivateKey
	files       files
	appURL      string
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// WithApp is the app's address, which a printed card's QR code opens.
func (h *Handler) WithApp(url string) *Handler {
	h.appURL = url
	return h
}

// WithPassportKey is the Ed25519 key published cards are signed with for the Maple Learning Passport. Without one,
// publishing is refused.
func (h *Handler) WithPassportKey(key ed25519.PrivateKey) *Handler {
	h.passport = key
	return h
}

// WithFiles signs links to the signatures and seal report cards show.
func (h *Handler) WithFiles(f files) *Handler {
	h.files = f
	return h
}

func (h *Handler) Mount(r chi.Router) {
	r.With(httpx.RateLimit(verifyLimit, time.Minute)).Get(verifyPath, h.verify)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Put(basePath+"marks/", h.saveMarks)
		r.Post(basePath+"marks/import/", h.importMarks)
		r.Get(basePath+"marks.csv", h.exportMarks)
		r.Post(basePath+"moderations/", h.moderate)
		r.Post(basePath+"signoffs/", h.signOff)
		r.Post(basePath+"publish/", h.publish)
		r.Post(basePath+"corrections/", h.correct)
		r.Put(basePath+"stamps/", h.setStamp)
		r.Get(basePath+"cards/{student}/", h.cardPage)
		r.Get(basePath+"cards/{student}.pdf", h.cardPDF)
		r.Get(familyPath+"{id}.pdf", h.familyPDF)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// refusal is an answer worded for the person.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) refusal {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

var (
	errNotStaff     = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders and teachers keep its report cards."}
	errNotYours     = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders, the class teacher and the subject's teacher enter these marks."}
	errNotSupported = refusal{status: http.StatusForbidden, code: "not_supported", detail: "You can comment only on learners who took your assignments, exercises, projects or Study Squad in this subject this term. Nothing was saved."}
	errNoClass      = refusal{status: http.StatusNotFound, code: "not_found", detail: "That class isn't at your school."}
	errNoTerm       = invalid("Add a term to the school year first.")
	errNoSubject    = invalid("That subject isn't taught to this class this term.")
	errNotEnroled   = invalid("Every learner must be in the class.")
	errPublished    = refusal{status: http.StatusConflict, code: "published", detail: "This learner's report card is published, so the term's marks are locked."}
)

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var r refusal
	if errors.As(err, &r) {
		httpx.WriteError(w, r.status, r.code, r.detail)
		return
	}
	if schoolterm.Refused(w, err) {
		return
	}
	slog.Error("school report cards", "action", action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// viewer is the signed-in person at the school in the path: a leader, or a teacher there.
type viewer struct {
	id, school int64
	leader     bool
	roles      []string
}

// moderators change marks in moderation and sign it off, as Settings' "Moderate and approve marks" allows.
var moderators = []string{"headteacher", "deputy", "dos", "exam_officer"}

// approvers give the head teacher's approval.
var approvers = []string{"headteacher", "deputy"}

func (v viewer) is(any []string) bool {
	for _, r := range v.roles {
		if slices.Contains(any, r) {
			return true
		}
	}
	return false
}

func (h *Handler) staff(r *http.Request) (viewer, error) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		return viewer{}, errNotStaff
	}
	v := viewer{id: identity.UserFrom(r.Context()).ID, school: school}
	if err := h.pool.QueryRow(r.Context(), `SELECT coalesce(array_agg(role::text), '{}') FROM institutions_institutionmembership
		WHERE user_id = $1 AND institution_id = $2 AND status = 'active'`, v.id, school).Scan(&v.roles); err != nil {
		return viewer{}, fmt.Errorf("the person's position: %w", err)
	}
	v.leader = v.is(roles.Leaders)
	if !v.leader && !v.is(roles.Teachers) {
		return viewer{}, errNotStaff
	}
	return v, nil
}

// classRole is what the viewer may do in a class: everything as a leader or its class teacher, or the subjects they
// teach it. The teacher of a subject's class is that subject's teacher.
type classRole struct {
	all      bool
	subjects map[int64]bool
}

func (c classRole) sees() bool               { return c.all || len(c.subjects) > 0 }
func (c classRole) marks(subject int64) bool { return c.all || c.subjects[subject] }

func (v viewer) in(ctx context.Context, tx pgx.Tx, class, term int64) (classRole, error) {
	if v.leader {
		return classRole{all: true}, nil
	}
	var classTeacher bool
	var own *int64
	if err := tx.QueryRow(ctx, `SELECT c.teacher_id = $2, i.subject_id FROM classes_class c
		LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1`, class, v.id).Scan(&classTeacher, &own); err != nil {
		return classRole{}, fmt.Errorf("the class teacher: %w", err)
	}
	if classTeacher && own == nil {
		return classRole{all: true}, nil
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT subject_id FROM scheduling_timetableslot
		WHERE assigned_class_id = $1 AND term_id = $2 AND teacher_id = $3 AND subject_id IS NOT NULL AND is_active`, class, term, v.id)
	if err != nil {
		return classRole{}, fmt.Errorf("the teacher's subjects: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return classRole{}, fmt.Errorf("the teacher's subjects: %w", err)
	}
	role := classRole{subjects: map[int64]bool{}}
	if classTeacher {
		role.subjects[*own] = true
	}
	for _, id := range ids {
		role.subjects[id] = true
	}
	return role, nil
}

// read runs fn in a read-only transaction, so the page is one consistent view.
func (h *Handler) read(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return pgx.BeginTxFunc(ctx, h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly, IsoLevel: pgx.RepeatableRead}, fn)
}

// change runs fn in a transaction holding the class's report lock, so marks, sign-offs and publishing don't race.
func (h *Handler) change(ctx context.Context, class int64, fn func(tx pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := reportrights.LockClass(ctx, tx, class); err != nil {
			return err
		}
		return fn(tx)
	})
}

func queryID(r *http.Request, name string) int64 {
	id, err := strconv.ParseInt(r.URL.Query().Get(name), 10, 64)
	if err != nil || id < 0 {
		return 0
	}
	return id
}
