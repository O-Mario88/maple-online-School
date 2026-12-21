package usergrowth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	retentionPath   = "/api/v1/command/retention/"
	retentionRollup = "/v1/growth/retention"
)

var (
	cohortBasis = []string{"signup", "lesson", "paid"}
	cohortWidth = []string{"week", "month"}
	cohortSpan  = []string{"reached", "newest", "all"}
)

// Retention is whether people keep coming back. The counts are read here; Rates are worked out by the analytics service
// and are null while it can't be reached.
type Retention struct {
	Sample  bool   `json:"sample"`
	Days    int    `json:"days"`
	Through string `json:"through"`
	// Began is the first day Maple kept of who came; nobody who joined before it is in a cohort.
	Began string `json:"began"`
	// New joined in the period, Returned came back after more than 30 days away and Lost reached 30 days away.
	New       int64           `json:"new"`
	Returned  int64           `json:"returned"`
	Lost      int64           `json:"lost"`
	Net       int64           `json:"net"`
	Rates     *RetentionRates `json:"rates"`
	Countries []string        `json:"countries"`
}

// RetentionRates are the analytics service's answer.
type RetentionRates struct {
	Kept    []DayShare    `json:"kept"`
	Churn   *float64      `json:"churn"`
	Cohorts []Cohort      `json:"cohorts"`
	Curves  []KeptCurve   `json:"curves"`
	Trial   TrialShare    `json:"trial"`
	Renewal TermReturn    `json:"renewal"`
	Reasons []ReasonShare `json:"reasons"`
}

// DayShare is the share of people still coming so many days after joining.
type DayShare struct {
	Day int      `json:"day"`
	Pct *float64 `json:"pct"`
}

// Cohort is the people who joined in one week or month. Kept is the share still coming on days 1, 7, 14, 30, 60 and 90
// and in their second term, null while it is too early to say.
type Cohort struct {
	Start string     `json:"start"`
	End   string     `json:"end"`
	Size  int64      `json:"size"`
	Kept  []*float64 `json:"kept"`
}

// KeptCurve is the shown cohorts' people at a school, or not, on days 1, 7, 14, 30, 60 and 90.
type KeptCurve struct {
	Key    string     `json:"key"`
	People int64      `json:"people"`
	Kept   []*float64 `json:"kept"`
}

// TrialShare is the share who paid within a fortnight of their free month's end.
type TrialShare struct {
	Value  *float64     `json:"value"`
	Change *float64     `json:"change"`
	Points []TrialPoint `json:"points"`
}

// TrialPoint is the people who signed up on a day, or in the week from it.
type TrialPoint struct {
	Day    string  `json:"day"`
	People int64   `json:"people"`
	Pct    float64 `json:"pct"`
}

// TermReturn is the share of schools' people who came back from one term to the next.
type TermReturn struct {
	Value  *float64    `json:"value"`
	Change *float64    `json:"change"`
	Terms  []TermShare `json:"terms"`
}

// TermShare is one term, a quarter of the year.
type TermShare struct {
	Term int      `json:"term"`
	Year int      `json:"year"`
	Pct  *float64 `json:"pct"`
}

// ReasonShare is how many of those lost left at one point, "" where nothing says.
type ReasonShare struct {
	Key    string   `json:"key"`
	People int64    `json:"people"`
	Pct    *float64 `json:"pct"`
}

// cohortView is which cohorts the page shows: what they are gathered by, how wide and how many.
type cohortView struct{ basis, width, span string }

func cohortsFrom(q url.Values) (cohortView, error) {
	v := cohortView{basis: "signup", width: "week", span: "reached"}
	for _, c := range []struct {
		name    string
		into    *string
		allowed []string
	}{{"basis", &v.basis, cohortBasis}, {"by", &v.width, cohortWidth}, {"span", &v.span, cohortSpan}} {
		value := q.Get(c.name)
		if value == "" {
			continue
		}
		if !slices.Contains(c.allowed, value) {
			return v, refused{http.StatusBadRequest, "bad_filter", "Choose one of the cohorts on the page."}
		}
		*c.into = value
	}
	return v, nil
}

func (h *Handler) retention(w http.ResponseWriter, r *http.Request) {
	out, err := h.readRetention(r)
	if err != nil {
		fail(w, "retention", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) readRetention(r *http.Request) (Retention, error) {
	ctx, q := r.Context(), r.URL.Query()
	seg, err := segmentFrom(q)
	if err != nil {
		return Retention{}, err
	}
	view, err := cohortsFrom(q)
	if err != nil {
		return Retention{}, err
	}
	win, err := h.window(ctx, q.Get("window"))
	if err != nil {
		return Retention{}, err
	}
	out := Retention{Days: win.days, Through: win.through.Format(time.DateOnly)}
	counts := retentionCounts{Days: win.days, Through: out.Through, By: view.width, Span: view.span}
	began := win.through
	if err := h.pool.QueryRow(ctx, `SELECT COALESCE(min(day), $1::date) FROM user_activity_days`, win.through).Scan(&began); err != nil {
		return out, fmt.Errorf("first day kept: %w", err)
	}
	out.Began = began.Format(time.DateOnly)
	counts.Began = out.Began
	for _, step := range []func(context.Context) error{
		func(ctx context.Context) error { return h.readCohorts(ctx, seg, win, view.basis, began, &counts) },
		func(ctx context.Context) error { return h.readChurn(ctx, seg, win, began, &out, &counts) },
		func(ctx context.Context) error { return h.readReasons(ctx, seg, win, &counts) },
		func(ctx context.Context) error { return h.readTrials(ctx, seg, win, &counts) },
		func(ctx context.Context) error { return h.readTerms(ctx, seg, win, began, &counts) },
	} {
		if err := step(ctx); err != nil {
			return out, err
		}
	}
	if out.Countries, err = h.countries(ctx); err != nil {
		return out, err
	}
	if out.Sample, err = h.isSample(ctx); err != nil {
		return out, err
	}
	var rates RetentionRates
	if err := h.analytics.ask(ctx, retentionRollup, counts, &rates); err != nil {
		slog.Error("usergrowth: retention rates", "err", err)
		return out, nil
	}
	out.Rates = &rates
	return out, nil
}
