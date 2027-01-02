package promotion

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolacademics"
)

const (
	classPath = "/api/v1/schools/{school}/promotion/classes/{class}/"
	rulesPath = "/api/v1/schools/{school}/promotion/rules/{level}/"
	// maxSaved is how many learners one save carries: a class, with room to spare.
	maxSaved = 500
)

// Handler serves class promotion.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	steps       nextsteps.Lifter
}

// NewHandler serves promotion from pool.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(overviewPath, h.overview)
		r.Get(classPath, h.review)
		r.Put(classPath+"recommendations/", h.recommend)
		r.Post(classPath+"steps/", h.step)
		r.Get(rulesPath, h.rules)
		r.Put(rulesPath, h.setRules)
		r.Get(laterPath, h.laterChecks)
		r.Put(laterPath, h.setLaterChecks)
		r.Get(classPath+"learners/{learner}/study/", h.studyOf)
		r.Get(requestsPath, h.requests)
		r.Put(requestsPath+"{request}/", h.answerRequest)
		r.Get(ownPath, h.own)
		r.Get(familyPath, h.family)
		r.Post(familyPath+"review-request/", h.ask)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.msg)
		return
	}
	slog.ErrorContext(r.Context(), "promotion", "path", r.URL.Path, "error", err)
	httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Something went wrong. Try again.")
}

func pathID(r *http.Request, name string) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func (h *Handler) person(r *http.Request) (person, int64, error) {
	school := pathID(r, "school")
	p, err := who(r.Context(), h.pool, school, identity.UserFrom(r.Context()).ID)
	if err == nil && !p.is(roles.Leaders) && !p.is(roles.Teachers) {
		err = errNotYours
	}
	return p, school, err
}

func (h *Handler) review(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	h.answer(w, r, p, school)
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request, p person, school int64) {
	out, err := open(r.Context(), h.pool, p, school, pathID(r, "class"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) recommend(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Learners []recommendationIn `json:"learners"`
	}
	h.change(w, r, &in, func(tx pgx.Tx, p person, school int64) error {
		if len(in.Learners) == 0 || len(in.Learners) > maxSaved {
			return invalid("Send the learners and what you recommend for each.")
		}
		return recommendFor(r.Context(), tx, p, school, pathID(r, "class"), in.Learners)
	})
}

func (h *Handler) step(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Step string `json:"step"`
		Note string `json:"note"`
	}
	h.change(w, r, &in, func(tx pgx.Tx, p person, school int64) error {
		return take(r.Context(), tx, p, school, pathID(r, "class"), in.Step, in.Note)
	})
}

// change reads the request into in, makes the change whole or not at all, and answers with the review as it then is.
func (h *Handler) change(w http.ResponseWriter, r *http.Request, in any, do func(pgx.Tx, person, int64) error) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	if err := httpx.DecodeJSON(r, in); err != nil {
		fail(w, r, invalid("Send the change as JSON."))
		return
	}
	if err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error { return do(tx, p, school) }); err != nil {
		fail(w, r, err)
		return
	}
	h.answer(w, r, p, school)
}

// Rules are a class level's targets. Version 0 is Maple's own.
type Rules struct {
	Targets
	SubjectIDs []int64 `json:"subject_ids"`
	Version    int     `json:"version"`
	CanChange  bool    `json:"can_change"`
	// Subjects are those taught to the level; Core says every learner takes one, so it counts where SubjectIDs is null.
	Subjects []RuleSubject `json:"subjects"`
}

// RuleSubject is a subject the school could make compulsory for promotion.
type RuleSubject struct {
	SubjectID int64  `json:"subject_id"`
	Name      string `json:"name"`
	Core      bool   `json:"core"`
}

func (h *Handler) rules(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	h.answerRules(w, r, p, school)
}

func (h *Handler) answerRules(w http.ResponseWriter, r *http.Request, p person, school int64) {
	targets, id, version, err := rulesOf(r.Context(), h.pool, school, pathID(r, "level"))
	if err != nil {
		fail(w, r, err)
		return
	}
	out := Rules{Targets: targets, Version: version, CanChange: p.is(ruleMakers), Subjects: []RuleSubject{}}
	taught, err := schoolacademics.SubjectClasses(r.Context(), h.pool, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	for _, c := range taught {
		if c.ClassLevelID != pathID(r, "level") {
			continue
		}
		if at := slices.IndexFunc(out.Subjects, func(s RuleSubject) bool { return s.SubjectID == c.SubjectID }); at >= 0 {
			out.Subjects[at].Core = out.Subjects[at].Core || c.Core
			continue
		}
		out.Subjects = append(out.Subjects, RuleSubject{SubjectID: c.SubjectID, Name: c.Subject, Core: c.Core})
	}
	slices.SortFunc(out.Subjects, func(a, b RuleSubject) int { return strings.Compare(a.Name, b.Name) })
	if id != nil {
		if err := h.pool.QueryRow(r.Context(), `SELECT subject_ids FROM promotion_policies WHERE id = $1`, *id).Scan(&out.SubjectIDs); err != nil {
			fail(w, r, fmt.Errorf("the compulsory subjects: %w", err))
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) setRules(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err == nil && !p.is(ruleMakers) {
		err = errNotRules
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	var in struct {
		Targets
		SubjectIDs []int64 `json:"subject_ids"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("Send the targets as JSON."))
		return
	}
	for _, n := range []int{in.Average, in.Outcomes, in.Compulsory, in.Projects, in.Assessments} {
		if n < 0 || n > 100 {
			fail(w, r, invalid("Each target is a percentage from 0 to 100."))
			return
		}
	}
	level := pathID(r, "level")
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		// One person at a time changes a school's rules, so two saves never take the same version.
		if _, err := tx.Exec(r.Context(), `SELECT 1 FROM institutions_institution WHERE id = $1 FOR UPDATE`, school); err != nil {
			return fmt.Errorf("hold the school's rules: %w", err)
		}
		tag, err := tx.Exec(r.Context(), `INSERT INTO promotion_policies (school_id, class_level_id, version, average, outcomes, compulsory, projects, assessments, subject_ids, set_by)
			SELECT $1, $2, COALESCE((SELECT max(version) FROM promotion_policies WHERE school_id = $1 AND class_level_id = $2), 0) + 1, $3, $4, $5, $6, $7, $8, $9
			 WHERE EXISTS (SELECT 1 FROM classes_class WHERE institution_id = $1 AND class_level_id = $2 AND is_stream)
			   AND NOT EXISTS (SELECT 1 FROM unnest($8::bigint[]) AS x(id) WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionsubject o WHERE o.institution_id = $1 AND o.subject_id = x.id))`,
			school, level, in.Average, in.Outcomes, in.Compulsory, in.Projects, in.Assessments, in.SubjectIDs, p.id)
		if err != nil {
			return fmt.Errorf("keep the rules: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return invalid("Choose a class the school has, and subjects it offers.")
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.answerRules(w, r, p, school)
}
