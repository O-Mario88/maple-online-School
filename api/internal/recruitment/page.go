package recruitment

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	funnelDays  = 30
	trendMonths = 12
	listLimit   = 200
)

// kpis are the page's figures, each beside what it was before.
type kpis struct {
	ExternalCandidates       int64    `json:"external_candidates"`
	ExternalCandidatesBefore int64    `json:"external_candidates_before"`
	ActiveEnrolments         int64    `json:"active_enrolments"`
	ActiveEnrolmentsBefore   int64    `json:"active_enrolments_before"`
	ConversionRate           *float64 `json:"conversion_rate"`
	ConversionRateBefore     *float64 `json:"conversion_rate_before"`
	Transitions              int64    `json:"transitions_12m"`
	TransitionsPrior         int64    `json:"transitions_prior_12m"`
	Independent              int64    `json:"independent_transitions_12m"`
	IndependentPrior         int64    `json:"independent_transitions_prior_12m"`
	AdmissionsThisMonth      int64    `json:"admissions_this_month"`
	AdmissionsLastMonth      int64    `json:"admissions_last_month"`
}

// funnel is a run of days from discovery to admission. Discovery and engagement are about visitors, so they stay
// hidden below network.MinCohort; applications and offers are the school's own applicants, counted exactly.
type funnel struct {
	Days      int    `json:"days"`
	Discovery *int64 `json:"discovery"`
	Engaged   *int64 `json:"engaged"`
	Applied   int64  `json:"applied"`
	Admitted  int64  `json:"admitted"`
}

// rate is the share of those who discovered the school that it offered a place, when discovery may be shown.
func (f funnel) rate() *float64 {
	if f.Discovery == nil {
		return nil
	}
	r := float64(f.Admitted) / float64(*f.Discovery)
	return &r
}

type month struct {
	Month     string `json:"month"`
	Discovery *int64 `json:"discovery"`
}

type pageOut struct {
	AsOf        time.Time  `json:"as_of"`
	SchoolName  string     `json:"school_name"`
	Kpis        kpis       `json:"kpis"`
	Funnel      funnel     `json:"funnel"`
	Trend       []month    `json:"trend"`
	Prospective []prospect `json:"prospective"`
	Admitted    []offer    `json:"admitted"`
	MinCohort   int        `json:"min_cohort"`
}

// page is the school's recruitment: figures, funnel, trend, the learners who took a step towards the school and those
// offered a place and not yet enrolled.
func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	out := pageOut{AsOf: schoolday.Now(), MinCohort: network.MinCohort}
	err := pgx.BeginTxFunc(ctx, h.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&out.SchoolName); err != nil {
			return fmt.Errorf("school: %w", err)
		}
		if err := out.figures(ctx, tx, school); err != nil {
			return err
		}
		var err error
		if out.Trend, err = trend(ctx, tx, school, out.AsOf); err != nil {
			return err
		}
		if out.Prospective, err = prospects(ctx, tx, school, out.AsOf); err != nil {
			return err
		}
		out.Admitted, err = offers(ctx, tx, school)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func funnelOver(ctx context.Context, q Querier, school int64, to time.Time) (funnel, error) {
	from := to.AddDate(0, 0, -funnelDays)
	seen, err := views(ctx, q, school, from, to)
	if err != nil {
		return funnel{}, err
	}
	c, err := counts(ctx, q, school, from, to)
	if err != nil {
		return funnel{}, err
	}
	return funnel{Days: funnelDays, Discovery: cohort(seen), Engaged: cohort(c.Engaged), Applied: c.Applied, Admitted: c.Offered}, nil
}

func (p *pageOut) figures(ctx context.Context, q Querier, school int64) error {
	now := p.AsOf
	before := now.AddDate(0, 0, -funnelDays)
	last, err := funnelOver(ctx, q, school, before)
	if err != nil {
		return err
	}
	if p.Funnel, err = funnelOver(ctx, q, school, now); err != nil {
		return err
	}
	k := &p.Kpis
	k.ConversionRate, k.ConversionRateBefore = p.Funnel.rate(), last.rate()
	if k.ExternalCandidates, k.ActiveEnrolments, err = standing(ctx, q, school, now); err != nil {
		return err
	}
	if k.ExternalCandidatesBefore, k.ActiveEnrolmentsBefore, err = standing(ctx, q, school, before); err != nil {
		return err
	}
	// A month opens at its first midnight; counts start after the moment they are given.
	thisMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Add(-time.Second)
	lastMonth := time.Date(now.Year(), now.Month()-1, 1, 0, 0, 0, 0, now.Location()).Add(-time.Second)
	yearAgo, twoYearsAgo := now.AddDate(-1, 0, 0), now.AddDate(-2, 0, 0)
	for _, span := range []struct {
		from, to time.Time
		all, ind *int64
	}{
		{thisMonth, now, &k.AdmissionsThisMonth, nil}, {lastMonth, thisMonth, &k.AdmissionsLastMonth, nil},
		{yearAgo, now, &k.Transitions, &k.Independent}, {twoYearsAgo, yearAgo, &k.TransitionsPrior, &k.IndependentPrior},
	} {
		c, err := counts(ctx, q, school, span.from, span.to)
		if err != nil {
			return err
		}
		*span.all = c.Enrolled
		if span.ind != nil {
			*span.ind = c.Independent
		}
	}
	return nil
}

// trend is the profile views in each of the last twelve months, oldest first.
func trend(ctx context.Context, tx pgx.Tx, school int64, now time.Time) ([]month, error) {
	rows, err := tx.Query(ctx, `SELECT to_char(m, 'YYYY-MM'),
		(SELECT COALESCE(sum(v.views), 0) FROM network_profile_views v WHERE v.school_id = $1 AND v.day >= m::date
		   AND v.day < (m + interval '1 month')::date)::bigint
		FROM generate_series(date_trunc('month', $3::timestamptz) - make_interval(months => $2::int - 1), date_trunc('month', $3::timestamptz), interval '1 month') AS m
		ORDER BY m`, school, trendMonths, now)
	if err != nil {
		return nil, fmt.Errorf("trend: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (month, error) {
		var m month
		var seen int64
		err := row.Scan(&m.Month, &seen)
		m.Discovery = cohort(seen)
		return m, err
	})
	if err != nil {
		return nil, fmt.Errorf("trend: %w", err)
	}
	return out, nil
}
