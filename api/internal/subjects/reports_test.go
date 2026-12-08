package subjects

import (
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// docs/curriculum-cbc.md, 7d: what a parent reads of their child's work, and the next steps a teacher reads for a class.

// Work still to hand in, returned work included, is the report's to_do; its work is what reached a teacher.
func TestAChildsWorkIsWhatReachedATeacherWaitingFirst(t *testing.T) {
	day := func(n int) pgtype.Timestamptz {
		return pgtype.Timestamptz{Time: time.Date(2026, 12, n, 0, 0, 0, 0, time.UTC), Valid: true}
	}
	in := progressInput{
		subjects: []subjectInput{{Subject: Subject{Key: "class-1", Name: "Maths", Level: Level{ID: 5}, Subject: ptr(int64(9))}}},
		activities: []dbgen.ProgressActivitiesRow{
			{ID: 1, Kind: "integration", Title: "Assessed", ClassLevelID: 5, SubjectID: 9, AttemptID: 11, AttemptStatus: "assessed", SubmittedAt: day(2)},
			{ID: 2, Kind: "integration", Title: "Not started", ClassLevelID: 5, SubjectID: 9, DueAt: day(20)},
			{ID: 3, Kind: "practical", Title: "Returned", ClassLevelID: 5, SubjectID: 9, AttemptID: 13, AttemptStatus: "returned", SubmittedAt: day(3)},
			{ID: 4, Kind: "integration", Title: "Handed in", ClassLevelID: 5, SubjectID: 9, AttemptID: 14, AttemptStatus: "submitted", SubmittedAt: day(4)},
			{ID: 5, Kind: "project", Title: "On a team", ClassLevelID: 5, SubjectID: 9, DueAt: day(10)},
		},
		assessments: map[int64]dbgen.ProgressAssessmentsRow{11: {AttemptID: 11, Outcome: "assessed", AssessedAt: day(5), Demonstrating: 2, Developing: 1}},
		teams:       map[int64]dbgen.ProgressTeamsRow{5: {ActivityID: 5}},
	}
	work := childWorkOf(in)
	want := []struct{ title, state string }{
		{"Handed in", "handed_in"}, {"Assessed", "assessed"},
	}
	if len(work) != len(want) {
		t.Fatalf("work = %+v", work)
	}
	for i, w := range want {
		if work[i].Title != w.title || work[i].State != w.state {
			t.Errorf("work[%d] = %s %s, want %s %s", i, work[i].Title, work[i].State, w.title, w.state)
		}
	}
	assessed := work[1]
	if assessed.Levels == nil || *assessed.Levels != (Levels{Demonstrating: 2, Developing: 1}) || assessed.AssessedAt == nil {
		t.Errorf("assessed work carries its levels and when: %+v", assessed)
	}
	if work[0].Levels != nil || work[0].SubjectName != "Maths" {
		t.Errorf("only assessed work carries levels, and each its subject: %+v", work)
	}
}

func ptr[T any](v T) *T { return &v }

// supportClass is a class of four learners with three outcomes on two topics, an exercise on the first outcome and an
// activity on the first topic.
func supportClass() classInput {
	learners := []dbgen.SupportLearnersRow{{ID: 1, FullName: "Amina"}, {ID: 2, FullName: "Brian"}, {ID: 3, FullName: "Cissy"}, {ID: 4, FullName: "David"}}
	return classInput{
		class:      dbgen.SupportClassRow{ID: 7, Title: "S1 Maths", LevelName: "S1", SubjectName: "Mathematics"},
		curriculum: "Lower Secondary CBC",
		learners:   learners,
		outcomes: []dbgen.SupportOutcomesRow{
			{ID: 100, TopicID: 10, TopicName: "Fractions", SubjectName: "Mathematics", Code: "a", Description: "Compares fractions"},
			{ID: 101, TopicID: 10, TopicName: "Fractions", SubjectName: "Mathematics", Code: "b", Description: "Adds fractions"},
			{ID: 102, TopicID: 11, TopicName: "Decimals", SubjectName: "Mathematics", Code: "c", Description: "Rounds decimals"},
		},
		evidence: []dbgen.SupportEvidenceRow{
			{LearnerID: 1, CompetencyID: 100, Level: "further_practice"},
			{LearnerID: 2, CompetencyID: 100, Level: "developing"},
			{LearnerID: 3, CompetencyID: 100, Level: "demonstrating"},
			{LearnerID: 1, CompetencyID: 101, Level: "demonstrating"},
			{LearnerID: 2, CompetencyID: 101, Level: "demonstrating"},
		},
		exercises: []dbgen.SupportExercisesRow{{ID: 50, Title: "Comparing fractions", TopicID: 10, OutcomeID: pgtype.Int8{Int64: 100, Valid: true}}},
		// David never assessed on outcome a, but his practice on it reads a gap; Cissy's is secure.
		tries:      []dbgen.SupportExerciseTriesRow{{ExerciseID: 50, LearnerID: 4, Attempts: 1, Best: 30}, {ExerciseID: 50, LearnerID: 3, Attempts: 1, Best: 90}},
		activities: []dbgen.SupportActivitiesRow{{ID: 60, Kind: "integration", Title: "Sharing water fairly", TopicIds: []int64{10}}},
		attempts: []dbgen.SupportAttemptsRow{
			{ActivityID: 60, LearnerID: 1, Status: "assessed", HandedIn: true},
			{ActivityID: 60, LearnerID: 2, Status: "returned", HandedIn: true},
			{ActivityID: 60, LearnerID: 3, Status: "in_progress"},
		},
	}
}

func names(people []Person) []string {
	out := []string{}
	for _, p := range people {
		out = append(out, p.Name)
	}
	return out
}

func TestAClassesOutcomesListWhoNeedsSupportAndWhatCanHelp(t *testing.T) {
	s := classSupportOf(supportClass())
	if s.Learners != 4 || s.Assessed != (Count{Done: 2, Of: 3}) {
		t.Errorf("learners = %d, assessed = %+v, want 4 and 2 of 3 outcomes", s.Learners, s.Assessed)
	}
	if len(s.Outcomes) != 1 {
		t.Fatalf("only outcome a has learners to support: %+v", s.Outcomes)
	}
	a := s.Outcomes[0]
	if a.Outcome.Code != "a" || a.TopicName != "Fractions" {
		t.Errorf("outcome = %+v", a)
	}
	if got := names(a.FurtherPractice); len(got) != 1 || got[0] != "Amina" {
		t.Errorf("further practice = %v", got)
	}
	if got := names(a.Developing); len(got) != 1 || got[0] != "Brian" {
		t.Errorf("developing = %v", got)
	}
	if got := names(a.PracticeGap); len(got) != 1 || got[0] != "David" {
		t.Errorf("a practice gap, read only where no teacher has assessed: %v", got)
	}
	// Each learner is in one group, so the groups add up to the class: David's gap is not also "not assessed".
	if a.Demonstrating != 1 || a.NotAssessed != 0 {
		t.Errorf("demonstrating = %d, not assessed = %d, want 1 and 0", a.Demonstrating, a.NotAssessed)
	}
	if sum := len(a.FurtherPractice) + len(a.Developing) + len(a.PracticeGap) + a.Demonstrating + a.NotAssessed; sum != s.Learners {
		t.Errorf("the groups hold %d learners, want the class's %d", sum, s.Learners)
	}
	if a.Exercise == nil || a.Exercise.ID != 50 || a.Activity == nil || a.Activity.ID != 60 {
		t.Errorf("next steps = %+v %+v, want the exercise on the outcome and the activity on its topic", a.Exercise, a.Activity)
	}
}

func TestLearnersToSupportComeMostInNeedFirstAndNoOneIsRanked(t *testing.T) {
	s := classSupportOf(supportClass())
	got := []string{}
	for _, l := range s.ToSupport {
		got = append(got, l.Learner.Name)
	}
	// Amina (further practice) before Brian (developing, work returned) before David (a practice gap); Cissy has none.
	if len(got) != 3 || got[0] != "Amina" || got[1] != "Brian" || got[2] != "David" {
		t.Errorf("to support = %v", got)
	}
	if s.ToSupport[1].Returned != 1 || s.ToSupport[1].Developing != 1 {
		t.Errorf("Brian = %+v", s.ToSupport[1])
	}
}

func TestAnActivityListsWhoHasNotHandedItIn(t *testing.T) {
	s := classSupportOf(supportClass())
	if len(s.Activities) != 1 {
		t.Fatalf("activities = %+v", s.Activities)
	}
	a := s.Activities[0]
	if a.Learners != 4 || a.HandedIn != 1 {
		t.Errorf("handed in = %d of %d, want 1 of 4 (returned work is not handed in)", a.HandedIn, a.Learners)
	}
	if got := names(a.Returned); len(got) != 1 || got[0] != "Brian" {
		t.Errorf("returned = %v", got)
	}
	if got := names(a.NotHandedIn); len(got) != 2 || got[0] != "Cissy" || got[1] != "David" {
		t.Errorf("not handed in = %v", got)
	}
}

func TestAnActivityEveryoneHandedInIsLeftOut(t *testing.T) {
	in := supportClass()
	in.learners = in.learners[:1]
	s := classSupportOf(in)
	if len(s.Activities) != 0 {
		t.Errorf("an activity the whole class handed in is listed: %+v", s.Activities)
	}
}
