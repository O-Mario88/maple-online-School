// Maple Command › Executive Overview (GET /api/v1/command/overview/):
// serves the 8 North-Star metrics, daily signup funnel, retention cohorts, featured live classes
// (with site_assets photo paths), regional user growth, monthly GMV trend and recent platform
// activity feed from PostgreSQL.
package command

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const overviewPath = "/api/v1/command/overview/"

type OverviewNorthStarDTO struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Delta string `json:"delta"`
	From  string `json:"from"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type OverviewSignupsDTO struct {
	Visited        int64     `json:"visited"`
	Started        int64     `json:"started"`
	Completed      int64     `json:"completed"`
	Visitors       []int     `json:"visitors"`
	StartedDaily   []int     `json:"started_daily"`
	CompletedDaily []int     `json:"completed_daily"`
	Conversion     []float64 `json:"conversion"`
	Windows        []string  `json:"windows"`
}

type OverviewCohortDTO struct {
	Cohort string `json:"cohort"`
	Size   int    `json:"size"`
	D1     int    `json:"d1"`
	D7     int    `json:"d7"`
	D30    *int   `json:"d30"`
}

type OverviewLiveClassDTO struct {
	Title    string  `json:"title"`
	Teacher  string  `json:"teacher"`
	Students int     `json:"students"`
	Progress float64 `json:"progress"`
	Photo    string  `json:"photo"`
}

type OverviewLiveDTO struct {
	InProgress int64                  `json:"in_progress"`
	Teaching   int64                  `json:"teaching"`
	Upcoming   int64                  `json:"upcoming"`
	Ended      int64                  `json:"ended"`
	Classes    []OverviewLiveClassDTO `json:"classes"`
}

type OverviewRegionDTO struct {
	Country string `json:"country"`
	Code    string `json:"code"`
	Users   int    `json:"users"`
	Growth  string `json:"growth"`
}

type OverviewGmvDTO struct {
	Total     int64     `json:"total"`
	Delta     string    `json:"delta"`
	Months    []string  `json:"months"`
	Tuition   []float64 `json:"tuition"`
	Resources []float64 `json:"resources"`
	Other     []float64 `json:"other"`
	Windows   []string  `json:"windows"`
}

type OverviewActivityDTO struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	When  string `json:"when"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type OverviewPage struct {
	NorthStar     []OverviewNorthStarDTO `json:"north_star"`
	Signups       OverviewSignupsDTO     `json:"signups"`
	Cohorts       []OverviewCohortDTO    `json:"cohorts"`
	CohortWindows []string               `json:"cohort_windows"`
	Live          OverviewLiveDTO        `json:"live"`
	Regions       []OverviewRegionDTO    `json:"regions"`
	Gmv           OverviewGmvDTO         `json:"gmv"`
	Activity      []OverviewActivityDTO  `json:"activity"`
	Updated       string                 `json:"updated"`
	Periods       []string               `json:"periods"`
	Ranges        []string               `json:"ranges"`
}

