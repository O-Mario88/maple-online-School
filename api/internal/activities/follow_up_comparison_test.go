package activities

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func marked(name string, marks, carried int32, support string) dbgen.FollowUpMarksRow {
	return dbgen.FollowUpMarksRow{Name: name, Marks: marks, MaxMarks: carried, Support: support}
}

// A follow-up is read beside its first work only where both assessments gave marks: a level on its own is not a
// percentage, and a criterion left without marks is not a nought.
func TestAFollowUpIsComparedOnlyWhereBothAssessmentsGaveMarks(t *testing.T) {
	first := []dbgen.FollowUpMarksRow{marked("Calculations", 4, 6, "guided"), marked("Reflection", 1, 2, "guided")}
	task := []dbgen.FollowUpMarksRow{marked("calculations ", 5, 6, "exam"), marked("New setting", 2, 4, "exam")}

	got := followUpComparison(first, task)
	if got == nil || got.First != (ComparedWork{Marks: 5, Max: 8, Percent: 63, Support: "guided"}) ||
		got.FollowUp != (ComparedWork{Marks: 7, Max: 10, Percent: 70, Support: "exam"}) {
		t.Fatalf("the two sides = %+v", got)
	}
	if len(got.Criteria) != 1 || got.Criteria[0] != (ComparedCriterion{Name: "Calculations", FirstPercent: 67, FollowUpPercent: 83}) {
		t.Errorf("criteria of the same name, whatever the case = %+v", got.Criteria)
	}

	levelOnly := []dbgen.FollowUpMarksRow{marked("Calculations", -1, 6, "guided")}
	if got := followUpComparison(levelOnly, task); got != nil {
		t.Errorf("a first work assessed by level alone is compared: %+v", got)
	}
	if got := followUpComparison(first, []dbgen.FollowUpMarksRow{marked("Calculations", -1, 0, "exam")}); got != nil {
		t.Errorf("a task whose rubric carries no marks is compared: %+v", got)
	}
	if got := followUpComparison(first, nil); got != nil {
		t.Errorf("a task not assessed is compared: %+v", got)
	}
}
