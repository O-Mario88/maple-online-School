// Package classresults is how a teacher's classes did on each test, assignment, past paper, activity, project and
// exercise, question by question (Edwin's continuous assessment brief, 1 January 2027, and his answers of 2 January).
// It only reads marks that were given and sent. Nothing here changes a mark, and a learner who was not marked is left
// out of every figure, never counted as nought.
package classresults

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathResults = "/api/v1/teacher/results/"
	pathOne     = pathResults + "{key}/"
	pathStudy   = "/api/v1/teacher/study-options/"
	pathCheck   = pathOne + "questions/{part}/check/"
	// The classes by topic, and one topic by its outcomes.
	pathOutcomes = "/api/v1/teacher/outcomes/"
	pathTopic    = pathOutcomes + "{topic}/"
	pathSupport  = "/api/v1/teacher/support/"
	pathHelps    = "/api/v1/teacher/what-helps/"

	maxClasses = 40
)

// Class is one of the teacher's classes in this workspace.
type Class struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	Level    string `json:"level"`
	Subject  string `json:"subject"`
	Learners int    `json:"learners"`
}

// Term is one of the school's terms that has begun.
type Term struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Year   string `json:"year"`
	Starts string `json:"starts"`
	Ends   string `json:"ends"`
	Active bool   `json:"active"`
}

// Assessment is a piece of work the classes did.
type Assessment struct {
	Key     string    `json:"key"`
	Kind    string    `json:"kind"`
	Title   string    `json:"title"`
	Subject string    `json:"subject"`
	Topics  []string  `json:"topics"`
	SetAt   time.Time `json:"set_at"`
	// MarkedAt is when the newest of its marks was given, null before the first.
	MarkedAt *time.Time `json:"marked_at"`
	// Learners is how many were given it. Summary counts only those who were marked.
	Learners int     `json:"learners"`
	Summary  Summary `json:"summary"`
	topicIDs []int64
}

// List is GET pathResults.
type List struct {
	Classes     []Class      `json:"classes"`
	Terms       []Term       `json:"terms"`
	Assessments []Assessment `json:"assessments"`
}

// Detail is GET pathOne.
type Detail struct {
	Assessment
	// Classes is every one of the teacher's classes that had the work, whichever of them these results are for.
	Classes []Class `json:"classes"`
	// Rubric is whether the lines are a rubric's criteria rather than questions.
	Rubric    bool            `json:"rubric"`
	Questions []PartResult    `json:"questions"`
	Results   []LearnerResult `json:"results"`
}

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
		r.Get(pathResults, h.list)
		r.Get(pathOne, h.one)
		r.Put(pathCheck, h.check)
		r.Get(pathStudy, h.study)
		r.Get(pathOutcomes, h.outcomes)
		r.Get(pathTopic, h.topic)
		r.Get(pathSupport, h.support)
		r.Get(pathHelps, h.helps)
	})
}

var errNotTheirs = errors.New("not one of the teacher's classes")

// scope is the classes the request is about: those it names, or every one of the teacher's here. Naming one that isn't
// theirs refuses the whole request, so nobody reads another teacher's class by its number.
func (h *Handler) scope(w http.ResponseWriter, r *http.Request) (teacher int64, all []Class, chosen []int64, ok bool) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ws, ok := teacherscope.ResolveOrWrite(ctx, dbgen.New(h.pool), w, r, user)
	if !ok {
		return 0, nil, nil, false
	}
	all, err := h.classes(ctx, user.ID, ws.Filter)
	if err != nil {
		failed(w, err)
		return 0, nil, nil, false
	}
	if chosen, err = choose(all, r.URL.Query().Get("classes")); err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That class isn't one of yours.")
		return 0, nil, nil, false
	}
	return user.ID, all, chosen, true
}

