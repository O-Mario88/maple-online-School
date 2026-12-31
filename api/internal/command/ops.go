package command

// Maple Command › System Operations (GET /api/v1/command/ops/): what the platform's monitoring last read, for the
// window asked (the last hour, 24 hours or 7 days before its latest reading): request latency, throughput and
// errors, the database's connections, live session quality, the slowest queries, the job queues and the live rooms;
// and the incidents, with every step an admin moved each on. Maple opens one incident itself, when marks wait too long
// for the analytics (internal/mastery/backlog.go); nothing else of its own monitoring feeds these tables yet: they hold the readings as evidence, with their time, and the page says what was last read. The job and room totals
// count the stored queues and rooms plus what was brought forward from before them (maple_brought_forward, page
// "ops"), which also keeps each figure's change from the previous window.

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	opsPath = "/api/v1/command/ops/"
	// OpsForwardPage is where the page's totals from before its records are brought forward.
	OpsForwardPage = "ops"
	// opsTicks is how many times the charts' axis is labelled across a window (the design's every four hours of 24).
	opsTicks = 6
)

// OpsWindows are the windows the page shows, by the value the API takes, with how long each is.
var OpsWindows = map[string]time.Duration{"1h": time.Hour, "24h": 24 * time.Hour, "7d": 7 * 24 * time.Hour}

// opsSeries are the charts and how many points each draws across a window (every 30 minutes or every hour of 24).
var opsSeries = map[string]int{
	"latency_p50": 48, "latency_p95": 48, "latency_p99": 48, "conn_active": 48, "conn_idle": 48, "conn_waiting": 48,
	"throughput": 24, "error_rate": 24, "quality_good": 24, "quality_fair": 24, "quality_poor": 24,
}

// OpsChangeMeasures are the figures whose change from the previous window the page shows.
var OpsChangeMeasures = []string{"latency", "throughput", "error_rate", "processed", "pending", "failed", "avg_duration"}

// OpsTotalMeasures are the totals that count records plus what was brought forward.
var OpsTotalMeasures = []string{"processed", "rooms", "participants"}

type OpsQuery struct {
	Query string  `json:"query"`
	AvgMs float64 `json:"avg_ms"`
}

type OpsQueue struct {
	Name string `json:"name"`
	Jobs int64  `json:"jobs"`
}

type OpsRoom struct {
	Room     string  `json:"room"`
	Title    string  `json:"title"`
	Teacher  string  `json:"teacher"`
	Students int32   `json:"students"`
	Region   string  `json:"region"`
	RttMs    int32   `json:"rtt_ms"`
	Loss     float64 `json:"loss"`
}

type OpsStep struct {
	From string    `json:"from"`
	To   string    `json:"to"`
	By   string    `json:"by"`
	At   time.Time `json:"at"`
}

type OpsIncident struct {
	Ref       string    `json:"ref"`
	Severity  string    `json:"severity"`
	Title     string    `json:"title"`
	Service   string    `json:"service"`
	StartedAt time.Time `json:"started_at"`
	Status    string    `json:"status"`
	Trail     []OpsStep `json:"trail"`
}

type OpsPage struct {
	Window string `json:"window"`
	// ReadAt is when the monitoring last read the charts; the window ends with the hour it falls in.
	ReadAt   time.Time            `json:"read_at"`
	Labels   []string             `json:"labels"`
	Series   map[string][]float64 `json:"series"`
	Readings map[string]float64   `json:"readings"`
	Totals   map[string]int64     `json:"totals"`
	Changes  map[string]int64     `json:"changes"`
	Queries  []OpsQuery           `json:"queries"`
	Queues   []OpsQueue           `json:"queues"`
	Rooms    []OpsRoom            `json:"rooms"`
	// Incidents are those that began in the window and every one still open.
	Incidents []OpsIncident `json:"incidents"`
	Playbook  []string      `json:"playbook"`
}