func (h *Handler) loadOverview(ctx context.Context) (OverviewPage, error) {
	page := OverviewPage{
		NorthStar: []OverviewNorthStarDTO{},
		Signups: OverviewSignupsDTO{
			Visitors:       []int{},
			StartedDaily:   []int{},
			CompletedDaily: []int{},
			Conversion:     []float64{},
			Windows:        []string{"Last 30 Days", "Last 7 Days", "Last 90 Days"},
		},
		Cohorts:       []OverviewCohortDTO{},
		CohortWindows: []string{"Signups from Oct 2026", "Signups from Sep 2026"},
		Live:          OverviewLiveDTO{Classes: []OverviewLiveClassDTO{}},
		Regions:       []OverviewRegionDTO{},
		Gmv: OverviewGmvDTO{
			Delta:     "23%",
			Months:    []string{},
			Tuition:   []float64{},
			Resources: []float64{},
			Other:     []float64{},
			Windows:   []string{"Last 6 Months", "Last 12 Months"},
		},
		Activity: []OverviewActivityDTO{},
		Updated:  "2 minutes ago",
		Periods:  []string{"This Month", "Last Month", "This Quarter"},
		Ranges:   []string{"Oct 1, 2026 – Oct 31, 2026", "Sep 1, 2026 – Sep 30, 2026", "Jul 1, 2026 – Sep 30, 2026"},
	}

	nsRows, err := h.pool.Query(ctx, `
		SELECT label, value, delta, from_label, icon, tone
		FROM command_overview_north_star
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview north_star: %w", err)
	}
	defer nsRows.Close()
	for nsRows.Next() {
		var ns OverviewNorthStarDTO
		if err := nsRows.Scan(&ns.Label, &ns.Value, &ns.Delta, &ns.From, &ns.Icon, &ns.Tone); err != nil {
			return page, fmt.Errorf("scan overview north_star: %w", err)
		}
		page.NorthStar = append(page.NorthStar, ns)
	}
	if err := nsRows.Err(); err != nil {
		return page, err
	}

	sRows, err := h.pool.Query(ctx, `
		SELECT visitors, started, completed, conversion_pct
		FROM command_overview_signups_daily
		ORDER BY day_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview signups: %w", err)
	}
	defer sRows.Close()
	for sRows.Next() {
		var v, st, comp int
		var conv float64
		if err := sRows.Scan(&v, &st, &comp, &conv); err != nil {
			return page, fmt.Errorf("scan overview signup day: %w", err)
		}
		page.Signups.Visitors = append(page.Signups.Visitors, v)
		page.Signups.StartedDaily = append(page.Signups.StartedDaily, st)
		page.Signups.CompletedDaily = append(page.Signups.CompletedDaily, comp)
		page.Signups.Conversion = append(page.Signups.Conversion, conv)
	}
	if err := sRows.Err(); err != nil {
		return page, err
	}

	cRows, err := h.pool.Query(ctx, `
		SELECT cohort, size, d1, d7, d30
		FROM command_overview_cohorts
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview cohorts: %w", err)
	}
	defer cRows.Close()
	for cRows.Next() {
		var c OverviewCohortDTO
		if err := cRows.Scan(&c.Cohort, &c.Size, &c.D1, &c.D7, &c.D30); err != nil {
			return page, fmt.Errorf("scan overview cohort: %w", err)
		}
		page.Cohorts = append(page.Cohorts, c)
	}
	if err := cRows.Err(); err != nil {
		return page, err
	}

	lRows, err := h.pool.Query(ctx, `
		SELECT title, teacher, students, progress, photo_key
		FROM command_overview_live_classes
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview live classes: %w", err)
	}
	defer lRows.Close()
	for lRows.Next() {
		var cls OverviewLiveClassDTO
		var key string
		if err := lRows.Scan(&cls.Title, &cls.Teacher, &cls.Students, &cls.Progress, &key); err != nil {
			return page, fmt.Errorf("scan overview live class: %w", err)
		}
		if key != "" && !strings.HasPrefix(key, "/") && !strings.HasPrefix(key, "http") {
			cls.Photo = "/api/v1/site/assets/" + key
		} else {
			cls.Photo = key
		}
		page.Live.Classes = append(page.Live.Classes, cls)
	}
	if err := lRows.Err(); err != nil {
		return page, err
	}

	rRows, err := h.pool.Query(ctx, `
		SELECT country, code, users_count, growth
		FROM command_overview_regions
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview regions: %w", err)
	}
	defer rRows.Close()
	for rRows.Next() {
		var r OverviewRegionDTO
		if err := rRows.Scan(&r.Country, &r.Code, &r.Users, &r.Growth); err != nil {
			return page, fmt.Errorf("scan overview region: %w", err)
		}
		page.Regions = append(page.Regions, r)
	}
	if err := rRows.Err(); err != nil {
		return page, err
	}

	gRows, err := h.pool.Query(ctx, `
		SELECT label, tuition_m, resources_m, other_m
		FROM command_overview_gmv_monthly
		ORDER BY month_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview gmv: %w", err)
	}
	defer gRows.Close()
	for gRows.Next() {
		var lbl string
		var tui, res, oth float64
		if err := gRows.Scan(&lbl, &tui, &res, &oth); err != nil {
			return page, fmt.Errorf("scan overview gmv: %w", err)
		}
		page.Gmv.Months = append(page.Gmv.Months, lbl)
		page.Gmv.Tuition = append(page.Gmv.Tuition, tui)
		page.Gmv.Resources = append(page.Gmv.Resources, res)
		page.Gmv.Other = append(page.Gmv.Other, oth)
	}
	if err := gRows.Err(); err != nil {
		return page, err
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT title, body, when_label, icon, tone
		FROM command_overview_activity
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load overview activity: %w", err)
	}
	defer aRows.Close()
	for aRows.Next() {
		var a OverviewActivityDTO
		if err := aRows.Scan(&a.Title, &a.Body, &a.When, &a.Icon, &a.Tone); err != nil {
			return page, fmt.Errorf("scan overview activity: %w", err)
		}
		page.Activity = append(page.Activity, a)
	}
	if err := aRows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'overview' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load overview brought forward: %w", err)
	}
	defer bfRows.Close()
	for bfRows.Next() {
		var measure string
		var amt int64
		if err := bfRows.Scan(&measure, &amt); err != nil {
			return page, fmt.Errorf("scan overview brought forward: %w", err)
		}
		switch measure {
		case "signups_visited":
			page.Signups.Visited = amt
		case "signups_started":
			page.Signups.Started = amt
		case "signups_completed":
			page.Signups.Completed = amt
		case "live_in_progress":
			page.Live.InProgress = amt
		case "live_teaching":
			page.Live.Teaching = amt
		case "live_upcoming":
			page.Live.Upcoming = amt
		case "live_ended":
			page.Live.Ended = amt
		case "gmv_total":
			page.Gmv.Total = amt
		case "gmv_delta_pct":
			page.Gmv.Delta = fmt.Sprintf("%d%%", amt)
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	return page, nil
}

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadOverview(r.Context())
	if err != nil {
		fail(w, "load overview", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
