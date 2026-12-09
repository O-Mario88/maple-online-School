package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// Institutions & School Onboarding Pipeline (commandCenter.institutions): the 1,248 schools Maple is talking to,
// their owners, the tenant quota and the page's figures. The schools are stored; last month's figures, the growth
// trend's past months, this quarter's funnel and each country's opportunities before the records are brought
// forward (maple_brought_forward, page "institutions"). A school's last activity keeps its distance from the
// sample's now (31 October); a renewal keeps its month.

const (
	institutionsForwardPage = "institutions"
	schoolDayLayout         = "Jan 2, 2006"
	noOwner                 = "—"
)

// kpiMeasure is the measure each of the sample's KPI tiles is counted as.
var kpiMeasure = []struct{ label, measure string }{
	{"Total Registered Schools", "schools"}, {"Active Tenants", "active"}, {"Bottom-Up Opportunities", "bottom_up"},
	{"Enterprise Contracts", "enterprise"}, {"Onboarding (In Progress)", "onboarding"},
}

// growthMeasure is the figure each growth series counts this month.
var growthMeasure = map[string]string{"total": "schools", "active": "active", "bottom_up": "bottom_up", "enterprise": "enterprise"}

// funnelKeys are the funnel's steps in the sample's order.
var funnelKeys = []string{"qualified", "contacted", "negotiation", "signed", "onboarding", "active"}

type sampleSchool struct {
	Reference      string
	Name           string
	City           string
	Country        string
	Teachers       int32
	Students       int32
	Stage          string
	Plan           string
	Renewal        time.Time
	Owner          string
	Colour         string
	LastActivityAt time.Time
}

type sampleRegion struct {
	Code    string
	Schools int64
	Growth  string
}

type institutionsSeed struct {
	Schools []sampleSchool
	Quota   int32
	Deltas  map[string]string
	// Growth is the sample's ten months of each series, oldest first.
	Growth  map[string][]int64
	Funnel  []int64
	Regions []sampleRegion
}

type exportedInstitutions struct {
	Schools []struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		City     string `json:"city"`
		Flag     string `json:"flag"`
		Teachers int32  `json:"teachers"`
		Students int32  `json:"students"`
		Stage    string `json:"stage"`
		Plan     string `json:"plan"`
		Renewal  string `json:"renewal"`
		Owner    string `json:"owner"`
		Last     string `json:"last"`
		Color    string `json:"color"`
	} `json:"schools"`
	Quota     int32 `json:"quota"`
	KpiExtras map[string]struct {
		Delta string `json:"delta"`
	} `json:"kpiExtras"`
	Growth struct {
		Total      []int64 `json:"total"`
		Active     []int64 `json:"active"`
		BottomUp   []int64 `json:"bottomUp"`
		Enterprise []int64 `json:"enterprise"`
	} `json:"growth"`
	Funnel []struct {
		Value int64 `json:"value"`
	} `json:"funnel"`
	ByRegion []struct {
		Code    string `json:"code"`
		Schools int64  `json:"schools"`
		Growth  string `json:"growth"`
	} `json:"byRegion"`
}

// sampleDayMoved is one of the sample's days ("Oct 18, 2026") the same number of days before the seed's now.
func sampleDayMoved(s string, now time.Time) (time.Time, error) {
	d, err := time.ParseInLocation(schoolDayLayout, s, eat)
	if err != nil {
		return time.Time{}, fmt.Errorf("the sample day %q: %w", s, err)
	}
	sampleToday := time.Date(samplePayoutsNow.Year(), samplePayoutsNow.Month(), samplePayoutsNow.Day(), 0, 0, 0, 0, eat)
	days := sampleToday.Sub(d)
	return now.Add(-days), nil
}

func schoolsOf(e exportedInstitutions, now time.Time) ([]sampleSchool, error) {
	out := make([]sampleSchool, 0, len(e.Schools))
	for _, x := range e.Schools {
		last, err := sampleDayMoved(x.Last, now)
		if err != nil {
			return nil, fmt.Errorf("school %s: %w", x.ID, err)
		}
		s := sampleSchool{
			Reference: x.ID, Name: x.Name, City: x.City, Country: x.Flag, Teachers: x.Teachers, Students: x.Students,
			Stage: x.Stage, Plan: x.Plan, Colour: x.Color, LastActivityAt: last,
		}
		if x.Owner != noOwner {
			s.Owner = x.Owner
		}
		if x.Renewal != "" {
			if s.Renewal, err = time.Parse(sampleMonth, x.Renewal); err != nil {
				return nil, fmt.Errorf("school %s renewal %q: %w", x.ID, x.Renewal, err)
			}
		}
		out = append(out, s)
	}
	return out, nil
}

