package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Executive Overview (commandCenter.overview):
// seeds North-Star metrics, daily signup funnel, retention cohorts, featured live classes (storing
// their tutor photos into site_assets under overview/), regional growth, GMV monthly series,
// recent activity feed and aggregate headline figures into PostgreSQL.

type ovNorthStarSeed struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Delta string `json:"delta"`
	From  string `json:"from"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type ovSignupsSeed struct {
	Visited        int64     `json:"visited"`
	Started        int64     `json:"started"`
	Completed      int64     `json:"completed"`
	Visitors       []int     `json:"visitors"`
	StartedDaily   []int     `json:"startedDaily"`
	CompletedDaily []int     `json:"completedDaily"`
	Conversion     []float64 `json:"conversion"`
}

type ovCohortSeed struct {
	Cohort string `json:"cohort"`
	Size   int    `json:"size"`
	D1     int    `json:"d1"`
	D7     int    `json:"d7"`
	D30    *int   `json:"d30"`
}

type ovAssetPath string

func (p *ovAssetPath) UnmarshalJSON(b []byte) error {
	var s string
	if json.Unmarshal(b, &s) == nil {
		*p = ovAssetPath(s)
		return nil
	}
	var obj struct {
		Asset string `json:"$asset"`
	}
	if err := json.Unmarshal(b, &obj); err != nil {
		return err
	}
	*p = ovAssetPath(obj.Asset)
	return nil
}

type ovLiveClassSeed struct {
	Title    string      `json:"title"`
	Teacher  string      `json:"teacher"`
	Students int         `json:"students"`
	Progress float64     `json:"progress"`
	Photo    ovAssetPath `json:"photo"`
}

type ovLiveSeed struct {
	InProgress int64             `json:"inProgress"`
	Teaching   int64             `json:"teaching"`
	Upcoming   int64             `json:"upcoming"`
	Ended      int64             `json:"ended"`
	Classes    []ovLiveClassSeed `json:"classes"`
}

type ovRegionSeed struct {
	Country string `json:"country"`
	Code    string `json:"code"`
	Users   int    `json:"users"`
	Growth  string `json:"growth"`
}

type ovGmvSeed struct {
	Total     int64     `json:"total"`
	Delta     string    `json:"delta"`
	Months    []string  `json:"months"`
	Tuition   []float64 `json:"tuition"`
	Resources []float64 `json:"resources"`
	Other     []float64 `json:"other"`
}

type ovActivitySeed struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	When  string `json:"when"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type overviewSeed struct {
	northStar []ovNorthStarSeed
	signups   ovSignupsSeed
	cohorts   []ovCohortSeed
	live      ovLiveSeed
	regions   []ovRegionSeed
	gmv       ovGmvSeed
	activity  []ovActivitySeed
}

func overviewFromExport(raw json.RawMessage) (overviewSeed, error) {
	var o struct {
		NorthStar []ovNorthStarSeed `json:"northStar"`
		Signups   ovSignupsSeed     `json:"signups"`
		Cohorts   []ovCohortSeed    `json:"cohorts"`
		Live      ovLiveSeed        `json:"live"`
		Regions   []ovRegionSeed    `json:"regions"`
		Gmv       ovGmvSeed         `json:"gmv"`
		Activity  []ovActivitySeed  `json:"activity"`
	}
	if err := json.Unmarshal(raw, &o); err != nil {
		return overviewSeed{}, fmt.Errorf("read overview export: %w", err)
	}
	if len(o.NorthStar) == 0 {
		return overviewSeed{}, fmt.Errorf("overview export has no northStar metrics")
	}
	n := len(o.Signups.Visitors)
	if n == 0 || len(o.Signups.StartedDaily) != n || len(o.Signups.CompletedDaily) != n || len(o.Signups.Conversion) != n {
		return overviewSeed{}, fmt.Errorf("overview export has mismatched signups daily lengths")
	}
	m := len(o.Gmv.Months)
	if m == 0 || len(o.Gmv.Tuition) != m || len(o.Gmv.Resources) != m || len(o.Gmv.Other) != m {
		return overviewSeed{}, fmt.Errorf("overview export has mismatched gmv monthly lengths")
	}
	return overviewSeed{
		northStar: o.NorthStar,
		signups:   o.Signups,
		cohorts:   o.Cohorts,
		live:      o.Live,
		regions:   o.Regions,
		gmv:       o.Gmv,
		activity:  o.Activity,
	}, nil
}

