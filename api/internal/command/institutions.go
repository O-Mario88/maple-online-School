package command

// Maple Command › Institutions & School Onboarding Pipeline. The schools and their stages are records; today's
// figures are counted from them. Last month's figures, each past month of the growth trend, this quarter's funnel
// before its stage moves were kept, and each country's opportunities before its records are brought forward
// (maple_brought_forward, page "institutions"): the page adds the records to them. Each tile's change from last
// month and each country's growth are brought forward as they were measured (percent), as no monthly count of the
// schools was kept before these records.

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	institutionsPath = "/api/v1/command/institutions/"
	institutionsPage = "institutions"
	activeTenant     = "Active Tenant"
	// minTeachers active teachers make a school a bottom-up sales opportunity.
	minTeachers  = 3
	growthMonths = 10
	// topRegions countries are named on the page; the rest count under otherRegion.
	topRegions  = 7
	otherRegion = "XX"
	monthLayout = "2006-01"
)

// stages are the pipeline's stages in order; a school moves one on at a time.
var stages = []string{"Registered", "Qualified", "In Negotiation", "Contract Signed", "Onboarding", activeTenant}

// funnelSteps are this quarter's funnel, from qualified to live, and the stage a move into counts for each.
var funnelSteps = []struct{ key, stage string }{
	{"qualified", "Qualified"}, {"contacted", "Qualified"}, {"negotiation", "In Negotiation"},
	{"signed", "Contract Signed"}, {"onboarding", "Onboarding"}, {"active", activeTenant},
}

type PipelineSchool struct {
	Reference   string `json:"reference"`
	Name        string `json:"name"`
	City        string `json:"city"`
	CountryCode string `json:"country_code"`
	Teachers    int    `json:"teachers"`
	Students    int    `json:"students"`
	Stage       string `json:"stage"`
	Plan        string `json:"plan"`
	// Renewal is the active tenant's renewal date (YYYY-MM-DD), or "".
	Renewal        string    `json:"renewal"`
	Owner          string    `json:"owner"`
	Colour         string    `json:"colour"`
	LastActivityAt time.Time `json:"last_activity_at"`
}

type SchoolFigures struct {
	Schools    int64 `json:"schools"`
	Active     int64 `json:"active"`
	BottomUp   int64 `json:"bottom_up"`
	Enterprise int64 `json:"enterprise"`
	Onboarding int64 `json:"onboarding"`
}

type SchoolGrowth struct {
	Months     []string `json:"months"`
	Total      []int64  `json:"total"`
	Active     []int64  `json:"active"`
	BottomUp   []int64  `json:"bottom_up"`
	Enterprise []int64  `json:"enterprise"`
}

type FunnelStep struct {
	Step    string `json:"step"`
	Schools int64  `json:"schools"`
}

type RegionSchools struct {
	Code    string `json:"code"`
	Schools int64  `json:"schools"`
	// Growth is the country's growth in opportunities, in percent.
	Growth int64 `json:"growth"`
}

type InstitutionsPage struct {
	AsOf      string           `json:"as_of"`
	Quota     int              `json:"quota"`
	QuotaUsed int              `json:"quota_used"`
	Schools   []PipelineSchool `json:"schools"`
	Figures   SchoolFigures    `json:"figures"`
	// Changes are each figure's change from last month, in percent.
	Changes SchoolFigures   `json:"changes"`
	Growth  SchoolGrowth    `json:"growth"`
	Funnel  []FunnelStep    `json:"funnel"`
	Regions []RegionSchools `json:"regions"`
}

// bottomUp says whether teachers already use Maple at the school (three or more) and no contract is signed yet.
func bottomUp(teachers int, stage string) bool {
	return teachers >= minTeachers && slices.Index(stages, stage) <= slices.Index(stages, "In Negotiation")
}

func schoolOf(r dbgen.SchoolPipelineRow) PipelineSchool {
	s := PipelineSchool{
		Reference: r.Reference, Name: r.Name, City: r.City, CountryCode: r.CountryCode, Teachers: int(r.Teachers),
		Students: int(r.Students), Stage: r.Stage, Plan: r.Plan, Owner: r.Owner, Colour: r.Colour, LastActivityAt: r.LastActivityAt.Time,
	}
	if r.RenewalOn.Valid {
		s.Renewal = r.RenewalOn.Time.Format(time.DateOnly)
	}
	return s
}

func figuresOf(list []PipelineSchool) SchoolFigures {
	var f SchoolFigures
	for _, s := range list {
		f.Schools++
		switch {
		case s.Stage == activeTenant:
			f.Active++
		case s.Stage == "Contract Signed" || s.Stage == "Onboarding":
			f.Onboarding++
		}
		if bottomUp(s.Teachers, s.Stage) {
			f.BottomUp++
		}
		if s.Plan == "Enterprise" {
			f.Enterprise++
		}
	}
	return f
}

func changesOf(f forwardOf) SchoolFigures {
	p := func(k string) int64 { return f.get("change:"+k, allPeriods) }
	return SchoolFigures{Schools: p("schools"), Active: p("active"), BottomUp: p("bottom_up"), Enterprise: p("enterprise"), Onboarding: p("onboarding")}
}

