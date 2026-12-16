package curriculum

import (
	"fmt"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func TestATaskStandsWhereItsItemStands(t *testing.T) {
	cases := []struct {
		name string
		row  dbgen.ContentTasksRow
		want string
	}{
		{"declined", dbgen.ContentTasksRow{Status: "declined", ItemID: "x", ItemStatus: "published", ItemApproved: true}, stageDeclined},
		{"cancelled", dbgen.ContentTasksRow{Status: "cancelled"}, stageCancelled},
		{"no item yet", dbgen.ContentTasksRow{Status: "open"}, stageAssigned},
		{"waiting for review", dbgen.ContentTasksRow{Status: "open", ItemID: "x", ItemStatus: "under_review"}, stageInReview},
		{"published, not yet approved", dbgen.ContentTasksRow{Status: "open", ItemID: "x", ItemStatus: "published"}, stageInReview},
		{"returned", dbgen.ContentTasksRow{Status: "open", ItemID: "x", ItemStatus: "rejected"}, stageChangesRequested},
		{"approved and published", dbgen.ContentTasksRow{Status: "open", ItemID: "x", ItemStatus: "published", ItemApproved: true}, stagePublished},
		{"an item back in draft", dbgen.ContentTasksRow{Status: "open", ItemID: "x", ItemStatus: "draft"}, stageAssigned},
	}
	for _, c := range cases {
		if got := stageOf(c.row); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
	for _, stage := range []string{stagePublished, stageDeclined, stageCancelled} {
		if active(stage) {
			t.Errorf("a %s task no longer holds its gap", stage)
		}
	}
}

func TestOnlyMissingPartialAndOutdatedCellsAreGaps(t *testing.T) {
	topics := []TopicCoverage{{ID: 1, Name: "Cells", Cells: []CoverageCell{
		{Kind: "books", Status: "missing", uncovered: []int64{10, 11}},
		{Kind: "notes", Status: "partial", uncovered: []int64{11}},
		{Kind: "videos", Status: "requires_update", uncovered: []int64{10, 11}},
		{Kind: "exercises", Status: "missing", uncovered: []int64{10, 11}},
		{Kind: "assignments", Status: "under_review"},
		{Kind: "assessments", Status: "draft"},
		{Kind: "practicals", Status: "not_applicable"},
		{Kind: "integration", Status: "available"},
	}}}
	outcomes := map[int64][]coverageOutcome{1: {{ID: 10, Code: "a"}, {ID: 11, Code: "b"}}}
	working := map[gapRef]*ContentTaskBrief{{1, "notes"}: {ID: 5, Stage: stageAssigned}}
	gaps := gapsOf(topics, outcomes, working)
	var kinds []string
	for _, g := range gaps {
		kinds = append(kinds, g.Kind)
	}
	if want := "[books notes videos exercises]"; fmt.Sprint(kinds) != want {
		t.Fatalf("gaps %v, want %s", kinds, want)
	}
	if notes := gaps[1]; len(notes.Outcomes) != 1 || notes.Outcomes[0].ID != 11 || notes.Task == nil || notes.Task.ID != 5 {
		t.Errorf("notes leave outcome b, and have their task: %+v", notes)
	}
	if gaps[3].Assignable || !gaps[0].Assignable {
		t.Errorf("teachers are asked for books, not exercises: %+v %+v", gaps[0], gaps[3])
	}
}
