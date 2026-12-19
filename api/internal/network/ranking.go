package network

import (
	"cmp"
	"fmt"
	"math"
	"slices"
)

// School Connect's discovery ranking (Edwin's brief, 18 Dec 2026). Every part is a fixed share of 100 points worked
// out from evidence held on Maple; a part with no evidence earns nothing and says so, rather than being guessed, and
// sponsorship never enters it. The same evidence always gives the same score and the same order.

// Evidence is what Maple holds about one school.
type Evidence struct {
	PassRate       *int     // the Maple-verified pass rate on the profile
	Subjects       int      // distinct subjects the school offers on Maple
	ProjectsDone   int      // project teams completed in the past year
	Resources      int      // items in the school's library on Maple
	Learners       int      // learners on the profile
	Teachers       int      // teachers on the profile
	PassChange     *int     // points between its two latest approved results in the same examination
	Facilities     int      // facilities on the profile
	CoKinds        int      // kinds of co-curricular activity it runs
	DistanceKm     *float64 // from the learner's district, when known
	Scholarships   bool
	Accommodations bool // learners with a current learning accommodation
}

// RankPart is one part of a school's score: its weight, the points earned (nil without evidence) and why.
type RankPart struct {
	Key    string   `json:"key"`
	Label  string   `json:"label"`
	Weight int      `json:"weight"`
	Points *float64 `json:"points"`
	Basis  string   `json:"basis"`
}

// Ranking is a school's score out of 100, how many of those points had evidence, and each part.
type Ranking struct {
	Score     float64    `json:"score"`
	Evidenced int        `json:"evidenced"`
	Parts     []RankPart `json:"parts"`
}

// RankedSchool is a school with its ranking.
type RankedSchool struct {
	School int64  `json:"school"`
	Name   string `json:"name"`
	Ranking
}

const (
	fullSubjects   = 12  // a full lower secondary offer
	fullProjects   = 10  // completed project teams a year
	fullResources  = 50  // library items
	bestRatio      = 25  // learners per teacher earning full points
	worstRatio     = 60  // learners per teacher earning none
	changeSpan     = 10  // points of pass-rate change either way that earn full or no points
	fullFacilities = 8   // facilities
	fullCoKinds    = 4   // kinds of co-curricular activity
	nearKm         = 10  // within this distance earns full points
	farKm          = 200 // beyond this earns none
	noEvidence     = "No evidence on Maple yet."
)

type rankWeight struct {
	key, label string
	weight     int
	score      func(Evidence) (*float64, string)
}

func share(v float64) *float64 {
	v = math.Max(0, math.Min(1, v))
	return &v
}

func count(n, full int, what string) (*float64, string) {
	if n <= 0 {
		return nil, noEvidence
	}
	return share(float64(n) / float64(full)), fmt.Sprintf("%d %s (full points at %d).", n, what, full)
}

// rankWeights are the published parts and their weights; they add up to 100.
var rankWeights = []rankWeight{
	{"results", "Examination results", 25, func(e Evidence) (*float64, string) {
		if e.PassRate == nil {
			return nil, "No verified examination results yet."
		}
		return share(float64(*e.PassRate) / 100), fmt.Sprintf("Verified pass rate of %d%%.", *e.PassRate)
	}},
	{"cbc", "Curriculum offer", 15, func(e Evidence) (*float64, string) { return count(e.Subjects, fullSubjects, "subjects offered") }},
	{"projects", "Project work", 10, func(e Evidence) (*float64, string) {
		return count(e.ProjectsDone, fullProjects, "project teams completed in the past year")
	}},
	{"resources", "Learning resources", 10, func(e Evidence) (*float64, string) { return count(e.Resources, fullResources, "items in its library") }},
	{"teaching", "Teaching capacity", 10, func(e Evidence) (*float64, string) {
		if e.Teachers <= 0 || e.Learners <= 0 {
			return nil, noEvidence
		}
		ratio := float64(e.Learners) / float64(e.Teachers)
		return share((worstRatio - ratio) / (worstRatio - bestRatio)), fmt.Sprintf("%.0f learners per teacher.", ratio)
	}},
	{"improvement", "Improvement", 10, func(e Evidence) (*float64, string) {
		if e.PassChange == nil {
			return nil, "Fewer than two verified results in the same examination."
		}
		return share(float64(*e.PassChange+changeSpan) / (2 * changeSpan)), fmt.Sprintf("Pass rate changed by %+d points.", *e.PassChange)
	}},
	{"facilities", "Facilities", 5, func(e Evidence) (*float64, string) { return count(e.Facilities, fullFacilities, "facilities listed") }},
	{"co_curricular", "Co-curricular activities", 5, func(e Evidence) (*float64, string) {
		return count(e.CoKinds, fullCoKinds, "kinds of activity")
	}},
	{"location", "Distance from you", 5, func(e Evidence) (*float64, string) {
		if e.DistanceKm == nil {
			return nil, "Add your district to see distance."
		}
		return share((farKm - *e.DistanceKm) / (farKm - nearKm)), fmt.Sprintf("About %.0f km from your district.", *e.DistanceKm)
	}},
	{"support", "Learner support", 5, supportShare},
}

func supportShare(e Evidence) (*float64, string) {
	v := 0.0
	if e.Scholarships {
		v += 0.5
	}
	if e.Accommodations {
		v += 0.5
	}
	switch {
	case e.Scholarships && e.Accommodations:
		return &v, "Offers scholarships and arranges learning accommodations."
	case e.Scholarships:
		return &v, "Offers scholarships."
	case e.Accommodations:
		return &v, "Arranges learning accommodations."
	}
	return &v, "No scholarships or learning accommodations recorded."
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

// rank scores a school from its evidence.
func rank(e Evidence) Ranking {
	r := Ranking{Parts: make([]RankPart, 0, len(rankWeights))}
	total := 0.0
	for _, w := range rankWeights {
		s, basis := w.score(e)
		p := RankPart{Key: w.key, Label: w.label, Weight: w.weight, Basis: basis}
		if s != nil {
			points := *s * float64(w.weight)
			total += points
			rounded := round1(points)
			p.Points = &rounded
			r.Evidenced += w.weight
		}
		r.Parts = append(r.Parts, p)
	}
	r.Score = round1(total)
	return r
}

// sortRanked orders by score, then by how much of it had evidence, then by name and id, so ties never shuffle.
func sortRanked(list []RankedSchool) {
	slices.SortStableFunc(list, func(a, b RankedSchool) int {
		return cmp.Or(cmp.Compare(b.Score, a.Score), cmp.Compare(b.Evidenced, a.Evidenced),
			cmp.Compare(a.Name, b.Name), cmp.Compare(a.School, b.School))
	})
}

// rankMethod is published with every ranking so anyone can check a score.
func rankMethod() map[string]any {
	parts := make([]map[string]any, 0, len(rankWeights))
	for _, w := range rankWeights {
		parts = append(parts, map[string]any{"key": w.key, "label": w.label, "weight": w.weight})
	}
	return map[string]any{
		"parts":     parts,
		"unknown":   "A part with no evidence on Maple earns no points; it is never estimated.",
		"sponsored": "Sponsored schools are shown apart and labelled. Payment never changes a score or a place.",
		"order":     "Score, then the share of points with evidence, then name.",
	}
}
