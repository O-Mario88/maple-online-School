package ops

import (
	"reflect"
	"testing"
)

func TestALearnerDoingWellIsLowRisk(t *testing.T) {
	r := Score(Metrics{RecentAvg: 78, RecentN: 3, BaselineAvg: 75, BaselineN: 4, RegisterDays: 10, DueCount: 4, TopicPcts: []float64{80, 70}}, 72, true)
	if r.Score != 0 || r.Tier != "low" {
		t.Errorf("steady marks, full attendance, all work in: %+v", r)
	}
}

func TestEverySignalAtItsWorstIsCritical(t *testing.T) {
	r := Score(Metrics{
		RecentAvg: 30, RecentN: 3, BaselineAvg: 70, BaselineN: 4,
		RegisterDays: 10, AbsentDays: 10, DueCount: 4, MissingCount: 4, TopicPcts: []float64{20, 30, 40, 45},
	}, 70, true)
	if r.Score != 100 || r.Tier != "critical" {
		t.Errorf("falling marks, always absent, no work in, failing topics: %+v", r)
	}
}

func TestTheWeightsAndTiersAreTheProposals(t *testing.T) {
	// Marks fell 20 points against the learner's own baseline (a full drop) and sit 10 below the school's
	// median (half): trend 0.75 × 40 = 30. Absent 3 and late 2 of 10 days: (3 + 1) / 10 × 30 = 12.
	r := Score(Metrics{RecentAvg: 60, RecentN: 2, BaselineAvg: 80, BaselineN: 3, RegisterDays: 10, AbsentDays: 3, LateDays: 2}, 70, true)
	if r.Score != 42 || r.Tier != "watch" {
		t.Fatalf("30 + 12 = 42, watch: %+v", r)
	}
	if r.Drivers.Assessment.Points != 30 || r.Drivers.Attendance.Points != 12 || r.Drivers.Submissions.Points != 0 || r.Drivers.Topics.Points != 0 {
		t.Errorf("each driver's points: %+v", r.Drivers)
	}
	// Half the work missing and a two-test failing streak: 0.5 × 20 = 10, 2/3 × 10 ≈ 6.7.
	r = Score(Metrics{DueCount: 4, MissingCount: 1, LateCount: 2, TopicPcts: []float64{40, 45, 90}}, 0, false)
	if r.Drivers.Submissions.Points != 10 || r.Drivers.Topics.Points != 6.7 || r.Score != 17 || r.Tier != "low" {
		t.Errorf("submissions and topic streak: %+v", r)
	}
	for _, c := range []struct {
		score int
		tier  string
	}{{0, "low"}, {24, "low"}, {25, "watch"}, {49, "watch"}, {50, "high"}, {74, "high"}, {75, "critical"}, {100, "critical"}} {
		if got := tierFor(c.score); got != c.tier {
			t.Errorf("score %d: want %s, got %s", c.score, c.tier, got)
		}
	}
}

func TestNoEvidenceIsNoRisk(t *testing.T) {
	r := Score(Metrics{}, 0, false)
	if r.Score != 0 || r.Tier != "low" || r.Drivers.Assessment.Evidence || r.Drivers.Attendance.Evidence || r.Drivers.Submissions.Evidence {
		t.Errorf("nothing recorded yet: %+v", r)
	}
}

func TestTheSameInputsGiveTheSameScore(t *testing.T) {
	m := Metrics{RecentAvg: 55, RecentN: 2, BaselineAvg: 64, BaselineN: 5, RegisterDays: 9, AbsentDays: 2, LateDays: 1, DueCount: 3, MissingCount: 1, TopicPcts: []float64{48, 30}}
	if a, b := Score(m, 61, true), Score(m, 61, true); !reflect.DeepEqual(a, b) {
		t.Errorf("deterministic: %+v vs %+v", a, b)
	}
}

func TestTheSchoolMedianIsTheMiddleOfRecentMarks(t *testing.T) {
	if m, ok := median([]Metrics{{RecentAvg: 50, RecentN: 1}, {RecentAvg: 90, RecentN: 2}, {RecentAvg: 70, RecentN: 1}, {RecentAvg: 10}}); !ok || m != 70 {
		t.Errorf("odd count, learners without recent marks left out: %v %v", m, ok)
	}
	if m, ok := median([]Metrics{{RecentAvg: 50, RecentN: 1}, {RecentAvg: 60, RecentN: 1}}); !ok || m != 55 {
		t.Errorf("even count: %v", m)
	}
	if _, ok := median([]Metrics{{RecentAvg: 50}}); ok {
		t.Error("no recent marks at all: no median")
	}
}