func (h *Handler) ops(w http.ResponseWriter, r *http.Request) {
	window := r.URL.Query().Get("window")
	if window == "" {
		window = "24h"
	}
	span, ok := OpsWindows[window]
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_window", "Choose the last hour, 24 hours or 7 days.")
		return
	}
	q := dbgen.New(h.pool)
	page, err := OpsOf(r.Context(), q, window, span)
	if err != nil {
		fail(w, "ops", err)
		return
	}
	fwd, err := q.MapleBroughtForward(r.Context(), OpsForwardPage)
	if err != nil {
		fail(w, "ops", fmt.Errorf("brought forward: %w", err))
		return
	}
	f := forwardFrom(fwd)
	for _, m := range OpsTotalMeasures {
		page.Totals[m] += f.get(m, allPeriods)
	}
	for _, m := range OpsChangeMeasures {
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// OpsOf is the page from its records alone, for a window ending with the hour of the latest reading.
func OpsOf(ctx context.Context, q *dbgen.Queries, window string, span time.Duration) (OpsPage, error) {
	latest, err := q.OpsLatestSample(ctx)
	if err != nil {
		return OpsPage{}, fmt.Errorf("latest reading: %w", err)
	}
	until := latest.Time.In(eat).Truncate(time.Hour).Add(time.Hour)
	since := until.Add(-span)
	page := OpsPage{Window: window, ReadAt: latest.Time, Labels: opsLabels(since, span), Totals: map[string]int64{}, Changes: map[string]int64{}}
	samples, err := q.OpsSamples(ctx, dbgen.OpsSamplesParams{Since: pgtype.Timestamptz{Time: since, Valid: true}, Until: pgtype.Timestamptz{Time: until, Valid: true}})
	if err != nil {
		return OpsPage{}, fmt.Errorf("readings: %w", err)
	}
	page.Series = opsBuckets(samples, since, span)
	if page.Readings, err = opsReadings(ctx, q); err != nil {
		return OpsPage{}, err
	}
	if err := opsLists(ctx, q, &page); err != nil {
		return OpsPage{}, err
	}
	if page.Incidents, err = opsIncidents(ctx, q, since); err != nil {
		return OpsPage{}, err
	}
	playbook, err := q.OpsPlaybook(ctx)
	if err != nil {
		return OpsPage{}, fmt.Errorf("playbook: %w", err)
	}
	page.Playbook = make([]string, 0, len(playbook))
	for _, p := range playbook {
		page.Playbook = append(page.Playbook, p.Title)
	}
	return page, nil
}

// opsLabels labels the axis at the window's start and every sixth of it after, the last slot left blank as the
// design leaves it: hours and minutes within a day, the day across a week.
func opsLabels(since time.Time, span time.Duration) []string {
	layout := "15:04"
	if span > 24*time.Hour {
		layout = "Jan 2"
	}
	out := make([]string, 0, opsTicks+1)
	for i := range opsTicks {
		out = append(out, since.Add(span*time.Duration(i)/opsTicks).In(eat).Format(layout))
	}
	return append(out, "")
}

// opsBuckets spreads each chart's readings over its points across the window: each point is the mean of the
// readings in its slice of the window, or 0 where there was none.
func opsBuckets(samples []dbgen.CommandOpsSample, since time.Time, span time.Duration) map[string][]float64 {
	sums, counts := map[string][]float64{}, map[string][]int{}
	for metric, n := range opsSeries {
		sums[metric], counts[metric] = make([]float64, n), make([]int, n)
	}
	for _, s := range samples {
		n, ok := opsSeries[s.Metric]
		if !ok {
			continue
		}
		i := int(s.At.Time.Sub(since) * time.Duration(n) / span)
		if i < 0 || i >= n {
			continue
		}
		sums[s.Metric][i] += s.Value
		counts[s.Metric][i]++
	}
	out := map[string][]float64{}
	for metric, values := range sums {
		points := make([]float64, len(values))
		for i, v := range values {
			if c := counts[metric][i]; c > 0 {
				points[i] = math.Round(v/float64(c)*100) / 100
			}
		}
		out[metric] = points
	}
	return out
}

func opsReadings(ctx context.Context, q *dbgen.Queries) (map[string]float64, error) {
	rows, err := q.OpsReadings(ctx)
	if err != nil {
		return nil, fmt.Errorf("latest figures: %w", err)
	}
	out := map[string]float64{}
	for _, r := range rows {
		out[r.Measure] = r.Value
	}
	return out, nil
}

func opsLists(ctx context.Context, q *dbgen.Queries, page *OpsPage) error {
	queries, err := q.OpsQueries(ctx)
	if err != nil {
		return fmt.Errorf("slowest queries: %w", err)
	}
	page.Queries = make([]OpsQuery, 0, len(queries))
	for _, x := range queries {
		page.Queries = append(page.Queries, OpsQuery{Query: x.Query, AvgMs: x.AvgMs})
	}
	queues, err := q.OpsQueues(ctx)
	if err != nil {
		return fmt.Errorf("job queues: %w", err)
	}
	page.Queues = make([]OpsQueue, 0, len(queues))
	for _, x := range queues {
		page.Queues = append(page.Queues, OpsQueue{Name: x.Name, Jobs: x.Jobs})
		page.Totals["processed"] += x.Jobs
	}
	rooms, err := q.OpsRooms(ctx)
	if err != nil {
		return fmt.Errorf("live rooms: %w", err)
	}
	page.Rooms = make([]OpsRoom, 0, len(rooms))
	for _, x := range rooms {
		page.Rooms = append(page.Rooms, OpsRoom{Room: x.Room, Title: x.Title, Teacher: x.Teacher, Students: x.Students, Region: x.Region, RttMs: x.RttMs, Loss: x.Loss})
		page.Totals["participants"] += int64(x.Students)
	}
	page.Totals["rooms"] = int64(len(rooms))
	return nil
}

func opsIncidents(ctx context.Context, q *dbgen.Queries, since time.Time) ([]OpsIncident, error) {
	rows, err := q.OpsIncidents(ctx)
	if err != nil {
		return nil, fmt.Errorf("incidents: %w", err)
	}
	steps, err := q.OpsIncidentSteps(ctx)
	if err != nil {
		return nil, fmt.Errorf("incident steps: %w", err)
	}
	trail := map[int64][]OpsStep{}
	for _, s := range steps {
		trail[s.IncidentID] = append(trail[s.IncidentID], OpsStep{From: s.FromStatus, To: s.ToStatus, By: s.ByName, At: s.At.Time})
	}
	out := make([]OpsIncident, 0, len(rows))
	for _, x := range rows {
		if x.StartedAt.Time.Before(since) && x.Status == incidentResolved {
			continue
		}
		t := trail[x.ID]
		if t == nil {
			t = []OpsStep{}
		}
		out = append(out, OpsIncident{Ref: x.Ref, Severity: x.Severity, Title: x.Title, Service: x.Service, StartedAt: x.StartedAt.Time, Status: x.Status, Trail: t})
	}
	return out, nil
}