func seedOverview(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var cc struct {
		Overview json.RawMessage `json:"overview"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.Overview) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.overview: %v", err)
	}
	seed, err := overviewFromExport(cc.Overview)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM command_overview_north_star`,
			`DELETE FROM command_overview_signups_daily`,
			`DELETE FROM command_overview_cohorts`,
			`DELETE FROM command_overview_live_classes`,
			`DELETE FROM command_overview_regions`,
			`DELETE FROM command_overview_gmv_monthly`,
			`DELETE FROM command_overview_activity`,
			`DELETE FROM maple_brought_forward WHERE page = 'overview'`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		for i, ns := range seed.northStar {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_north_star (label, value, delta, from_label, icon, tone, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				ns.Label, ns.Value, ns.Delta, ns.From, ns.Icon, ns.Tone, i+1); err != nil {
				return err
			}
		}
		for i := range seed.signups.Visitors {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_signups_daily (day_order, visitors, started, completed, conversion_pct)
				VALUES ($1, $2, $3, $4, $5)`,
				i+1, seed.signups.Visitors[i], seed.signups.StartedDaily[i], seed.signups.CompletedDaily[i], seed.signups.Conversion[i]); err != nil {
				return err
			}
		}
		for i, c := range seed.cohorts {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_cohorts (cohort, size, d1, d7, d30, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				c.Cohort, c.Size, c.D1, c.D7, c.D30, i+1); err != nil {
				return err
			}
		}
		for i, cls := range seed.live.Classes {
			photo := string(cls.Photo)
			base := filepath.Base(photo)
			if base == "" || base == "." {
				base = fmt.Sprintf("livehub-tutor-%d.png", (i%4)+1)
			}
			key := "overview/" + strings.ToLower(base)
			if appRoot != "" && photo != "" {
				rel := strings.TrimPrefix(photo, "@/")
				data, readErr := os.ReadFile(filepath.Join(appRoot, rel))
				if readErr != nil {
					data, readErr = os.ReadFile(filepath.Join(appRoot, "src", rel))
				}
				if readErr == nil {
					ct := "image/png"
					if strings.HasSuffix(strings.ToLower(base), ".jpg") || strings.HasSuffix(strings.ToLower(base), ".jpeg") {
						ct = "image/jpeg"
					}
					if _, err := tx.Exec(ctx, `
						INSERT INTO site_assets (key, content_type, bytes)
						VALUES ($1, $2, $3)
						ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
						key, ct, data); err != nil {
						return err
					}
				}
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_live_classes (title, teacher, students, progress, photo_key, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				cls.Title, cls.Teacher, cls.Students, cls.Progress, key, i+1); err != nil {
				return err
			}
		}
		for i, r := range seed.regions {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_regions (country, code, users_count, growth, sort_order)
				VALUES ($1, $2, $3, $4, $5)`,
				r.Country, r.Code, r.Users, r.Growth, i+1); err != nil {
				return err
			}
		}
		for i, lbl := range seed.gmv.Months {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_gmv_monthly (month_order, label, tuition_m, resources_m, other_m)
				VALUES ($1, $2, $3, $4, $5)`,
				i+1, lbl, seed.gmv.Tuition[i], seed.gmv.Resources[i], seed.gmv.Other[i]); err != nil {
				return err
			}
		}
		for i, a := range seed.activity {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_overview_activity (title, body, when_label, icon, tone, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				a.Title, a.Body, a.When, a.Icon, a.Tone, i+1); err != nil {
				return err
			}
		}
		for _, kv := range []struct {
			k string
			v int64
		}{
			{"signups_visited", seed.signups.Visited},
			{"signups_started", seed.signups.Started},
			{"signups_completed", seed.signups.Completed},
			{"live_in_progress", seed.live.InProgress},
			{"live_teaching", seed.live.Teaching},
			{"live_upcoming", seed.live.Upcoming},
			{"live_ended", seed.live.Ended},
			{"gmv_total", seed.gmv.Total},
			{"gmv_delta_pct", 23},
		} {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('overview', $1, 'all', $2)`, kv.k, kv.v); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.northStar), nil
}
