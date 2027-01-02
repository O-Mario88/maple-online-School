package subjects

import (
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

func TestExerciseReadingKeepsUntriedAndUncheckedApart(t *testing.T) {
	cases := []struct {
		name     string
		attempts int32
		best     int32
		want     string
	}{
		{"never tried", 0, -1, ""},
		{"tried, written answers not checked", 1, -1, "check"},
		{"secure from 80", 2, 80, "secure"},
		{"developing from 50", 1, 50, "developing"},
		{"a gap below 50", 1, 49, "gap"},
	}
	for _, c := range cases {
		if got := exerciseReading(dbgen.ProgressExercisesRow{Attempts: c.attempts, Best: c.best}); got != c.want {
			t.Errorf("%s: reading = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestMeasuresCountWhatTheyNameAndNothingElse(t *testing.T) {
	var p Practice
	for _, r := range []string{"", "check", "secure", "developing", "gap", "gap"} {
		p.add(r)
	}
	if p != (Practice{Of: 6, Tried: 5, Secure: 1, Developing: 1, Gap: 2}) {
		t.Errorf("practice = %+v", p)
	}
	var a Achievement
	for _, l := range []string{"", "demonstrating", "developing", "further_practice", ""} {
		a.add(l)
	}
	if a != (Achievement{Of: 5, Demonstrating: 1, Developing: 1, FurtherPractice: 1}) {
		t.Errorf("achievement = %+v", a)
	}
}

// The audit's golden fixture (docs/audits/academic-workflow-2026-12-24, F-41): six outcomes are due, four are assessed,
// three demonstrated and two shown again on unfamiliar work. A seventh belongs to a term that has not begun.
func TestDueOutcomesAreCountedAgainstWhatIsDueAndWhatWasAssessed(t *testing.T) {
	const begun, toCome = int64(10), int64(11)
	s := subjectInput{Subject: Subject{Key: "class-1", Name: "Maths"}, topics: []Topic{{ID: begun}, {ID: toCome}}, toCome: map[int64]bool{toCome: true}}
	for id := int64(1); id <= 6; id++ {
		s.outcomes = append(s.outcomes, dbgen.CoverageOutcomesRow{ID: id, TopicID: begun})
	}
	s.outcomes = append(s.outcomes, dbgen.CoverageOutcomesRow{ID: 7, TopicID: toCome})
	measured := func(topic int64, transferred map[int64]bool, evidence ...dbgen.ProgressEvidenceRow) Achievement {
		in := progressInput{transferred: transferred}
		return viewOf(in, s, evidenceByOutcome(evidence)).measures(topic).Outcomes
	}
	twice := map[int64]bool{1: true, 2: true}
	four := []dbgen.ProgressEvidenceRow{evidenceAt(1, "demonstrating"), evidenceAt(2, "demonstrating"), evidenceAt(3, "demonstrating"), evidenceAt(4, "developing")}

	got := measured(0, twice, four...)
	if got.Of != 7 || got.Due != (Due{Of: 6, Assessed: 4, Demonstrating: 3, TransferVerified: 2}) {
		t.Errorf("before the correction = %+v", got)
	}
	// The fourth is corrected to demonstrating, which is not transfer; its replaced level stays older than it.
	corrected := append([]dbgen.ProgressEvidenceRow{evidenceAt(4, "demonstrating")}, four...)
	if got := measured(0, twice, corrected...).Due; got != (Due{Of: 6, Assessed: 4, Demonstrating: 4, TransferVerified: 2}) {
		t.Errorf("after the correction = %+v", got)
	}
	// An outcome shown again before and since found wanting is not verified.
	fell := append([]dbgen.ProgressEvidenceRow{evidenceAt(1, "developing")}, four...)
	if got := measured(0, twice, fell...).Due; got != (Due{Of: 6, Assessed: 4, Demonstrating: 2, TransferVerified: 1}) {
		t.Errorf("after a later piece of work fell short = %+v", got)
	}
	// Work on a topic not yet due is told, and never counted among what is due.
	early := append([]dbgen.ProgressEvidenceRow{evidenceAt(7, "demonstrating")}, four...)
	if got := measured(0, twice, early...); got.Demonstrating != 4 || got.Due.Demonstrating != 3 {
		t.Errorf("with work ahead of its term = %+v", got)
	}
	if got := measured(toCome, nil).Due; got != (Due{}) {
		t.Errorf("a topic to come = %+v, want nothing due", got)
	}
}

func evidenceAt(outcome int64, level string) dbgen.ProgressEvidenceRow {
	return dbgen.ProgressEvidenceRow{CompetencyID: outcome, Level: level}
}

func TestRecommendationsPutFurtherPracticeFirstAndPointAtWhatHelps(t *testing.T) {
	topic := int64(10)
	s := subjectInput{Subject: Subject{Key: "class-1", Name: "Maths"}, topics: []Topic{{ID: topic, Name: "Fractions"}}}
	for id := int64(1); id <= 9; id++ {
		s.outcomes = append(s.outcomes, dbgen.CoverageOutcomesRow{ID: id, TopicID: topic, Code: "O"})
	}
	v := view{s: s, teams: map[int64]dbgen.ProgressTeamsRow{}, evidence: evidenceByOutcome([]dbgen.ProgressEvidenceRow{
		evidenceAt(1, "developing"), evidenceAt(2, "further_practice"), evidenceAt(2, "demonstrating"), evidenceAt(3, "demonstrating"),
		evidenceAt(5, "developing"), evidenceAt(6, "developing"), evidenceAt(7, "developing"), evidenceAt(8, "developing"),
	})}
	outcome := func(id int64) pgtype.Int8 { return pgtype.Int8{Int64: id, Valid: true} }
	v.exercises = []dbgen.ProgressExercisesRow{
		{ID: 100, Published: true, OutcomeID: outcome(1), Attempts: 1, Best: 90},
		{ID: 101, Published: true, OutcomeID: outcome(1), Attempts: 0, Best: -1},
		{ID: 102, Published: true, OutcomeID: outcome(4), Attempts: 1, Best: 30},
	}
	v.activities = []dbgen.ProgressActivitiesRow{{ID: 200, Title: "Water", Kind: "integration", TopicIds: []int64{topic}}}

	recs := recommendationsOf([]view{v}, nil)
	if len(recs) != 7 {
		t.Fatalf("recommendations = %d, want one for each of the seven outcomes that need work", len(recs))
	}
	if recs[0].Outcome.ID != 2 || recs[0].Reason != "further_practice" {
		t.Errorf("the latest level should lead: %+v", recs[0])
	}
	if recs[1].Outcome.ID != 1 || recs[1].Exercise == nil || recs[1].Exercise.ID != 101 {
		t.Errorf("a developing outcome should point at its exercise not yet secure: %+v", recs[1])
	}
	if recs[1].Activity == nil || recs[1].Activity.ID != 200 {
		t.Errorf("an activity on the topic not handed in should be offered: %+v", recs[1])
	}
	for _, r := range recs {
		if r.Outcome != nil && (r.Outcome.ID == 3 || r.Outcome.ID == 9) {
			t.Errorf("demonstrating or unassessed without a gap was recommended: %+v", r)
		}
	}
	if got := v.reason(4); got != "practice_gap" {
		t.Errorf("a practice gap reads %q", got)
	}
}

// A teacher's own study for an outcome leads, whatever its level, and stands in place of Maple's suggestion for it. An
// exercise tied to no outcome speaks for its topic.
func TestATeachersStudyLeadsTheNextStepsAndAGapWithNoOutcomeNamesItsTopic(t *testing.T) {
	maths := int64(7)
	s := subjectInput{Subject: Subject{Key: "class-1", Name: "Maths", Subject: &maths}, topics: []Topic{{ID: 10, Name: "Fractions"}, {ID: 11, Name: "Ratio"}},
		outcomes: []dbgen.CoverageOutcomesRow{{ID: 1, TopicID: 10, Description: "Add fractions."}, {ID: 2, TopicID: 10, Description: "Order fractions."}}}
	v := view{s: s, teams: map[int64]dbgen.ProgressTeamsRow{}, evidence: evidenceByOutcome([]dbgen.ProgressEvidenceRow{evidenceAt(1, "further_practice"), evidenceAt(2, "demonstrating")}),
		exercises: []dbgen.ProgressExercisesRow{{ID: 100, Title: "Ratio practice", Published: true, TopicID: 11, Attempts: 1, Best: 20}}}
	study := studyrecs.Set{ID: 5, Title: "Order them", Link: "/learn/library/a?page=4", Teacher: "Ms Achieng", Minutes: 20, Why: "Ms Achieng set this."}
	recs := recommendationsOf([]view{v}, map[int64]studyrecs.Set{2: study})
	if len(recs) != 3 {
		t.Fatalf("recommendations = %+v", recs)
	}
	if recs[0].Outcome.ID != 2 || recs[0].Reason != "study_set" || recs[0].Study == nil || recs[0].Study.Teacher != "Ms Achieng" {
		t.Errorf("the teacher's study leads: %+v", recs[0])
	}
	if last := recs[2]; last.Outcome != nil || last.TopicName != "Ratio" || last.Exercise == nil || last.Exercise.ID != 100 {
		t.Errorf("a gap in an exercise tied to no outcome names its topic: %+v", last)
	}
	twice := append(slices.Clone(recs), recs[1])
	if got := stepsOf([]view{v}, twice); len(got) != 3 {
		t.Errorf("two outcomes that open the same page are one step: %+v", got)
	}
	steps := stepsOf([]view{v}, recs)
	if steps[0].Link != study.Link || !steps[0].Set || steps[0].Minutes != 20 {
		t.Errorf("the study's step: %+v", steps[0])
	}
	if got := steps[1]; got.Set || got.Title != "Revisit Fractions" || got.Link != "/learn/subjects/class-1?tab=topics&topic=10" {
		t.Errorf("a need with nothing to open yet goes to its topic: %+v", got)
	}
	if got := steps[2]; got.Title != "Practise: Ratio practice" || got.Link != "/learn/subjects/class-1?tab=exercises&exercise=100" || got.ID() != "need-topic-11" {
		t.Errorf("the exercise's step: %+v", got)
	}
}

// A subject with a low mark and nothing marked by topic still gives the learner somewhere to start, and one whose needs
// are known is left to them.
func TestALowMarkWithNothingElseKnownStartsWithTheSubjectsOwnPractice(t *testing.T) {
	maths, art, music := int64(7), int64(8), int64(9)
	of := func(key, name string, id *int64, topics ...Topic) view {
		return view{s: subjectInput{Subject: Subject{Key: key, Name: name, Subject: id}, topics: topics}, teams: map[int64]dbgen.ProgressTeamsRow{}}
	}
	m := of("class-1", "Maths", &maths, Topic{ID: 10, Name: "Fractions"}, Topic{ID: 11, Name: "Ratio"}, Topic{ID: 12, Name: "Graphs"}, Topic{ID: 13, Name: "Sets"})
	m.exercises = []dbgen.ProgressExercisesRow{{ID: 100, Title: "Fractions 1", Published: true, TopicID: 10, Attempts: 1, Best: 95}, {ID: 101, Title: "Ratio 1", Published: true, TopicID: 11}, {ID: 102, Title: "Graphs 1", Published: true, TopicID: 12}, {ID: 103, Title: "Sets 1", Published: true, TopicID: 13}}
	views := []view{m, of("class-2", "Art", &art), of("class-3", "Music", &music)}
	got := startersOf(views, []int64{maths, art}, nil)
	if len(got) != 3 {
		t.Fatalf("starters = %+v", got)
	}
	if got[0].Title != "Practise: Ratio 1" || got[0].Ref != "exercise:101" || got[1].Title != "Practise: Graphs 1" || got[0].Why != "The year's mark in Maths holds the average down." {
		t.Errorf("practice not yet secure comes first, two at most: %+v", got[:2])
	}
	if got[2].Link != "/learn/subjects/class-2" || got[2].Title != "Revise Art" || got[2].ID() != "need-subject-8" || got[2].Ref != "" {
		t.Errorf("a subject with no practice opens its page: %+v", got[2])
	}
	if known := startersOf(views, []int64{maths}, []nextsteps.Step{{SubjectKey: "class-1", Reason: levelDeveloping}}); len(known) != 0 {
		t.Errorf("a subject whose needs are known: %+v", known)
	}
	if further := startersOf(views, []int64{maths}, []nextsteps.Step{{SubjectKey: "class-1", Reason: reasonGoFurther}}); len(further) != 2 {
		t.Errorf("harder work is no help with a low mark: %+v", further)
	}
}

func TestToDoPutsReturnedWorkFirstThenTheEarliestDue(t *testing.T) {
	due := func(days int) pgtype.Timestamptz {
		return pgtype.Timestamptz{Time: time.Date(2026, 12, days, 0, 0, 0, 0, time.UTC), Valid: true}
	}
	in := progressInput{teams: map[int64]dbgen.ProgressTeamsRow{7: {ActivityID: 7}}}
	v := view{s: subjectInput{Subject: Subject{Key: "class-1"}}, teams: in.teams, activities: []dbgen.ProgressActivitiesRow{
		{ID: 1, Kind: "integration"},
		{ID: 2, Kind: "integration", DueAt: due(20)},
		{ID: 3, Kind: "practical", DueAt: due(10), AttemptID: 9, AttemptStatus: "in_progress"},
		{ID: 4, Kind: "integration", AttemptID: 8, AttemptStatus: "returned", SubmittedAt: due(1)},
		{ID: 5, Kind: "integration", AttemptID: 6, AttemptStatus: "submitted", SubmittedAt: due(2)},
		{ID: 7, Kind: "project", DueAt: due(30)},
	}}
	got := toDoOf([]view{v}, in)
	want := []struct {
		id    int64
		state string
	}{{4, "returned"}, {3, "in_progress"}, {2, "not_started"}, {7, "in_progress"}, {1, "not_started"}}
	if len(got) != len(want) {
		t.Fatalf("to do = %+v", got)
	}
	for i, w := range want {
		if got[i].ActivityID != w.id || got[i].State != w.state {
			t.Errorf("to do %d = %d %s, want %d %s", i, got[i].ActivityID, got[i].State, w.id, w.state)
		}
	}
}

func TestSkillsComeOnlyFromAssessedWork(t *testing.T) {
	in := progressInput{
		skills: []dbgen.ProgressSkillsRow{{ID: 1, Name: "Critical thinking"}, {ID: 2, Name: "Communication"}},
		activities: []dbgen.ProgressActivitiesRow{
			{ID: 10, Title: "Assessed", SkillIds: []int64{1}, AttemptID: 100, SubmittedAt: pgtype.Timestamptz{Valid: true}},
			{ID: 11, Title: "Returned", SkillIds: []int64{2}, AttemptID: 101, SubmittedAt: pgtype.Timestamptz{Valid: true}},
			{ID: 12, Title: "Not yet done", SkillIds: []int64{1, 2}},
		},
		assessments: map[int64]dbgen.ProgressAssessmentsRow{
			100: {AttemptID: 100, Outcome: "assessed", Demonstrating: 2, Developing: 1},
			101: {AttemptID: 101, Outcome: "returned", Demonstrating: 3},
		},
	}
	skills := skillsOf(in)
	if len(skills) != 1 || skills[0].ID != 1 {
		t.Fatalf("skills = %+v, want only the one an assessment speaks to", skills)
	}
	if ev := skills[0].Evidence; len(ev) != 1 || ev[0].Levels != (Levels{Demonstrating: 2, Developing: 1}) {
		t.Errorf("evidence = %+v", ev)
	}
	if next := skills[0].Next; len(next) != 1 || next[0].ID != 12 {
		t.Errorf("what can help next = %+v", next)
	}
}

// Audit A09: work marked 15 out of 20 against no outcome, and a learner who showed everything, both read "Nothing to do next".
func TestAnAssignmentThatFellShortAndATopicShownWellBothLeadSomewhere(t *testing.T) {
	s := subjectInput{Subject: Subject{Key: "class-1", Name: "Maths"},
		topics:   []Topic{{ID: 10, Name: "Fractions"}, {ID: 11, Name: "Ratio"}, {ID: 12, Name: "Sets"}, {ID: 13, Name: "Angles"}},
		outcomes: []dbgen.CoverageOutcomesRow{{ID: 1, TopicID: 10}, {ID: 2, TopicID: 11}, {ID: 3, TopicID: 11}, {ID: 4, TopicID: 13}}}
	v := view{s: s, teams: map[int64]dbgen.ProgressTeamsRow{}, marked: map[int64]float64{10: 75, 12: 80},
		evidence: evidenceByOutcome([]dbgen.ProgressEvidenceRow{evidenceAt(2, "demonstrating"), evidenceAt(4, "demonstrating")}),
		exercises: []dbgen.ProgressExercisesRow{
			{ID: 100, Title: "Adding", Published: true, TopicID: 10, Difficulty: "foundation", Best: -1},
			{ID: 101, Title: "Easy ratio", Published: true, TopicID: 11, Difficulty: "standard", Best: -1},
			{ID: 102, Title: "Hard ratio", Published: true, TopicID: 11, Difficulty: "advanced", Best: -1},
			{ID: 103, Title: "Easy angles", Published: true, TopicID: 13, Difficulty: "standard", Best: -1},
		}}
	recs := recommendationsOf([]view{v}, nil)
	// The mark at the standard needs nothing, and the topic with nothing harder on it is left out.
	if len(recs) != 2 {
		t.Fatalf("recommendations = %+v", recs)
	}
	if r := recs[0]; r.TopicID != 10 || r.Reason != "marked_below" || r.Outcome != nil || r.Exercise == nil || r.Exercise.ID != 100 {
		t.Errorf("the assignment that fell short: %+v", r)
	}
	if r := recs[1]; r.TopicID != 11 || r.Reason != "go_further" || r.Exercise == nil || r.Exercise.ID != 102 {
		t.Errorf("harder work on what was shown: %+v", r)
	}
	if steps := stepsOf([]view{v}, recs); len(steps) != 2 || steps[0].Why == "" || steps[1].Why == "" {
		t.Errorf("steps = %+v", steps)
	}
	// Once an outcome of the topic needs work, that is the step.
	v.evidence[3] = []dbgen.ProgressEvidenceRow{evidenceAt(3, "developing")}
	if recs := recommendationsOf([]view{v}, nil); len(recs) != 2 || recs[0].Reason != "developing" || recs[1].Reason != "marked_below" {
		t.Errorf("with an outcome to work on: %+v", recs)
	}
}

// The brief of 1 January 2027: a learner who is doing well, or half way there, never stops being told what to do next.
func TestALearnerAlwaysHasSomethingToDoNext(t *testing.T) {
	practice := func(id, topic int64, outcome int64, best int32) dbgen.ProgressExercisesRow {
		e := dbgen.ProgressExercisesRow{ID: id, Title: "Practice", Published: true, TopicID: topic, Difficulty: "standard", Best: best}
		if best >= 0 {
			e.Attempts = 1
		}
		if outcome != 0 {
			e.OutcomeID = pgtype.Int8{Int64: outcome, Valid: true}
		}
		return e
	}
	s := subjectInput{Subject: Subject{Key: "subject-2", Name: "Maths"},
		topics:   []Topic{{ID: 10, Name: "Fractions"}, {ID: 11, Name: "Ratio"}, {ID: 12, Name: "Sets"}},
		outcomes: []dbgen.CoverageOutcomesRow{{ID: 1, TopicID: 10}, {ID: 2, TopicID: 11}, {ID: 3, TopicID: 12}}}
	read := func(exercises []dbgen.ProgressExercisesRow, marked map[int64]float64) []Recommendation {
		return recommendationsOf([]view{{s: s, teams: map[int64]dbgen.ProgressTeamsRow{}, marked: marked, exercises: exercises}}, nil)
	}
	for name, c := range map[string]struct {
		exercises []dbgen.ProgressExercisesRow
		marked    map[int64]float64
		topic     int64
		reason    string
	}{
		"a secure topic leads to the next one":               {[]dbgen.ProgressExercisesRow{practice(100, 10, 1, 100)}, nil, 11, reasonMoveOn},
		"which is the first not started":                     {[]dbgen.ProgressExercisesRow{practice(100, 10, 1, 100), practice(101, 11, 2, 90)}, nil, 12, reasonMoveOn},
		"a good mark leads on too":                           {nil, map[int64]float64{10: 85}, 11, reasonMoveOn},
		"half way there is more practice of the same":        {[]dbgen.ProgressExercisesRow{practice(100, 10, 1, 67)}, nil, 10, reasonPracticeDeveloping},
		"on practice tied to no outcome as well":             {[]dbgen.ProgressExercisesRow{practice(100, 10, 0, 67)}, nil, 10, reasonPracticeDeveloping},
		"and a secure try of other practice on it is enough": {[]dbgen.ProgressExercisesRow{practice(100, 10, 1, 67), practice(103, 10, 1, 90)}, nil, 11, reasonMoveOn},
		"a gap comes before what is half way there":          {[]dbgen.ProgressExercisesRow{practice(100, 10, 1, 67), practice(101, 11, 2, 20)}, nil, 11, reasonPracticeGap},
	} {
		recs := read(c.exercises, c.marked)
		if len(recs) == 0 || recs[0].TopicID != c.topic || recs[0].Reason != c.reason {
			t.Errorf("%s: %+v", name, recs)
			continue
		}
		if step := recs[0].step(2); step.Why == "" || step.Link == "" || step.Title == "" {
			t.Errorf("%s: the step says %+v", name, step)
		}
	}
	// Nobody is moved on from nothing, or while their own answers wait to be checked; and there is an end to a subject.
	if recs := read([]dbgen.ProgressExercisesRow{practice(100, 10, 1, -1)}, nil); len(recs) != 0 {
		t.Errorf("before any work: %+v", recs)
	}
	waiting := practice(100, 10, 1, -1)
	waiting.Attempts = 1
	if recs := read([]dbgen.ProgressExercisesRow{waiting}, nil); len(recs) != 0 {
		t.Errorf("while answers wait to be checked: %+v", recs)
	}
	if recs := read([]dbgen.ProgressExercisesRow{practice(100, 10, 1, 100), practice(101, 11, 2, 100), practice(102, 12, 3, 100)}, nil); len(recs) != 0 {
		t.Errorf("with every topic shown: %+v", recs)
	}
	shown := view{s: s, teams: map[int64]dbgen.ProgressTeamsRow{}, exercises: []dbgen.ProgressExercisesRow{practice(100, 10, 1, 100)}, begun: map[int64]bool{11: true}}
	if recs := recommendationsOf([]view{shown}, nil); len(recs) != 1 || recs[0].TopicID != 12 {
		t.Errorf("work that waits to be marked has started its topic: %+v", recs)
	}
	shown.begun, shown.s.toCome = nil, map[int64]bool{11: true}
	if recs := recommendationsOf([]view{shown}, nil); len(recs) != 1 || recs[0].TopicID != 12 {
		t.Errorf("a term that has not begun waits: %+v", recs)
	}
	shown.s.toCome[12] = true
	if recs := recommendationsOf([]view{shown}, nil); len(recs) != 1 || recs[0].TopicID != 11 {
		t.Errorf("unless nothing else is left: %+v", recs)
	}
	// Moving on is for the learner's own list, and is not something a parent is asked to help with.
	if help := needsHelp(read([]dbgen.ProgressExercisesRow{practice(100, 10, 1, 100)}, nil)); len(help) != 0 {
		t.Errorf("asked of a parent: %+v", help)
	}
}
