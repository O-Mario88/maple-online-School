// Package studyrecs is Maple's targeted study recommendations (Edwin's brief, 18 Dec 2026): a teacher who
// teaches a learner recommends exactly what to study for a skill; the learner's plan puts it in order with
// everything else by Maple's fixed rules; an approved parent gets a practical way to help; the teacher sees what
// happened and the barriers raised. No AI touches it, and nothing a learner or parent says changes a mark.
package studyrecs

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
)

const (
	pathTeacher  = "/api/v1/teacher/study-recommendations/"
	pathPreview  = pathTeacher + "preview/"
	pathOne      = pathTeacher + "{rec}/"
	pathOutcomes = pathTeacher + "{rec}/outcomes/"
	pathLearner  = "/api/v1/learner/study-recommendations/"
	pathEvents   = pathLearner + "{rec}/events/"
	pathSupport  = "/api/v1/parent/children/{id}/study-support/"
	pathAct      = pathSupport + "{rec}/{action}/"
)

// Handler serves the study recommendation endpoints.
type Handler struct {
	store       *Store
	pool        *pgxpool.Pool
	ranker      *Ranker
	requireUser func(http.Handler) http.Handler
	suggest     nextsteps.Reader
}

// NewHandler serves study recommendations from pool, ranking plans with ranker.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, ranker *Ranker) *Handler {
	return &Handler{store: &Store{pool: pool}, pool: pool, ranker: ranker, requireUser: requireUser}
}

// WithSuggestions adds what the learner's own marked work and practice suggest to the study teachers set.
func (h *Handler) WithSuggestions(read nextsteps.Reader) *Handler {
	h.suggest = read
	return h
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Post(pathPreview, h.preview)
		r.Post(pathTeacher, h.publish)
		r.Get(pathTeacher, h.mine)
		r.Patch(pathOne, h.edit)
		r.Get(pathOutcomes, h.outcomes)
		r.Get(pathLearner, h.plan)
		r.Post(pathEvents, h.event)
		r.Get(pathSupport, h.support)
		r.Post(pathAct, h.act)
	})
}

func role(w http.ResponseWriter, r *http.Request, want, detail string) (identity.User, bool) {
	u := identity.UserFrom(r.Context())
	if u.Role != want {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", detail)
		return identity.User{}, false
	}
	return u, true
}

func teacher(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	return role(w, r, "teacher", "Only a teacher can recommend study.")
}

func recID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "rec"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That recommendation wasn't found.")
		return 0, false
	}
	return id, true
}

const (
	nobodyCode  = "no_learners"
	nobodyWords = "None of the chosen learners can receive it."
)

// nobody answers study that no chosen learner can receive, and why each of them can't.
type nobody struct {
	Detail   string      `json:"detail"`
	Code     string      `json:"code"`
	Excluded []recipient `json:"excluded"`
}

// fail writes the answer for a store error.
func fail(w http.ResponseWriter, err error) {
	var bad inputError
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", string(bad))
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That recommendation wasn't found.")
	case errors.Is(err, errStale):
		httpx.WriteError(w, http.StatusConflict, "stale", "It was changed since you opened it. Reload and try again.")
	case errors.Is(err, errNobody):
		httpx.WriteError(w, http.StatusBadRequest, nobodyCode, nobodyWords)
	default:
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

func decode(w http.ResponseWriter, r *http.Request, dst any) bool {
	if err := httpx.DecodeJSON(r, dst); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
		return false
	}
	return true
}

