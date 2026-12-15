package admissions

// School Growth (school admin › School Growth): a term's School Network figures for the school's own leaders. Every
// figure is what Maple's records count plus what the school brought forward from before them (school_brought_forward,
// page "growth"); the admissions measures (profile views, recommendation impressions, the funnel) are the Admissions
// page's own. Breakdowns never name a group smaller than GrowthMinCohort, and the insights come from the profile and
// the term's figures.

import (
	"context"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// GrowthPage is the page name School Growth's brought-forward figures are kept under.
const GrowthPage = "growth"

// GrowthMinCohort is the smallest group a breakdown names (the app's MIN_COHORT); smaller ones are merged into Other.
const GrowthMinCohort = 10

const (
	trendLen       = 6
	fullGallery    = 6
	completeAt     = 90
	deadlineNotice = 14 * 24 * time.Hour
	percent        = 100
)

// growthKpis are the measures School Growth compares with the term before; views and impressions are admissions
// measures, the rest are School Growth's own.
var growthKpis = map[string]string{"views": "visits", "impressions": "impressions", "clicks": "clicks", "likes": "likes",
	"saves": "saves", "comments": "comments"}

// fixedSections are the profile sections whose views are admissions measures.
var fixedSections = []struct{ label, measure string }{{"Overview", "visits"}, {"Admissions", "admissions_visits"}}

// GrowthRecords counts what Maple's records hold for School Growth in a term, before anything brought forward.
func GrowthRecords(ctx context.Context, q *dbgen.Queries, school int64, t dbgen.AdmissionsTermsRow) (map[string]int64, error) {
	r, err := q.GrowthRecordsInTerm(ctx, dbgen.GrowthRecordsInTermParams{SchoolID: school, Starts: t.StartDate, Ends: t.EndDate})
	if err != nil {
		return nil, fmt.Errorf("growth records: %w", err)
	}
	return map[string]int64{"likes": r.Likes, "saves": r.Saves, "comments": r.Comments}, nil
}

// TrendMonths are the six whole months School Growth charts for a term: up to its last month once it has ended, or
// up to last month while it runs.
func TrendMonths(t dbgen.AdmissionsTermsRow, today time.Time) []time.Time {
	end := t.EndDate.Time
	last := time.Date(end.Year(), end.Month(), 1, 0, 0, 0, 0, time.UTC)
	if !end.Before(today) {
		last = time.Date(today.Year(), today.Month()-1, 1, 0, 0, 0, 0, time.UTC)
	}
	out := make([]time.Time, trendLen)
	for i := range out {
		out[i] = last.AddDate(0, i-(trendLen-1), 0)
	}
	return out
}

// GrowthMonthRecords counts each month's profile views and applications started in the months School Growth charts,
// keyed "trend:views:2026-11" and "trend:applications:2026-11".
func GrowthMonthRecords(ctx context.Context, q *dbgen.Queries, school int64, months []time.Time) (map[string]int64, error) {
	rows, err := q.GrowthMonths(ctx, dbgen.GrowthMonthsParams{SchoolID: school,
		First: pgtype.Date{Time: months[0], Valid: true}, Last: pgtype.Date{Time: months[len(months)-1], Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("growth months: %w", err)
	}
	out := map[string]int64{}
	for _, r := range rows {
		out["trend:views:"+r.Month], out["trend:applications:"+r.Month] = r.Views, r.Applications
	}
	return out, nil
}

// growthFigures are a term's School Growth measures, records plus what was brought forward; months adds the trend.
func (h *Handler) growthFigures(ctx context.Context, school int64, t dbgen.AdmissionsTermsRow, months []time.Time) (figures, error) {
	f, err := GrowthRecords(ctx, h.q, school, t)
	if err != nil {
		return nil, err
	}
	if months != nil {
		trend, err := GrowthMonthRecords(ctx, h.q, school, months)
		if err != nil {
			return nil, err
		}
		for k, v := range trend {
			f[k] = v
		}
	}
	bf, err := h.q.BroughtForward(ctx, dbgen.BroughtForwardParams{SchoolID: school, Page: GrowthPage, TermID: t.ID})
	if err != nil {
		return nil, fmt.Errorf("growth brought forward: %w", err)
	}
	for _, b := range bf {
		f[b.Measure] += b.Amount
	}
	return f, nil
}

type reasonOut struct {
	Label string `json:"label"`
	Icon  string `json:"icon"`
	Count int64  `json:"count"`
}

// reasons are why the school was recommended, most first, with every group under the minimum cohort merged into
// Other; Other is left out when it is all there is and under the minimum itself.
func reasons(g figures) []reasonOut {
	big := []reasonOut{}
	var other int64
	for measure, n := range g {
		rest, ok := strings.CutPrefix(measure, "reason:")
		if !ok {
			continue
		}
		icon, label, _ := strings.Cut(rest, ":")
		if n < GrowthMinCohort {
			other += n
			continue
		}
		big = append(big, reasonOut{Label: label, Icon: icon, Count: n})
	}
	slices.SortFunc(big, func(a, b reasonOut) int {
		if a.Count != b.Count {
			return int(b.Count - a.Count)
		}
		return strings.Compare(a.Label, b.Label)
	})
	if other >= GrowthMinCohort || (other > 0 && len(big) > 0) {
		big = append(big, reasonOut{Label: "Other", Count: other})
	}
	return big
}

type sectionOut struct {
	Label string `json:"label"`
	Views int64  `json:"views"`
}

// sections are the views of each part of the public profile, most first.
func sections(adm, g figures) []sectionOut {
	out := make([]sectionOut, 0, len(fixedSections))
	for _, s := range fixedSections {
		out = append(out, sectionOut{Label: s.label, Views: adm[s.measure]})
	}
	for measure, n := range g {
		if label, ok := strings.CutPrefix(measure, "section:"); ok {
			out = append(out, sectionOut{Label: label, Views: n})
		}
	}
	slices.SortStableFunc(out, func(a, b sectionOut) int {
		if a.Views != b.Views {
			return int(b.Views - a.Views)
		}
		return strings.Compare(a.Label, b.Label)
	})
	return out
}

type monthOut struct {
	Month        string `json:"month"`
	Views        int64  `json:"views"`
	Applications int64  `json:"applications"`
}

func trend(g figures, months []time.Time) []monthOut {
	out := make([]monthOut, len(months))
	for i, m := range months {
		k := m.Format("2006-01")
		out[i] = monthOut{Month: k, Views: g["trend:views:"+k], Applications: g["trend:applications:"+k]}
	}
	return out
}

type insightOut struct {
	Text string `json:"text"`
	Done bool   `json:"done"`
}

// completeness is the share of the profile's twelve parts the school has filled in, as a whole percent.
func completeness(p dbgen.GrowthProfileRow) int {
	parts := []bool{p.Blurb != "", len(p.Curricula) > 0, len(p.Levels) > 0, len(p.Programs) > 0, len(p.Facilities) > 0,
		p.PassRate.Valid, p.AdmissionsDeadline.Valid, p.FeeMinUgx.Valid, len(p.Requirements) > 0, p.Established.Valid,
		p.Verified, p.Photos >= fullGallery}
	done := 0
	for _, ok := range parts {
		if ok {
			done++
		}
	}
	return int(math.Round(float64(done*percent) / float64(len(parts))))
}

// changeLine says how a figure moved on the term before, if it can.
func changeLine(subject string, now, before int64, suffix string) (insightOut, bool) {
	if before <= 0 || now == before {
		return insightOut{}, false
	}
	pct := int64(math.Round(math.Abs(float64(now-before)) * percent / float64(before)))
	if now > before {
		return insightOut{Text: fmt.Sprintf("%s are up %d%%%s.", subject, pct, suffix), Done: true}, true
	}
	return insightOut{Text: fmt.Sprintf("%s are down %d%%%s.", subject, pct, suffix)}, true
}

// programmeLines ask the school to describe each programme families were recommended it for that its description
// doesn't mention.
func programmeLines(blurb string, top []reasonOut) []insightOut {
	var out []insightOut
	lower := strings.ToLower(blurb)
	for _, r := range top {
		inner, ok := strings.CutPrefix(r.Label, "Programme interest (")
		if !ok {
			continue
		}
		name := strings.TrimSuffix(inner, ")")
		if !strings.Contains(lower, strings.ToLower(name)) {
			out = append(out, insightOut{Text: fmt.Sprintf("Highlight your %s programme.", name)})
		}
	}
	return out
}

// insights are what is going well and what to improve, the good news first.
func insights(profile *dbgen.GrowthProfileRow, now, before figures, top []reasonOut, today time.Time) []insightOut {
	if profile == nil {
		return []insightOut{{Text: "Create your School Network profile."}}
	}
	pct := completeness(*profile)
	out := []insightOut{{Text: fmt.Sprintf("Your profile is %d%% complete.", pct), Done: pct >= completeAt}}
	if line, ok := changeLine("Views", now["visits"], before["visits"], " this term"); ok {
		out = append(out, line)
	}
	if line, ok := changeLine("Recommendation clicks", now["clicks"], before["clicks"], ""); ok {
		out = append(out, line)
	}
	if profile.Photos < fullGallery {
		out = append(out, insightOut{Text: "Add new photos of your facilities."})
	}
	if d := profile.AdmissionsDeadline; !d.Valid || d.Time.Before(today.Add(deadlineNotice)) {
		out = append(out, insightOut{Text: "Update your admissions deadlines."})
	}
	out = append(out, programmeLines(profile.Blurb, top)...)
	slices.SortStableFunc(out, func(a, b insightOut) int {
		switch {
		case a.Done == b.Done:
			return 0
		case a.Done:
			return -1
		default:
			return 1
		}
	})
	return out
}
