package recruitment

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
)

const (
	funnelDays  = 30
	trendMonths = 12
	listLimit   = 200
)

// applicant is a learner who sent the school their details.
type applicant struct {
	ID          int64      `json:"id"`
	Learner     int64      `json:"learner"`
	Name        string     `json:"name"`
	ApplyingFor string     `json:"applying_for"`
	Context     string     `json:"context"`
	Status      string     `json:"status"`
	SubmittedAt time.Time  `json:"submitted_at"`
	DecidedAt   *time.Time `json:"decided_at"`
}

// page is the school's recruitment: figures, funnel, trend and the learners awaiting a decision or an enrolment.
func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	kpis, err := h.kpis(ctx, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	funnel, err := h.funnel(ctx, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	trend, err := h.trend(ctx, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	prospective, err := h.applicants(ctx, school, "submitted")
	if err != nil {
		fail(w, r, err)
		return
	}
	admitted, err := h.applicants(ctx, school, "admitted")
	if err != nil {
		fail(w, r, err)
		return
	}
	if funnel["discovery"] != nil && funnel["discovery"].(int64) > 0 {
		kpis["conversion_rate"] = float64(funnel["admitted"].(int64)) / float64(funnel["discovery"].(int64))
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"kpis": kpis, "funnel": funnel, "trend": trend,
		"prospective": prospective, "admitted": admitted, "min_cohort": network.MinCohort})
}

func (h *Handler) kpis(ctx context.Context, school int64) (map[string]any, error) {
	var waiting, active, t12, tPrior, i12, iPrior, thisMonth, lastMonth int64
	err := h.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status IN ('submitted', 'admitted')),
		(SELECT count(*) FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'student' AND status = 'active'),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND confirmed_at > now() - interval '12 months'),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND confirmed_at <= now() - interval '12 months'
		   AND confirmed_at > now() - interval '24 months'),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND from_kind = 'independent' AND confirmed_at > now() - interval '12 months'),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND from_kind = 'independent'
		   AND confirmed_at <= now() - interval '12 months' AND confirmed_at > now() - interval '24 months'),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND confirmed_at >= date_trunc('month', now())),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND confirmed_at >= date_trunc('month', now()) - interval '1 month'
		   AND confirmed_at < date_trunc('month', now()))`, school).
		Scan(&waiting, &active, &t12, &tPrior, &i12, &iPrior, &thisMonth, &lastMonth)
	if err != nil {
		return nil, fmt.Errorf("figures: %w", err)
	}
	return map[string]any{
		"external_candidates": waiting, "active_enrolments": active, "conversion_rate": nil,
		"transitions_12m": t12, "transitions_prior_12m": tPrior,
		"independent_transitions_12m": i12, "independent_transitions_prior_12m": iPrior,
		"admissions_this_month": thisMonth, "admissions_last_month": lastMonth,
	}, nil
}

// funnel is the last 30 days from discovery to admission. Discovery and engagement are about visitors, so they stay
// hidden below network.MinCohort; applications and offers are the school's own applicants, counted exactly.
func (h *Handler) funnel(ctx context.Context, school int64) (map[string]any, error) {
	var views, engaged, applied, admitted int64
	err := h.pool.QueryRow(ctx, `SELECT
		(SELECT COALESCE(sum(views), 0) FROM network_profile_views WHERE school_id = $1 AND day > current_date - $2::int)::bigint,
		(SELECT count(*) FROM network_saves WHERE school_id = $1 AND created_at > now() - make_interval(days => $2::int))
		  + (SELECT count(*) FROM school_inquiries WHERE school_id = $1 AND created_at > now() - make_interval(days => $2::int)),
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND submitted_at > now() - make_interval(days => $2::int)),
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status IN ('admitted', 'enrolled')
		   AND decided_at > now() - make_interval(days => $2::int))`, school, funnelDays).Scan(&views, &engaged, &applied, &admitted)
	if err != nil {
		return nil, fmt.Errorf("funnel: %w", err)
	}
	return map[string]any{"days": funnelDays, "discovery": cohort(views), "engaged": cohort(engaged), "applied": applied, "admitted": admitted}, nil
}

func cohort(n int64) any {
	if n < network.MinCohort {
		return nil
	}
	return n
}

// trend is the profile views in each of the last twelve months, oldest first.
func (h *Handler) trend(ctx context.Context, school int64) ([]map[string]any, error) {
	rows, err := h.pool.Query(ctx, `SELECT to_char(m, 'YYYY-MM'),
		(SELECT COALESCE(sum(v.views), 0) FROM network_profile_views v WHERE v.school_id = $1 AND v.day >= m::date
		   AND v.day < (m + interval '1 month')::date)::bigint
		FROM generate_series(date_trunc('month', now()) - make_interval(months => $2::int - 1), date_trunc('month', now()), interval '1 month') AS m
		ORDER BY m`, school, trendMonths)
	if err != nil {
		return nil, fmt.Errorf("trend: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (map[string]any, error) {
		var month string
		var views int64
		err := row.Scan(&month, &views)
		return map[string]any{"month": month, "discovery": cohort(views)}, err
	})
	if err != nil {
		return nil, fmt.Errorf("trend: %w", err)
	}
	return out, nil
}

// applicants is the applications in one status, with what each learner chose to share.
func (h *Handler) applicants(ctx context.Context, school int64, status string) ([]applicant, error) {
	rows, err := h.pool.Query(ctx, `SELECT a.id, a.user_id,
		       btrim(concat_ws(' ', a.shared->'applicant'->>'first', a.shared->'applicant'->>'last')),
		       COALESCE(a.shared->>'applying_for', ''),
		       CASE WHEN EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = a.user_id
		                           AND m.role = 'student' AND m.status = 'active' AND m.institution_id <> a.school_id)
		            THEN 'At another school' ELSE 'Independent learner' END,
		       a.status, a.submitted_at, a.decided_at
		FROM network_applications a WHERE a.school_id = $1 AND a.status = $2
		ORDER BY a.submitted_at DESC, a.id DESC LIMIT $3`, school, status, listLimit)
	if err != nil {
		return nil, fmt.Errorf("applicants: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (applicant, error) {
		var a applicant
		err := row.Scan(&a.ID, &a.Learner, &a.Name, &a.ApplyingFor, &a.Context, &a.Status, &a.SubmittedAt, &a.DecidedAt)
		return a, err
	})
	if err != nil {
		return nil, fmt.Errorf("applicants: %w", err)
	}
	if out == nil {
		out = []applicant{}
	}
	return out, nil
}