func (h *Handler) preview(w http.ResponseWriter, r *http.Request) {
	u, ok := teacher(w, r)
	var in Input
	if !ok || !decode(w, r, &in) {
		return
	}
	out, err := h.store.Preview(r.Context(), u.ID, in)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	u, ok := teacher(w, r)
	if !ok {
		return
	}
	key := strings.TrimSpace(r.Header.Get(idempotency.Header))
	if key == "" || len(key) > maxEventKey {
		httpx.WriteError(w, http.StatusBadRequest, "idempotency_key", "Send an Idempotency-Key so a retry can't publish twice.")
		return
	}
	var in Input
	if !decode(w, r, &in) {
		return
	}
	out, err := h.store.Publish(r.Context(), u.ID, u.FullName, key, in)
	if errors.Is(err, errNobody) {
		httpx.WriteJSON(w, http.StatusBadRequest, nobody{Detail: nobodyWords, Code: nobodyCode, Excluded: nonNil(out.Excluded)})
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	u, ok := teacher(w, r)
	if !ok {
		return
	}
	out, err := h.store.Mine(r.Context(), u.ID)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) edit(w http.ResponseWriter, r *http.Request) {
	u, ok := teacher(w, r)
	if !ok {
		return
	}
	id, ok := recID(w, r)
	var p Patch
	if !ok || !decode(w, r, &p) {
		return
	}
	version, err := h.store.Edit(r.Context(), u.ID, id, p)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "version": version})
}

func (h *Handler) outcomes(w http.ResponseWriter, r *http.Request) {
	u, ok := teacher(w, r)
	if !ok {
		return
	}
	id, ok := recID(w, r)
	if !ok {
		return
	}
	out, err := h.store.Outcomes(r.Context(), u.ID, id)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) plan(w http.ResponseWriter, r *http.Request) {
	u, ok := role(w, r, "student", "The study plan is for learners.")
	if !ok {
		return
	}
	var suggested []nextsteps.Step
	if h.suggest != nil {
		var err error
		if suggested, err = h.suggest(r.Context(), learnerview.View{Learner: u}); err != nil {
			// What a teacher set still stands without them.
			slog.ErrorContext(r.Context(), "study plan: suggestions", "learner", u.ID, "err", err)
		}
	}
	out, err := h.store.Plan(r.Context(), h.ranker, u.ID, suggested)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) event(w http.ResponseWriter, r *http.Request) {
	u, ok := role(w, r, "student", "Only the learner can give feedback on their study.")
	if !ok {
		return
	}
	id, ok := recID(w, r)
	var e Event
	if !ok || !decode(w, r, &e) {
		return
	}
	stored, err := h.store.Record(r.Context(), u.ID, u.FullName, id, e)
	if err != nil {
		fail(w, err)
		return
	}
	status := http.StatusOK
	if stored {
		status = http.StatusCreated
	}
	httpx.WriteJSON(w, status, map[string]any{"stored": stored})
}

// parentOf is the child the address names, when the signed-in parent has an approved link to them.
func (h *Handler) parentOf(w http.ResponseWriter, r *http.Request) (identity.User, learnerview.View, bool) {
	u := identity.UserFrom(r.Context())
	if u.Role != "parent" && u.Role != "guardian" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Study support is for parents.")
		return identity.User{}, learnerview.View{}, false
	}
	v, ok := learnerview.FromRequest(w, r, h.pool)
	return u, v, ok
}

func (h *Handler) support(w http.ResponseWriter, r *http.Request) {
	u, v, ok := h.parentOf(w, r)
	if !ok {
		return
	}
	out, err := h.store.Support(r.Context(), u.ID, v.Learner.ID)
	if err != nil {
		fail(w, err)
		return
	}
	improved, err := h.store.Improved(r.Context(), v.Learner.ID)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"child": v.Learner.FullName, "results": out, "improved": improved})
}

func (h *Handler) act(w http.ResponseWriter, r *http.Request) {
	u, v, ok := h.parentOf(w, r)
	if !ok {
		return
	}
	id, ok := recID(w, r)
	if !ok {
		return
	}
	var a SupportAction
	if r.ContentLength != 0 && !decode(w, r, &a) {
		return
	}
	if err := h.store.Act(r.Context(), u.ID, u.FullName, v.Learner.ID, id, chi.URLParam(r, "action"), a); err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"saved": true})
}
