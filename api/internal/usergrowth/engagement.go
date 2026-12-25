package usergrowth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	engagementPath   = "/api/v1/command/engagement/"
	engagementRollup = "/v1/growth/engagement"
)

// Engagement is how much people use Maple. The counts are read here; Rates are worked out by the analytics service and
// are null while it can't be reached.
type Engagement struct {
	Sample   bool             `json:"sample"`
	Days     int              `json:"days"`
	Through  string           `json:"through"`
	Daily    int64            `json:"daily"`
	Weekly   int64            `json:"weekly"`
	Monthly  int64            `json:"monthly"`
	Trend    []TrendDay       `json:"trend"`
	Products []ProductUse     `json:"products"`
	Lessons  int64            `json:"lessons"`
	Replies  int64            `json:"replies"`
	Rates    *EngagementRates `json:"rates"`
	Choices  SegmentChoices   `json:"choices"`
}

// TrendDay is how many people were active on a day, in the 7 days up to it and in the 30.
type TrendDay struct {
	Day     string `json:"day"`
	Daily   int64  `json:"daily"`
	Weekly  int64  `json:"weekly"`
	Monthly int64  `json:"monthly"`
}

// ProductUse is how many people used a part of Maple in the window, and each day.
type ProductUse struct {
	Key   string  `json:"key"`
	Users int64   `json:"users"`
	Daily []int64 `json:"daily"`
}

// EngagementRates are the analytics service's answer.
type EngagementRates struct {
	Stickiness     *float64      `json:"stickiness"`
	StudyMinutes   *float64      `json:"study_minutes"`
	ActiveDays     *float64      `json:"active_days"`
	LiveAttendance *float64      `json:"live_attendance"`
	Frequency      []BandShare   `json:"frequency"`
	Products       []ProductRate `json:"products"`
	Mastery        EffortMastery `json:"mastery"`
	GradingHours   RateFigure    `json:"grading_hours"`
	Lessons        RateFigure    `json:"lessons"`
	DigestOpens    RateFigure    `json:"digest_opens"`
	Replies        RateFigure    `json:"replies"`
}

// BandShare is the share of people who came on so many days of the last week.
type BandShare struct {
	Key string   `json:"key"`
	Pct *float64 `json:"pct"`
}

// ProductRate is how a part of Maple is used: by what share of the month's people, for how long a visit, how many
// visits a person, and the change in its people since the window before.
type ProductRate struct {
	Key       string   `json:"key"`
	UsageRate *float64 `json:"usage_rate"`
	Minutes   *float64 `json:"minutes"`
	Visits    *float64 `json:"visits"`
	Change    *float64 `json:"change"`
}

// EffortMastery is learners' study time beside their assessed mastery, unnamed and thinned to a chart's worth.
type EffortMastery struct {
	HighEffortMinutes int           `json:"high_effort_minutes"`
	LowMastery        int           `json:"low_mastery"`
	Learners          *int          `json:"learners"`
	Flagged           *int          `json:"flagged"`
	Points            []EffortPoint `json:"points"`
}

// EffortPoint is one learner.
type EffortPoint struct {
	Minutes int  `json:"minutes"`
	Mastery int  `json:"mastery"`
	Flagged bool `json:"flagged"`
}

// RateFigure is a figure that may be unknown, with its change.
type RateFigure struct {
	Value  *float64 `json:"value"`
	Change *float64 `json:"change"`
}

func (h *Handler) engagement(w http.ResponseWriter, r *http.Request) {
	out, err := h.readEngagement(r)
	if err != nil {
		fail(w, "engagement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) readEngagement(r *http.Request) (Engagement, error) {
	ctx := r.Context()
	seg, err := segmentFrom(r.URL.Query())
	if err != nil {
		return Engagement{}, err
	}
	win, err := h.window(ctx, r.URL.Query().Get("window"))
	if err != nil {
		return Engagement{}, err
	}
	out := Engagement{Days: win.days, Through: win.through.Format(time.DateOnly)}
	counts := engagementCounts{Days: win.days}
	for _, step := range []func(context.Context, segment, dayWindow, *Engagement, *engagementCounts) error{
		h.readPeople, h.readDays, h.readLearners, h.readStaff,
	} {
		if err := step(ctx, seg, win, &out, &counts); err != nil {
			return out, err
		}
	}
	if out.Choices, err = h.choices(ctx); err != nil {
		return out, err
	}
	if out.Sample, err = h.isSample(ctx); err != nil {
		return out, err
	}
	var rates EngagementRates
	if err := h.analytics.ask(ctx, engagementRollup, counts, &rates); err != nil {
		slog.Error("usergrowth: engagement rates", "err", err)
		return out, nil
	}
	out.Rates = &rates
	return out, nil
}

// isSample is whether the database holds the design's sample.
func (h *Handler) isSample(ctx context.Context) (bool, error) {
	var yes bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM site_content WHERE key = 'sample-data')`).Scan(&yes); err != nil {
		return false, fmt.Errorf("sample marker: %w", err)
	}
	return yes, nil
}
