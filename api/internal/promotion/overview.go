package promotion

import (
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const overviewPath = "/api/v1/schools/{school}/promotion/"

// Overview is how far a school's promotion reviews have gone: every class's for its leaders, a class teacher's own for
// them. Year is "" before the year's last term.
type Overview struct {
	Year        string        `json:"year"`
	NextYear    string        `json:"next_year"`
	Reviews     []ClassReview `json:"reviews"`
	CanAgree    bool          `json:"can_agree"`
	CanApprove  bool          `json:"can_approve"`
	CanSetRules bool          `json:"can_set_rules"`
	// Requests is how many parents still wait for an answer, for those who give it.
	Requests int `json:"requests"`
}

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	out := Overview{Reviews: []ClassReview{}, CanAgree: p.is(agreers), CanApprove: p.is(approvers), CanSetRules: p.is(ruleMakers)}
	var year Review
	switch err := year.inYear(r.Context(), h.pool, school, "max"); {
	case err == nil:
		out.Year, out.NextYear = year.Year, year.NextYear
		all, err := Reviews(r.Context(), h.pool, school, year.yearID)
		if err != nil {
			fail(w, r, err)
			return
		}
		if !p.is(roles.Leaders) {
			all = slices.DeleteFunc(all, func(c ClassReview) bool { return c.TeacherID != p.id })
		}
		out.Reviews = append(out.Reviews, all...)
	case !errors.Is(err, errNoYear):
		fail(w, r, err)
		return
	}
	if out.CanApprove {
		if err := h.pool.QueryRow(r.Context(), `SELECT count(*) FROM promotion_appeals a JOIN promotion_reviews r ON r.id = a.review_id WHERE r.school_id = $1 AND a.answered_at IS NULL`, school).Scan(&out.Requests); err != nil {
			fail(w, r, fmt.Errorf("requests waiting: %w", err))
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