// growthOf is the last ten months, oldest first: each brought forward, with this month adding today's figures.
func growthOf(f forwardOf, now SchoolFigures, today time.Time) SchoolGrowth {
	g := SchoolGrowth{}
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	for k := growthMonths - 1; k >= 0; k-- {
		m := first.AddDate(0, -k, 0).Format(monthLayout)
		at := func(series string, live int64) int64 {
			v := f.get("growth:"+series, m)
			if k == 0 {
				v += live
			}
			return v
		}
		g.Months = append(g.Months, m)
		g.Total = append(g.Total, at("total", now.Schools))
		g.Active = append(g.Active, at("active", now.Active))
		g.BottomUp = append(g.BottomUp, at("bottom_up", now.BottomUp))
		g.Enterprise = append(g.Enterprise, at("enterprise", now.Enterprise))
	}
	return g
}

// quarterStart is the first day of today's quarter.
func quarterStart(today time.Time) time.Time {
	m := (int(today.Month())-1)/3*3 + 1
	return time.Date(today.Year(), time.Month(m), 1, 0, 0, 0, 0, eat)
}

// FunnelPeriod is the period this quarter's funnel is brought forward under: the quarter's first month.
func FunnelPeriod(now time.Time) string { return quarterStart(now.In(eat)).Format(monthLayout) }

func funnelOf(ctx context.Context, q *dbgen.Queries, f forwardOf, today time.Time) ([]FunnelStep, error) {
	since := quarterStart(today)
	moves, err := q.StageEventsSince(ctx, pgTime(since))
	if err != nil {
		return nil, fmt.Errorf("stage events: %w", err)
	}
	reached := map[string]int64{}
	for _, m := range moves {
		reached[m.Stage] = m.Schools
	}
	out := make([]FunnelStep, 0, len(funnelSteps))
	for _, s := range funnelSteps {
		out = append(out, FunnelStep{Step: s.key, Schools: f.get("funnel:"+s.key, since.Format(monthLayout)) + reached[s.stage]})
	}
	return out, nil
}

// regionsOf counts the bottom-up opportunities by country, the most first: the top seven by name, the rest as Other.
func regionsOf(list []PipelineSchool, f forwardOf) []RegionSchools {
	by := map[string]*RegionSchools{}
	at := func(code string) *RegionSchools {
		if by[code] == nil {
			by[code] = &RegionSchools{Code: code}
		}
		return by[code]
	}
	for k, v := range f {
		code, measure, ok := strings.Cut(strings.TrimPrefix(k[0], "region:"), ":")
		if !ok || !strings.HasPrefix(k[0], "region:") || k[1] != allPeriods {
			continue
		}
		code = strings.ToUpper(code)
		if measure == "schools" {
			at(code).Schools += v
		} else if measure == "growth" {
			at(code).Growth = v
		}
	}
	for _, s := range list {
		if bottomUp(s.Teachers, s.Stage) {
			at(s.CountryCode).Schools++
		}
	}
	named := make([]RegionSchools, 0, len(by))
	other := RegionSchools{Code: otherRegion}
	for code, r := range by {
		if code == otherRegion {
			other.Schools, other.Growth = other.Schools+r.Schools, r.Growth
			continue
		}
		named = append(named, *r)
	}
	slices.SortFunc(named, func(a, b RegionSchools) int {
		if a.Schools != b.Schools {
			return int(b.Schools - a.Schools)
		}
		return strings.Compare(a.Code, b.Code)
	})
	if len(named) > topRegions {
		for _, r := range named[topRegions:] {
			other.Schools += r.Schools
		}
		named = named[:topRegions]
	}
	if other.Schools > 0 || other.Growth != 0 {
		named = append(named, other)
	}
	return named
}

func institutionsOn(ctx context.Context, q *dbgen.Queries, f forwardOf, now time.Time) (InstitutionsPage, error) {
	rows, err := q.SchoolPipeline(ctx)
	if err != nil {
		return InstitutionsPage{}, fmt.Errorf("pipeline: %w", err)
	}
	quota, err := q.TenantQuota(ctx)
	if err != nil {
		return InstitutionsPage{}, fmt.Errorf("quota: %w", err)
	}
	list := make([]PipelineSchool, 0, len(rows))
	for _, r := range rows {
		list = append(list, schoolOf(r))
	}
	today := now.In(eat)
	figures := figuresOf(list)
	funnel, err := funnelOf(ctx, q, f, today)
	if err != nil {
		return InstitutionsPage{}, err
	}
	return InstitutionsPage{
		AsOf: today.Format(time.DateOnly), Quota: int(quota), QuotaUsed: int(figures.Active), Schools: list, Figures: figures,
		Changes: changesOf(f), Growth: growthOf(f, figures, today), Funnel: funnel, Regions: regionsOf(list, f),
	}, nil
}

// RecordedInstitutions is the page from its records alone, without anything brought forward: what the seeder
// subtracts so that the page shows the design's figures.
func RecordedInstitutions(ctx context.Context, db dbgen.DBTX, now time.Time) (InstitutionsPage, error) {
	return institutionsOn(ctx, dbgen.New(db), forwardOf{}, now)
}

func (h *Handler) institutions(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleBroughtForward(r.Context(), institutionsPage)
	if err != nil {
		fail(w, "institutions forward", err)
		return
	}
	page, err := institutionsOn(r.Context(), q, forwardFrom(rows), h.now())
	if err != nil {
		fail(w, "institutions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
