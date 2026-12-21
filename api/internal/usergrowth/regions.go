package usergrowth

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	regionsPath   = "/api/v1/command/regions/"
	regionsRollup = "/v1/growth/regions"
	// diasporaCell serves the countries outside Africa.
	diasporaCell = "eu"
)

// Regions is how Maple is doing in each country. The counts are read here; Rates are worked out by the analytics
// service and are null while it can't be reached.
type Regions struct {
	Sample    bool            `json:"sample"`
	Days      int             `json:"days"`
	Through   string          `json:"through"`
	Countries []CountryCounts `json:"countries"`
	// Diaspora is everyone in a country outside Africa.
	Diaspora int64 `json:"diaspora"`
	// LatencyMS is how long the cells took to answer over the last minutes, by how much each was asked; null when none was.
	LatencyMS *int64         `json:"latency_ms"`
	Cells     []CellHealth   `json:"cells"`
	Launches  []Launch       `json:"launches"`
	Demand    []Demand       `json:"demand"`
	Rates     *RegionalRates `json:"rates"`
}

// CountryCounts are one country's people, schools and revenue, with the most people first.
type CountryCounts struct {
	Code string `json:"code"`
	// Cell is the region that serves the country, "" while none does.
	Cell  string `json:"cell"`
	Users int64  `json:"users"`
	// ActiveLearners have confirmed their address and may sign in; Teachers are those Maple has verified.
	ActiveLearners int64 `json:"active_learners"`
	Teachers       int64 `json:"teachers"`
	Schools        int64 `json:"schools"`
	// SchoolsJoined joined in the period.
	SchoolsJoined int64 `json:"schools_joined"`
	Joined        int64 `json:"joined"`
	MRRUGX        int64 `json:"mrr_ugx"`
	// MRRUSD and MRRLocal are the same revenue in dollars and in Currency, null without a rate for it.
	MRRUSD   *int64 `json:"mrr_usd"`
	MRRLocal *int64 `json:"mrr_local"`
	Currency string `json:"currency"`
	// Districts are where its schools' people are, with the most people first; the rest haven't said.
	Districts []DistrictCounts `json:"districts"`
}

// DistrictCounts are the people and schools of one district or city.
type DistrictCounts struct {
	Name    string `json:"name"`
	Users   int64  `json:"users"`
	Schools int64  `json:"schools"`
}

// CellHealth is how a cell of Maple's servers has answered over the last minutes.
type CellHealth struct {
	Cell string `json:"cell"`
	// Status is healthy, degraded (slow, or failing) or unavailable (nothing heard from it).
	Status    string `json:"status"`
	LatencyMS *int64 `json:"latency_ms"`
	// FailedPct is the share of requests that failed, null when there were none.
	FailedPct *float64 `json:"failed_pct"`
	// HeardAt is the last minute it reported, "" when it never has.
	HeardAt   string   `json:"heard_at"`
	Countries []string `json:"countries"`
	// Laws are the data-protection laws the people it serves are under.
	Laws []string `json:"laws"`
}

// Launch is what a country's opening rests on.
type Launch struct {
	Country    string `json:"country"`
	Stage      string `json:"stage"`
	Waiting    int64  `json:"waiting"`
	Curriculum string `json:"curriculum"`
	Board      string `json:"board"`
	// Payments is whether one of the ways to pay there is connected now, and Routing whether its cell answers.
	Payments bool     `json:"payments"`
	Rails    []string `json:"rails"`
	Tax      string   `json:"tax"`
	Routing  bool     `json:"routing"`
}

// Demand is how many people and schools asked for a curriculum Maple hasn't opened, in the last six months.
type Demand struct {
	Curriculum string `json:"curriculum"`
	Waiting    int64  `json:"waiting"`
}

// RegionalRates are the analytics service's answer.
type RegionalRates struct {
	Countries []CountryRates `json:"countries"`
	Fastest   *Fastest       `json:"fastest"`
}

// CountryRates are one country's, each null where too few people stand behind it.
type CountryRates struct {
	Code       string   `json:"code"`
	Growth     *float64 `json:"growth"`
	Conversion *float64 `json:"conversion"`
	// Kept is the share still coming 30 days after joining.
	Kept    *float64 `json:"kept"`
	ARPUUGX *int64   `json:"arpu_ugx"`
}

// Fastest is the country whose sign-ups grew the most.
type Fastest struct {
	Code   string  `json:"code"`
	Growth float64 `json:"growth"`
}

func (h *Handler) regions(w http.ResponseWriter, r *http.Request) {
	out, err := h.readRegions(r)
	if err != nil {
		fail(w, "regions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) readRegions(r *http.Request) (Regions, error) {
	ctx := r.Context()
	win, err := h.window(ctx, r.URL.Query().Get("window"))
	if err != nil {
		return Regions{}, err
	}
	out := Regions{Days: win.days, Through: win.through.Format(time.DateOnly)}
	if out.Sample, err = h.isSample(ctx); err != nil {
		return out, err
	}
	var counts regionCounts
	for _, step := range []func(context.Context) error{
		func(ctx context.Context) error { return h.readCountries(ctx, win, &out, &counts) },
		func(ctx context.Context) error { return h.readRevenue(ctx, &out, &counts) },
		func(ctx context.Context) error { return h.readDistricts(ctx, &out) },
		func(ctx context.Context) error { return h.readCells(ctx, &out) },
		func(ctx context.Context) error { return h.readLaunches(ctx, &out) },
		func(ctx context.Context) error { return h.readDemand(ctx, &out) },
	} {
		if err := step(ctx); err != nil {
			return out, err
		}
	}
	var rates RegionalRates
	if err := h.analytics.ask(ctx, regionsRollup, counts, &rates); err != nil {
		slog.Error("usergrowth: regions rates", "err", err)
		return out, nil
	}
	out.Rates = &rates
	return out, nil
}
