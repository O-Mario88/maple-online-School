package usergrowth

import (
	"context"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/cellmeter"
)

const (
	// cellMinutes is how far back a cell's health is judged. A cell writes a row a minute, so one unheard of for that
	// long is out of reach.
	cellMinutes = 10
	// slowMS and failingPct are what makes a cell degraded: taking that long to answer, or failing that often.
	slowMS     = 100
	failingPct = 2
	// demandMonths is how far back people waiting for a curriculum are counted.
	demandMonths = 6

	healthy     = "healthy"
	degraded    = "degraded"
	unavailable = "unavailable"
)

// dataLaws are the data-protection laws of the countries Maple is open in or preparing for.
var dataLaws = map[string]string{
	"UG": "Uganda: Data Protection and Privacy Act, 2019",
	"KE": "Kenya: Data Protection Act, 2019",
	"TZ": "Tanzania: Personal Data Protection Act, 2022",
	"RW": "Rwanda: Law No. 058/2021 on personal data and privacy",
	"NG": "Nigeria: Data Protection Act, 2023",
	"GH": "Ghana: Data Protection Act, 2012",
	"ZA": "South Africa: Protection of Personal Information Act, 2013",
	"GB": "United Kingdom: UK GDPR and Data Protection Act 2018",
}

// curriculumNames are what school onboarding's curricula are called here. Those Maple has built aren't waited for.
var curriculumNames = map[string]string{"kcse": "KCSE", "waec": "WAEC", "igcse": "IGCSE", "ib": "IB"}

// readCells judges each cell on its last minutes. In the sample there is no server behind the readings, so now is when
// the last was made.
func (h *Handler) readCells(ctx context.Context, out *Regions) error {
	now := h.now()
	if out.Sample {
		if err := h.pool.QueryRow(ctx, `SELECT COALESCE(max(at), $1) FROM cell_readings`, now).Scan(&now); err != nil {
			return fmt.Errorf("the sample's cells: %w", err)
		}
	}
	type reading struct {
		requests, ms, failed int64
		heard                time.Time
	}
	found := map[string]reading{}
	rows, err := h.pool.Query(ctx, `SELECT cell, max(at), COALESCE(sum(requests) FILTER (WHERE at > $1), 0)::bigint,
			COALESCE(sum(total_ms) FILTER (WHERE at > $1), 0)::bigint, COALESCE(sum(failed) FILTER (WHERE at > $1), 0)::bigint
		FROM cell_readings WHERE at <= $2 GROUP BY cell`, now.Add(-cellMinutes*time.Minute), now)
	if err != nil {
		return fmt.Errorf("cells: %w", err)
	}
	var cell string
	var x reading
	if _, err := pgx.ForEachRow(rows, []any{&cell, &x.heard, &x.requests, &x.ms, &x.failed}, func() error { found[cell] = x; return nil }); err != nil {
		return fmt.Errorf("cells: %w", err)
	}
	var requests, ms int64
	out.Cells = make([]CellHealth, 0, len(cellmeter.Cells))
	for _, cell := range cellmeter.Cells {
		c := CellHealth{Cell: cell, Status: unavailable, Countries: cells[cell], Laws: []string{}}
		for _, country := range c.Countries {
			if law, ok := dataLaws[country]; ok {
				c.Laws = append(c.Laws, law)
			}
		}
		x, ok := found[cell]
		if ok {
			c.HeardAt = x.heard.In(eat).Format(time.RFC3339)
		}
		if ok && now.Sub(x.heard) < cellMinutes*time.Minute {
			c.Status = healthy
			if x.requests > 0 {
				took, failed := mean(x.ms, x.requests), math.Round(1000*float64(x.failed)/float64(x.requests))/10
				c.LatencyMS, c.FailedPct = &took, &failed
				if took >= slowMS || failed >= failingPct {
					c.Status = degraded
				}
			}
			requests, ms = requests+x.requests, ms+x.ms
		}
		out.Cells = append(out.Cells, c)
	}
	if requests > 0 {
		took := mean(ms, requests)
		out.LatencyMS = &took
	}
	return nil
}

func mean(total, n int64) int64 { return int64(math.Round(float64(total) / float64(n))) }

// readLaunches reads what each country's opening rests on. It follows readCells, which says whether its cell answers.
func (h *Handler) readLaunches(ctx context.Context, out *Regions) error {
	rows, err := h.pool.Query(ctx, `SELECT l.country, l.stage, (SELECT count(*) FROM launch_waitlist w WHERE w.country = l.country), l.curriculum, l.board, l.rails,
			EXISTS (SELECT 1 FROM maple_integrations m WHERE m.name = ANY(l.rails) AND m.status = 'Connected'), COALESCE(l.tax_residency, '')
		FROM country_launches l ORDER BY array_position('{live,pilot,waitlist}'::text[], l.stage), l.country`)
	if err != nil {
		return fmt.Errorf("launches: %w", err)
	}
	out.Launches, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Launch, error) {
		var l Launch
		err := row.Scan(&l.Country, &l.Stage, &l.Waiting, &l.Curriculum, &l.Board, &l.Rails, &l.Payments, &l.Tax)
		cell := cellOf(l.Country)
		l.Routing = slices.ContainsFunc(out.Cells, func(c CellHealth) bool { return c.Cell == cell && c.Status != unavailable })
		return l, err
	})
	if err != nil {
		return fmt.Errorf("launches: %w", err)
	}
	return nil
}

// readDemand counts who asked for a curriculum Maple hasn't opened: people who signed up and are waiting, and schools
// that chose one while setting up.
func (h *Handler) readDemand(ctx context.Context, out *Regions) error {
	keys, names := make([]string, 0, len(curriculumNames)), make([]string, 0, len(curriculumNames))
	for k, v := range curriculumNames {
		keys, names = append(keys, k), append(names, v)
	}
	rows, err := h.pool.Query(ctx, `SELECT curriculum, sum(n)::bigint FROM (
			SELECT curriculum, count(*) AS n FROM launch_waitlist WHERE created_at > $1 GROUP BY 1
			UNION ALL SELECT k.name, count(*) FROM school_onboarding o JOIN unnest($2::text[], $3::text[]) k (key, name) ON k.key = o.curriculum WHERE o.updated_at > $1 GROUP BY 1) x
		GROUP BY 1 ORDER BY 2 DESC, 1`, h.now().AddDate(0, -demandMonths, 0), keys, names)
	if err != nil {
		return fmt.Errorf("demand: %w", err)
	}
	if out.Demand, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Demand]); err != nil {
		return fmt.Errorf("demand: %w", err)
	}
	return nil
}