func choose(all []Class, asked string) ([]int64, error) {
	chosen := []int64{}
	if strings.TrimSpace(asked) == "" {
		for _, c := range all {
			chosen = append(chosen, c.ID)
		}
		return chosen, nil
	}
	names := strings.Split(asked, ",")
	if len(names) > maxClasses {
		return nil, errNotTheirs
	}
	for _, name := range names {
		id, err := strconv.ParseInt(strings.TrimSpace(name), 10, 64)
		if err != nil || !slices.ContainsFunc(all, func(c Class) bool { return c.ID == id }) {
			return nil, errNotTheirs
		}
		if !slices.Contains(chosen, id) {
			chosen = append(chosen, id)
		}
	}
	return chosen, nil
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, classes, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	out := List{Classes: classes}
	var err error
	if out.Terms, err = h.terms(ctx, chosen); err != nil {
		failed(w, err)
		return
	}
	during, ok := termOf(w, r, out.Terms)
	if !ok {
		return
	}
	if out.Assessments, err = h.assessments(ctx, scopeOf{teacher: teacher, classes: chosen}, during); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// termOf is the term asked for, nil for every one.
func termOf(w http.ResponseWriter, r *http.Request, terms []Term) (*Term, bool) {
	raw := r.URL.Query().Get("term")
	if raw == "" {
		return nil, true
	}
	for _, t := range terms {
		if strconv.FormatInt(t.ID, 10) == raw {
			return &t, true
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That term isn't one of the school's.")
	return nil, false
}

func (h *Handler) one(w http.ResponseWriter, r *http.Request) {
	teacher, all, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	h.show(w, r, scopeOf{teacher: teacher, classes: chosen, key: chi.URLParam(r, "key")}, all)
}

func (h *Handler) show(w http.ResponseWriter, r *http.Request, in scopeOf, all []Class) {
	d, err := h.detail(r.Context(), in)
	if err != nil {
		failed(w, err)
		return
	}
	if d == nil {
		noWork(w)
		return
	}
	if d.Classes, err = h.had(r.Context(), in, all); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, d)
}

// detail is one piece of work's results, nil where the classes have none of that key.
func (h *Handler) detail(ctx context.Context, in scopeOf) (*Detail, error) {
	works, err := h.assessments(ctx, in, nil)
	if err != nil || in.key == "" || len(works) == 0 {
		return nil, err
	}
	people, err := h.people(ctx, in)
	if err != nil {
		return nil, err
	}
	m, err := h.marks(ctx, in, people)
	if err != nil {
		return nil, err
	}
	fine, err := h.fine(ctx, in)
	if err != nil {
		return nil, err
	}
	d := Detail{Assessment: works[0], Rubric: m.rubric}
	d.Summary, d.Questions, d.Results = analyse(people, m.parts, m.results, fine)
	return &d, h.place(ctx, in.key, d.Questions)
}

// check keeps a teacher's word that a question is fine for these classes, or takes it back.
func (h *Handler) check(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, all, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	var body struct {
		Fine bool `json:"fine"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether the question is fine.")
		return
	}
	in, question := scopeOf{teacher: teacher, classes: chosen, key: chi.URLParam(r, "key")}, chi.URLParam(r, "part")
	d, err := h.detail(ctx, in)
	if err != nil {
		failed(w, err)
		return
	}
	if d == nil || !slices.ContainsFunc(d.Questions, func(q PartResult) bool { return q.Key == question }) {
		noWork(w)
		return
	}
	if _, err := h.pool.Exec(ctx, `INSERT INTO class_question_checks (class_id, work, part, checked_by, fine) SELECT c, $2, $3, $4, $5 FROM unnest($1::bigint[]) c
		ON CONFLICT (class_id, work, part) DO UPDATE SET checked_by = EXCLUDED.checked_by, checked_at = now(), fine = EXCLUDED.fine`,
		chosen, in.key, question, teacher, body.Fine); err != nil {
		failed(w, fmt.Errorf("keep that the question was looked at: %w", err))
		return
	}
	h.show(w, r, in, all)
}

// fine is the questions found fine in every one of the classes.
func (h *Handler) fine(ctx context.Context, in scopeOf) (map[string]bool, error) {
	rows, err := h.pool.Query(ctx, `SELECT part FROM class_question_checks WHERE class_id = ANY($1) AND work = $2 AND fine
		GROUP BY part HAVING count(*) = cardinality($1::bigint[])`, in.classes, in.key)
	if err != nil {
		return nil, fmt.Errorf("the questions looked at: %w", err)
	}
	parts, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("the questions looked at: %w", err)
	}
	out := make(map[string]bool, len(parts))
	for _, p := range parts {
		out[p] = true
	}
	return out, nil
}

func noWork(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "There are no results for that work in your classes.")
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("class results", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
