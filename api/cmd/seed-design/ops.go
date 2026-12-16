package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// System Operations (commandCenter.ops): the charts' readings, each at its half hour or hour of the sample's day (the
// day its incidents fall on), the latest figures, the slowest queries, the job queues, the live rooms, the incidents
// and the playbook. The design's job and room totals and each figure's change from the previous window don't come
// from its rows, so they are brought forward (maple_brought_forward, page "ops"): the totals as the sample's figure
// less what the stored queues and rooms count.

type exportedOps struct {
	Latency     map[string][]float64 `json:"latency"`
	Throughput  []float64            `json:"throughput"`
	ErrorRate   []float64            `json:"errorRate"`
	Connections map[string][]float64 `json:"connections"`
	Quality     map[string][]float64 `json:"quality"`
	Pg          *struct {
		Active, Max, Pool, QueryMs, Lag float64
	} `json:"pg"`
	River *struct {
		Processed int64
		Pending   float64
		Failed    float64
		AvgMin    float64 `json:"avgMin"`
	} `json:"river"`
	Livekit *struct {
		Rooms, Participants int64
		Rtt, Loss           float64
	} `json:"livekit"`
	TopQueries []struct {
		Q  string  `json:"q"`
		Ms float64 `json:"ms"`
	} `json:"topQueries"`
	Queues []struct {
		Name string `json:"name"`
		Jobs int64  `json:"jobs"`
	} `json:"queues"`
	Rooms []struct {
		Room, Title, Teacher, Region string
		Students                     int32
		Rtt                          int32
		Loss                         float64
	} `json:"rooms"`
	Incidents []struct {
		N                                          int32
		ID, Severity, Title, Service, Time, Status string
	} `json:"incidents"`
	Figures *struct {
		Throughput float64          `json:"throughput"`
		ErrorRate  float64          `json:"errorRate"`
		Changes    map[string]int64 `json:"changes"`
	} `json:"figures"`
	Playbook []string `json:"playbook"`
}

type opsReading struct {
	Metric string
	At     time.Time
	Value  float64
}

type opsIncident struct {
	Ref, Severity, Title, Service, Status string
	Position                              int32
	StartedAt                             time.Time
}

type opsSeed struct {
	Samples   []opsReading
	Readings  map[string]float64
	Queries   []command.OpsQuery
	Queues    []command.OpsQueue
	Rooms     []command.OpsRoom
	Incidents []opsIncident
	Playbook  []string
	// Totals are the design's processed jobs, live rooms and participants; Changes each figure's change in percent.
	Totals, Changes map[string]int64
}

// opsChangeKeys are the sample's names for the figures whose change the page shows, by the API's.
var opsChangeKeys = map[string]string{
	"latency": "latency", "throughput": "throughput", "error_rate": "errorRate", "processed": "processed",
	"pending": "pending", "failed": "failed", "avg_duration": "avgDuration",
}

