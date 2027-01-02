package promotion

import (
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/laterchecks"
)

// laterPath is when a school's learners show a skill again. The people who set its promotion rules set it, once for the
// whole school.
const laterPath = "/api/v1/schools/{school}/later-checks/"

// LaterChecks is GET and PUT laterPath.
type LaterChecks struct {
	laterchecks.Policy
	CanChange bool `json:"can_change"`
}

func (h *Handler) laterChecks(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	h.answerLater(w, r, p, school)
}

func (h *Handler) answerLater(w http.ResponseWriter, r *http.Request, p person, school int64) {
	policy, err := laterchecks.Of(r.Context(), h.pool, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, LaterChecks{Policy: policy, CanChange: p.is(ruleMakers)})
}

func (h *Handler) setLaterChecks(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err == nil && !p.is(ruleMakers) {
		err = errNotLater
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	var in struct {
		Days      []int `json:"days"`
		EndOfTerm bool  `json:"end_of_term"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("Send the days as JSON."))
		return
	}
	policy := laterchecks.Policy{Days: in.Days, EndOfTerm: in.EndOfTerm}
	if problem := policy.Problem(); problem != "" {
		fail(w, r, invalid(problem))
		return
	}
	if err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return laterchecks.Save(r.Context(), tx, school, p.id, policy)
	}); err != nil {
		fail(w, r, err)
		return
	}
	h.answerLater(w, r, p, school)
}
