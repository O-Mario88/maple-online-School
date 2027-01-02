package subjects

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

func TestPracticeMovesToQuestionsTheLearnerHasNotMet(t *testing.T) {
	ex := func(id int64, difficulty string, attempts, best int32) dbgen.ProgressExercisesRow {
		return dbgen.ProgressExercisesRow{ID: id, Difficulty: difficulty, Attempts: attempts, Best: best, Published: true}
	}
	gone := ex(9, "standard", 0, -1)
	gone.Published = false
	for what, c := range map[string]struct {
		have []dbgen.ProgressExercisesRow
		want int64
	}{
		"the easiest first":                                {[]dbgen.ProgressExercisesRow{ex(1, "foundation", 0, -1), ex(2, "standard", 0, -1)}, 1},
		"another as hard once the first was tried":         {[]dbgen.ProgressExercisesRow{ex(1, "standard", 1, 40), ex(2, "standard", 0, -1)}, 2},
		"the same again where only harder work is left":    {[]dbgen.ProgressExercisesRow{ex(1, "standard", 1, 40), ex(2, "advanced", 0, -1)}, 1},
		"the same again where every one was tried":         {[]dbgen.ProgressExercisesRow{ex(1, "standard", 2, 40), ex(2, "standard", 1, 60)}, 1},
		"never one the learner already does well":          {[]dbgen.ProgressExercisesRow{ex(1, "foundation", 1, 90), ex(2, "standard", 0, -1)}, 2},
		"never one that has been taken away":               {[]dbgen.ProgressExercisesRow{gone, ex(1, "standard", 1, 40)}, 1},
		"nothing where everything on it is already secure": {[]dbgen.ProgressExercisesRow{ex(1, "standard", 1, 100)}, 0},
	} {
		got := practiseNext(c.have)
		if (got == nil) != (c.want == 0) || (got != nil && got.ID != c.want) {
			t.Errorf("%s: %+v, want %d", what, got, c.want)
		}
	}
}

func TestSetStudyThatNoLongerOpensLeavesTheLearnerSomethingToDo(t *testing.T) {
	v := view{s: subjectInput{Subject: Subject{Key: "class-1", Name: "Maths"}, topics: []Topic{{ID: 10, Name: "Fractions"}},
		outcomes: []dbgen.CoverageOutcomesRow{{ID: 1, TopicID: 10, Description: "Add fractions."}}}, teams: map[int64]dbgen.ProgressTeamsRow{},
		evidence: evidenceByOutcome([]dbgen.ProgressEvidenceRow{evidenceAt(1, "developing")})}
	for link, want := range map[string]int{"/learn/library/a": 1, "": 2} {
		recs := recommendationsOf([]view{v}, map[int64]studyrecs.Set{1: {ID: 5, Title: "Add them", Link: link}})
		if len(recs) != want || recs[0].Reason != reasonStudySet || (want == 2 && (recs[1].Reason != levelDeveloping || recs[1].Study != nil)) {
			t.Errorf("study at %q: %+v", link, recs)
		}
	}
}