func institutionsFromExport(pages pagesExport, now time.Time) (institutionsSeed, error) {
	now = now.Truncate(time.Minute)
	var center struct {
		Institutions exportedInstitutions `json:"institutions"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return institutionsSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Institutions
	if len(e.Schools) == 0 || e.Quota <= 0 || len(e.Funnel) != len(funnelKeys) {
		return institutionsSeed{}, fmt.Errorf("the sample has no schools, quota or funnel")
	}
	schools, err := schoolsOf(e, now)
	if err != nil {
		return institutionsSeed{}, err
	}
	s := institutionsSeed{
		Schools: schools, Quota: e.Quota, Deltas: map[string]string{},
		Growth: map[string][]int64{"total": e.Growth.Total, "active": e.Growth.Active, "bottom_up": e.Growth.BottomUp, "enterprise": e.Growth.Enterprise},
	}
	for _, k := range kpiMeasure {
		x, ok := e.KpiExtras[k.label]
		if !ok {
			return institutionsSeed{}, fmt.Errorf("the sample has no %q tile", k.label)
		}
		s.Deltas[k.measure] = x.Delta
	}
	for _, f := range e.Funnel {
		s.Funnel = append(s.Funnel, f.Value)
	}
	for _, r := range e.ByRegion {
		s.Regions = append(s.Regions, sampleRegion{Code: r.Code, Schools: r.Schools, Growth: r.Growth})
	}
	return s, nil
}

// changeOf reads one of the sample's changes ("24%", "+42%", "-3%") in whole percent.
func changeOf(change string) (int64, error) {
	pct, err := strconv.ParseInt(strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(change), "+"), "%"), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("the change %q: %w", change, err)
	}
	return pct, nil
}

func figureNamed(f command.SchoolFigures, measure string) int64 {
	return map[string]int64{"schools": f.Schools, "active": f.Active, "bottom_up": f.BottomUp, "enterprise": f.Enterprise, "onboarding": f.Onboarding}[measure]
}

// institutionsForward is what the page brings forward so that it shows the sample's figures with today's records.
func institutionsForward(s institutionsSeed, rec command.InstitutionsPage, now time.Time) (map[[2]string]int64, error) {
	out := map[[2]string]int64{}
	for _, k := range kpiMeasure {
		// No count of last month's schools was kept, and the sample's small changes (15% on 59) can't be drawn from
		// a whole number of schools, so each change is brought forward as it was measured.
		pct, err := changeOf(s.Deltas[k.measure])
		if err != nil {
			return nil, fmt.Errorf("%s: %w", k.label, err)
		}
		out[[2]string{"change:" + k.measure, "all"}] = pct
	}
	last := len(rec.Growth.Months) - 1
	for series, values := range s.Growth {
		if len(values) != len(rec.Growth.Months) {
			return nil, fmt.Errorf("the sample's %s trend has %d months, the page %d", series, len(values), len(rec.Growth.Months))
		}
		for n, m := range rec.Growth.Months {
			v := values[n]
			if n == last {
				v -= figureNamed(rec.Figures, growthMeasure[series])
			}
			out[[2]string{"growth:" + series, m}] = v
		}
	}
	reached := map[string]int64{}
	for _, f := range rec.Funnel {
		reached[f.Step] = f.Schools
	}
	quarter := command.FunnelPeriod(now)
	for n, key := range funnelKeys {
		out[[2]string{"funnel:" + key, quarter}] = s.Funnel[n] - reached[key]
	}
	recorded := map[string]int64{}
	for _, r := range rec.Regions {
		recorded[r.Code] = r.Schools
	}
	for _, r := range s.Regions {
		pct, err := changeOf(r.Growth)
		if err != nil {
			return nil, fmt.Errorf("region %s: %w", r.Code, err)
		}
		// Measures are lower case: "region:ug:schools".
		code := strings.ToLower(r.Code)
		out[[2]string{"region:" + code + ":schools", "all"}] = r.Schools - recorded[r.Code]
		out[[2]string{"region:" + code + ":growth", "all"}] = pct
	}
	return out, nil
}

// storeSchools puts the sample's schools in the pipeline, as the sample has them, each owned by its admin.
func storeSchools(ctx context.Context, tx pgx.Tx, s institutionsSeed) error {
	owners := map[string]int64{}
	for _, x := range s.Schools {
		if x.Owner == "" || owners[x.Owner] != 0 {
			continue
		}
		id, err := personAs(ctx, tx, x.Owner, "admin")
		if err != nil {
			return err
		}
		owners[x.Owner] = id
	}
	batch := &pgx.Batch{}
	for _, x := range s.Schools {
		var owner, renewal any
		if x.Owner != "" {
			owner = owners[x.Owner]
		}
		if !x.Renewal.IsZero() {
			renewal = x.Renewal
		}
		batch.Queue(`INSERT INTO command_school_pipeline (reference, name, city, country_code, teachers, students, stage, plan,
			  renewal_on, owner_id, colour, last_activity_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (reference) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, country_code = EXCLUDED.country_code,
			  teachers = EXCLUDED.teachers, students = EXCLUDED.students, stage = EXCLUDED.stage, plan = EXCLUDED.plan,
			  renewal_on = EXCLUDED.renewal_on, owner_id = EXCLUDED.owner_id, colour = EXCLUDED.colour,
			  last_activity_at = EXCLUDED.last_activity_at`,
			x.Reference, x.Name, x.City, x.Country, x.Teachers, x.Students, x.Stage, x.Plan, renewal, owner, x.Colour, x.LastActivityAt)
	}
	if err := tx.SendBatch(ctx, batch).Close(); err != nil {
		return fmt.Errorf("store the sample schools: %w", err)
	}
	return nil
}

func seedInstitutions(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	s, err := institutionsFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSchools(ctx, tx, s); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_tenant_quota (seats) VALUES ($1)
			ON CONFLICT (only_row) DO UPDATE SET seats = EXCLUDED.seats, updated_at = now()`, s.Quota); err != nil {
			return fmt.Errorf("the tenant quota: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, institutionsForwardPage); err != nil {
			return fmt.Errorf("clear the institutions figures: %w", err)
		}
		rec, err := command.RecordedInstitutions(ctx, tx, now)
		if err != nil {
			return fmt.Errorf("count the schools: %w", err)
		}
		forward, err := institutionsForward(s, rec, now)
		if err != nil {
			return err
		}
		for k, amount := range forward {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, $3, $4)`,
				institutionsForwardPage, k[0], k[1], amount); err != nil {
				return fmt.Errorf("bring forward %s %s: %w", k[0], k[1], err)
			}
		}
		return nil
	})
	return len(s.Schools), err
}
