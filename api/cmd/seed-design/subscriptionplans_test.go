package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

func TestTheSubscriptionsPageBringsForwardWhatTheRecordsDontCount(t *testing.T) {
	s := sampleSubscriptions{
		Totals: map[string]int64{"active": 4892, "schools": 1898, "learners": 2994, "mrr": 468_750_000, "renewals": 327, "failed": 46,
			"cancelled": 21, "trialsEnding": 58},
		Stats: []struct {
			Label string `json:"label"`
			Value string `json:"value"`
			Delta string `json:"delta"`
		}{{Label: "Total Active Subscriptions", Delta: "6.8%"}, {Label: "Monthly Recurring Revenue (MRR)", Delta: "8.4%"}, {Label: "Annual Recurring Revenue (ARR)", Delta: "8.9%"}},
		Revenue: map[string]books.RecurringRevenue{"This Month": {Base: 468_750_000, Upgrades: 24_000_000}, "Year to Date": {Base: 4_312_400_000}},
	}
	s.Plans = append(s.Plans, struct {
		ID          string `json:"id"`
		Name        string `json:"name"`
		Type        string `json:"type"`
		Price       int64  `json:"price"`
		Limit       string `json:"limit"`
		Subscribers int64  `json:"subscribers"`
	}{ID: "plus", Name: "Basic", Type: "Learner", Price: 60_000, Subscribers: 2610})
	s.Trend.Labels, s.Trend.MRR, s.Trend.ARR = []string{"Nov", "Dec"}, []float64{450, 468.8}, []float64{414, 430}
	rec := books.SubscriptionsPage{Figures: books.SubscriptionFigures{Active: 5, Schools: 4, Learners: 1, MRRUGX: 4_000_000, Failed: 2, Cancelled: 1}}
	rec.Plans = []books.SubscriptionPlan{{ID: "basic", Subscribers: 2}}
	rec.Revenue.Month = books.RecurringRevenue{Base: 4_000_000}
	rec.Revenue.Year = books.RecurringRevenue{Base: 4_000_000}
	today := time.Date(2026, 12, 9, 0, 0, 0, 0, time.UTC)

	out, err := subscriptionForward(s, rec, today)
	if err != nil {
		t.Fatal(err)
	}
	all := out["all"]
	for measure, want := range map[string]int64{"active": 4887, "schools": 1894, "mrr": 464_750_000, "failed": 44, "plan:basic": 2608,
		"last_month:active": 4581, "last_month:mrr": 432_426_199} {
		if all[measure] != want {
			t.Errorf("%s: %d, want %d", measure, all[measure], want)
		}
	}
	if got := out["2026-12"]; got["cancelled"] != 20 || got["base"] != 464_750_000 || got["upgrades"] != 24_000_000 || got["mrr"] != 464_800_000 || got["arr"] != 426_000_000 {
		t.Errorf("this month: %v", got)
	}
	if got := out["2026-11"]; got["mrr"] != 450_000_000 || got["arr"] != 414_000_000 {
		t.Errorf("last month's trend: %v", got)
	}
	if got := out["2026"]["base"]; got != 4_308_400_000 {
		t.Errorf("the year's base: %d", got)
	}
}

func TestTheSamplesDatesMoveToTheSeedsToday(t *testing.T) {
	shift, err := dayShift("2026-10-26", time.Date(2026, 12, 9, 6, 0, 0, 0, eat))
	if err != nil || shift != 44 {
		t.Fatalf("shift %d, %v", shift, err)
	}
	moved, err := movedDate("2026-11-14", shift)
	if err != nil || moved.(time.Time).Format(time.DateOnly) != "2026-12-28" {
		t.Errorf("moved %v, %v", moved, err)
	}
}
