package network

import (
	"math"
	"testing"
)

func ptr[T any](v T) *T { return &v }

func part(t *testing.T, r Ranking, key string) RankPart {
	t.Helper()
	for _, p := range r.Parts {
		if p.Key == key {
			return p
		}
	}
	t.Fatalf("no %s part in %+v", key, r.Parts)
	return RankPart{}
}

func TestTheWeightsAddUpToOneHundred(t *testing.T) {
	total := 0
	for _, w := range rankWeights {
		total += w.weight
	}
	if total != 100 {
		t.Fatalf("weights add up to %d", total)
	}
}

func TestEveryPartScoresFromItsEvidence(t *testing.T) {
	r := rank(Evidence{
		PassRate: ptr(80), Subjects: 12, ProjectsDone: 5, Resources: 25, Learners: 500, Teachers: 20,
		PassChange: ptr(5), Facilities: 8, CoKinds: 2, DistanceKm: ptr(0.0), Scholarships: true, Accommodations: true,
	})
	want := map[string]float64{
		"results": 20, "cbc": 15, "projects": 5, "resources": 5, "teaching": 10, "improvement": 7.5,
		"facilities": 5, "co_curricular": 2.5, "location": 5, "support": 5,
	}
	sum := 0.0
	for key, points := range want {
		p := part(t, r, key)
		if p.Points == nil || math.Abs(*p.Points-points) > 0.001 {
			t.Errorf("%s: got %v want %v", key, p.Points, points)
		}
		sum += points
	}
	if math.Abs(r.Score-sum) > 0.001 || r.Evidenced != 100 {
		t.Errorf("score %v evidenced %d, want %v and 100", r.Score, r.Evidenced, sum)
	}
}

func TestUnknownEvidenceIsLeftOutNotGuessed(t *testing.T) {
	r := rank(Evidence{PassRate: ptr(80)})
	if r.Score != 20 {
		t.Errorf("only the results and support count: %v", r.Score)
	}
	if r.Evidenced != 30 {
		t.Errorf("results (25) and support (5) are evidenced: %d", r.Evidenced)
	}
	if p := part(t, r, "projects"); p.Points != nil || p.Basis == "" {
		t.Errorf("a part without evidence earns nothing and says so: %+v", p)
	}
}

func TestPartsAreBoundedAtTheirEnds(t *testing.T) {
	r := rank(Evidence{Learners: 3000, Teachers: 10, PassChange: ptr(-30), DistanceKm: ptr(400.0)})
	for _, key := range []string{"teaching", "improvement", "location"} {
		if p := part(t, r, key); p.Points == nil || *p.Points != 0 {
			t.Errorf("%s floors at zero: %+v", key, p)
		}
	}
	r = rank(Evidence{Learners: 100, Teachers: 10, PassChange: ptr(40), Subjects: 30, Resources: 900})
	for key, full := range map[string]float64{"teaching": 10, "improvement": 10, "cbc": 15, "resources": 10} {
		if p := part(t, r, key); p.Points == nil || *p.Points != full {
			t.Errorf("%s caps at its weight: %+v", key, p)
		}
	}
}

func TestEqualScoresKeepAStableOrder(t *testing.T) {
	list := []RankedSchool{
		{School: 3, Name: "Beta", Ranking: Ranking{Score: 50, Evidenced: 60}},
		{School: 2, Name: "Alpha", Ranking: Ranking{Score: 50, Evidenced: 60}},
		{School: 1, Name: "Alpha", Ranking: Ranking{Score: 50, Evidenced: 60}},
		{School: 4, Name: "Gamma", Ranking: Ranking{Score: 50, Evidenced: 90}},
		{School: 5, Name: "Delta", Ranking: Ranking{Score: 70, Evidenced: 30}},
	}
	sortRanked(list)
	got := []int64{}
	for _, s := range list {
		got = append(got, s.School)
	}
	want := []int64{5, 4, 1, 2, 3}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order %v, want %v", got, want)
		}
	}
}
