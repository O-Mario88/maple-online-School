package teacherlearners

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/insights"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A learner can't be at risk on the heatmap and fine in the class's list of who needs help: both read internal/bands.
func TestTheHeatmapAndWhoNeedsHelpAgree(t *testing.T) {
	for percent, want := range map[int]struct{ status, level, tone string }{
		49: {"at_risk", insights.LevelHigh, "red"},
		50: {"needs_support", insights.LevelMedium, "yellow"},
		69: {"needs_support", insights.LevelMedium, "yellow"},
		70: {"on_track", insights.LevelOK, "green"},
		80: {"on_track", insights.LevelOK, "green"},
	} {
		s := sheet{columns: []column{{id: 1, label: "Algebra"}}, learners: []dbgen.ListCohortStudentsRow{{StudentID: 7, FullName: "Amy"}},
			scores: map[cell]figure{{7, 1}: {percent: percent}}, gaps: map[int64][]Gap{}}
		var resp LearnersResponse
		s.draw(&resp)
		share := float64(percent) / 100
		level, _ := insights.Assess(insights.Signals{Average: &share})
		if resp.Students[0].Status != want.status || level != want.level || resp.Competencies[0].AvgTone != want.tone {
			t.Errorf("%d%%: heatmap %s (%s), who needs help %s; want %+v", percent, resp.Students[0].Status, resp.Competencies[0].AvgTone, level, want)
		}
	}
}

func TestOneTopicToTeachAgainPutsALearnerAtRisk(t *testing.T) {
	s := sheet{columns: []column{{id: 1, label: "Algebra"}, {id: 2, label: "Sets"}}, scores: map[cell]figure{{7, 1}: {percent: 95}, {7, 2}: {percent: 45}}, gaps: map[int64][]Gap{}}
	if row := s.row(dbgen.ListCohortStudentsRow{StudentID: 7}); row.Status != "at_risk" || row.WeakestCompetency != "Sets" {
		t.Errorf("the learner is %s on %s", row.Status, row.WeakestCompetency)
	}
}