func opsFromExport(pages pagesExport) (opsSeed, error) {
	var center struct {
		Ops exportedOps `json:"ops"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return opsSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Ops
	if e.Pg == nil || e.River == nil || e.Livekit == nil || e.Figures == nil || len(e.Incidents) == 0 {
		return opsSeed{}, errors.New("the sample has no System Operations figures or incidents")
	}
	s := opsSeed{Readings: map[string]float64{
		"pg_active": e.Pg.Active, "pg_max": e.Pg.Max, "pg_pool": e.Pg.Pool, "pg_query_ms": e.Pg.QueryMs, "pg_lag": e.Pg.Lag,
		"jobs_pending": e.River.Pending, "jobs_failed": e.River.Failed, "jobs_avg_min": e.River.AvgMin,
		"rtt_ms": e.Livekit.Rtt, "loss": e.Livekit.Loss, "throughput": e.Figures.Throughput, "error_rate": e.Figures.ErrorRate,
	}, Totals: map[string]int64{"processed": e.River.Processed, "rooms": e.Livekit.Rooms, "participants": e.Livekit.Participants}, Changes: map[string]int64{}, Playbook: e.Playbook}
	for api, key := range opsChangeKeys {
		change, ok := e.Figures.Changes[key]
		if !ok {
			return opsSeed{}, fmt.Errorf("the sample has no change for %s", key)
		}
		s.Changes[api] = change
	}
	var day time.Time
	for _, i := range e.Incidents {
		at, err := time.ParseInLocation(sampleReportedLayout, i.Time, eat)
		if err != nil {
			return opsSeed{}, fmt.Errorf("incident %s's time: %w", i.ID, err)
		}
		started := time.Date(sampleYear, at.Month(), at.Day(), at.Hour(), at.Minute(), 0, 0, eat)
		if d := time.Date(sampleYear, at.Month(), at.Day(), 0, 0, 0, 0, eat); d.After(day) {
			day = d
		}
		s.Incidents = append(s.Incidents, opsIncident{Ref: i.ID, Severity: i.Severity, Title: i.Title, Service: i.Service, Status: i.Status, Position: i.N, StartedAt: started})
	}
	s.Samples = opsReadingsOn(day, e)
	for _, q := range e.TopQueries {
		s.Queries = append(s.Queries, command.OpsQuery{Query: q.Q, AvgMs: q.Ms})
	}
	for _, q := range e.Queues {
		s.Queues = append(s.Queues, command.OpsQueue{Name: q.Name, Jobs: q.Jobs})
	}
	for _, r := range e.Rooms {
		s.Rooms = append(s.Rooms, command.OpsRoom{Room: r.Room, Title: r.Title, Teacher: r.Teacher, Students: r.Students, Region: r.Region, RttMs: r.Rtt, Loss: r.Loss})
	}
	return s, nil
}

// opsReadingsOn puts each chart's points on the day: the half-hourly ones every 30 minutes, the hourly ones every hour.
func opsReadingsOn(day time.Time, e exportedOps) []opsReading {
	var out []opsReading
	add := func(metric string, step time.Duration, values []float64) {
		for i, v := range values {
			out = append(out, opsReading{Metric: metric, At: day.Add(step * time.Duration(i)), Value: v})
		}
	}
	for _, p := range []string{"p50", "p95", "p99"} {
		add("latency_"+p, 30*time.Minute, e.Latency[p])
	}
	for _, c := range []string{"active", "idle", "waiting"} {
		add("conn_"+c, 30*time.Minute, e.Connections[c])
	}
	add("throughput", time.Hour, e.Throughput)
	add("error_rate", time.Hour, e.ErrorRate)
	for _, q := range []string{"good", "fair", "poor"} {
		add("quality_"+q, time.Hour, e.Quality[q])
	}
	return out
}

// opsForward is what the page brings forward so that it shows the sample's figures with the records it has.
func opsForward(s opsSeed) map[string]int64 {
	var jobs, students int64
	for _, q := range s.Queues {
		jobs += q.Jobs
	}
	for _, r := range s.Rooms {
		students += int64(r.Students)
	}
	out := map[string]int64{
		"processed": s.Totals["processed"] - jobs, "rooms": s.Totals["rooms"] - int64(len(s.Rooms)), "participants": s.Totals["participants"] - students,
	}
	for m, change := range s.Changes {
		out["change:"+m] = change
	}
	return out
}

// storeOps puts the sample's readings, lists and incidents back as the design has them: each incident on its step
// with no one's steps recorded, so a test's don't outlive a reseed.
func storeOps(ctx context.Context, tx pgx.Tx, s opsSeed) error {
	var readAt time.Time
	for _, r := range s.Samples {
		if r.At.After(readAt) {
			readAt = r.At
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_samples (metric, at, value) VALUES ($1, $2, $3)
			ON CONFLICT (metric, at) DO UPDATE SET value = EXCLUDED.value`, r.Metric, r.At, r.Value); err != nil {
			return fmt.Errorf("reading %s at %s: %w", r.Metric, r.At, err)
		}
	}
	for m, v := range s.Readings {
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_readings (measure, value, read_at) VALUES ($1, $2, $3)
			ON CONFLICT (measure) DO UPDATE SET value = EXCLUDED.value, read_at = EXCLUDED.read_at`, m, v, readAt); err != nil {
			return fmt.Errorf("figure %s: %w", m, err)
		}
	}
	if err := storeOpsLists(ctx, tx, s); err != nil {
		return err
	}
	for _, i := range s.Incidents {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO command_ops_incidents (ref, position, severity, title, service, started_at, status)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (ref) DO UPDATE SET position = EXCLUDED.position, severity = EXCLUDED.severity, title = EXCLUDED.title,
				service = EXCLUDED.service, started_at = EXCLUDED.started_at, status = EXCLUDED.status
			RETURNING id`, i.Ref, i.Position, i.Severity, i.Title, i.Service, i.StartedAt, i.Status).Scan(&id); err != nil {
			return fmt.Errorf("incident %s: %w", i.Ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_ops_incident_steps WHERE incident_id = $1`, id); err != nil {
			return fmt.Errorf("clear incident %s's steps: %w", i.Ref, err)
		}
	}
	return nil
}

// storeOpsLists replaces the slowest queries and the playbook, and puts back the sample's queues and rooms.
func storeOpsLists(ctx context.Context, tx pgx.Tx, s opsSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_ops_queries`); err != nil {
		return fmt.Errorf("clear the slowest queries: %w", err)
	}
	for n, q := range s.Queries {
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_queries (position, query, avg_ms) VALUES ($1, $2, $3)`, n+1, q.Query, q.AvgMs); err != nil {
			return fmt.Errorf("query %s: %w", q.Query, err)
		}
	}
	for n, q := range s.Queues {
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_queues (name, position, jobs) VALUES ($1, $2, $3)
			ON CONFLICT (name) DO UPDATE SET position = EXCLUDED.position, jobs = EXCLUDED.jobs`, q.Name, n+1, q.Jobs); err != nil {
			return fmt.Errorf("queue %s: %w", q.Name, err)
		}
	}
	for n, r := range s.Rooms {
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_rooms (room, position, title, teacher, students, region, rtt_ms, loss)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (room) DO UPDATE SET position = EXCLUDED.position, title = EXCLUDED.title, teacher = EXCLUDED.teacher,
				students = EXCLUDED.students, region = EXCLUDED.region, rtt_ms = EXCLUDED.rtt_ms, loss = EXCLUDED.loss`,
			r.Room, n+1, r.Title, r.Teacher, r.Students, r.Region, r.RttMs, r.Loss); err != nil {
			return fmt.Errorf("room %s: %w", r.Room, err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_ops_playbook`); err != nil {
		return fmt.Errorf("clear the playbook: %w", err)
	}
	for n, title := range s.Playbook {
		if _, err := tx.Exec(ctx, `INSERT INTO command_ops_playbook (position, title) VALUES ($1, $2)`, n+1, title); err != nil {
			return fmt.Errorf("playbook %q: %w", title, err)
		}
	}
	return nil
}

// seedOps stores the sample System Operations page and the figures its records don't count.
func seedOps(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	s, err := opsFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeOps(ctx, tx, s); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.OpsForwardPage); err != nil {
			return fmt.Errorf("clear the page's figures brought forward: %w", err)
		}
		for measure, amount := range opsForward(s) {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
				command.OpsForwardPage, measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Samples), err
}
