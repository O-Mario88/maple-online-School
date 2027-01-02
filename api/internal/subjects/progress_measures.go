package subjects

import (
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// The levels a teacher assesses an outcome at (5a); an outcome with none reads Not yet assessed.
const (
	levelDemonstrating   = "demonstrating"
	levelDeveloping      = "developing"
	levelFurtherPractice = "further_practice"
	// reasonPracticeGap recommends an outcome whose best checked exercise reads Gap.
	reasonPracticeGap = "practice_gap"
	// reasonPracticeDeveloping is practice that is half way there: more of it, before anything new.
	reasonPracticeDeveloping = "practice_developing"
	readingSecure            = "secure"
	readingDeveloping        = "developing"
	readingGap               = "gap"
	readingCheck             = "check"
	// The most of each list the overview shows.
	maxFeedback        = 6
	maxRecommendations = 6
	// reasonMarkedBelow recommends a topic whose latest assignment, marked against no outcome, fell short.
	reasonMarkedBelow = "marked_below"
	// reasonGoFurther offers harder work on a topic where everything assessed is at Demonstrating.
	reasonGoFurther = "go_further"
	// reasonMoveOn is the next topic not started, where a subject's work so far is shown well and nothing else is left.
	reasonMoveOn = "move_on"
	// markStandard is the percentage an assignment's mark must reach to count towards mastery, as the analytics hold it.
	markStandard = 80
	hardest      = "advanced"
	// reasonStudySet is an outcome a teacher set study for.
	reasonStudySet     = "study_set"
	maxToDo            = 8
	maxNext            = 3
	maxOutcomeEvidence = 10
)

// Count is how many of something the learner has done, of how many there are.
type Count struct {
	Done int `json:"done"`
	Of   int `json:"of"`
}

// Practice is how the learner's exercises read: how many they tried, and their best checked tries.
type Practice struct {
	Of         int `json:"of"`
	Tried      int `json:"tried"`
	Secure     int `json:"secure"`
	Developing int `json:"developing"`
	Gap        int `json:"gap"`
}

// Due is what the learner has shown of the outcomes due by now: those of the terms that have begun, and those the
// curriculum gives no term. Those not assessed are never counted as failed. An outcome is transfer-verified when it
// stands at Demonstrating and was also shown on their own in an unfamiliar follow-up task.
type Due struct {
	Of               int `json:"of"`
	Assessed         int `json:"assessed"`
	Demonstrating    int `json:"demonstrating"`
	TransferVerified int `json:"transfer_verified"`
}

// Achievement is the outcomes by the level a teacher last assessed them at; the rest are not yet assessed. Of counts
// the whole year's; Due those due by now.
type Achievement struct {
	Of              int `json:"of"`
	Demonstrating   int `json:"demonstrating"`
	Developing      int `json:"developing"`
	FurtherPractice int `json:"further_practice"`
	Due             Due `json:"due"`
}

// Measures are the four measures, never added together (§36).
type Measures struct {
	Coverage   Count       `json:"coverage"`
	Activities Count       `json:"activities"`
	Practice   Practice    `json:"practice"`
	Outcomes   Achievement `json:"outcomes"`
}

// SubjectProgress is one subject's measures on the overview.
type SubjectProgress struct {
	Subject    Subject `json:"subject"`
	Curriculum string  `json:"curriculum"`
	Measures
}

// Ref names an activity or exercise to open.
type Ref struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind,omitempty"`
}

// ToDo is an activity still to hand in, or one a teacher returned.
type ToDo struct {
	Kind        string     `json:"kind"`
	ActivityID  int64      `json:"activity_id"`
	Title       string     `json:"title"`
	SubjectKey  string     `json:"subject_key"`
	SubjectName string     `json:"subject_name"`
	DueAt       *time.Time `json:"due_at"`
	State       string     `json:"state"`
}

// Feedback is what a teacher wrote on the learner's activity or project, newest first.
type Feedback struct {
	Kind        string     `json:"kind"`
	ActivityID  int64      `json:"activity_id"`
	Title       string     `json:"title"`
	SubjectKey  string     `json:"subject_key"`
	SubjectName string     `json:"subject_name"`
	Stage       string     `json:"stage"`
	Feedback    string     `json:"feedback"`
	By          string     `json:"by"`
	At          *time.Time `json:"at"`
}

// OutcomeRef is a learning outcome.
type OutcomeRef struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	Description string `json:"description"`
}

// Recommendation points the learner at an outcome a teacher set study for or assessed below Demonstrating, or whose
// practice reads Gap, and at what can help: the teacher's study, else an exercise on it not yet secure, else an activity
// on its topic not yet handed in. Outcome is null where only an exercise or assignment tied to no outcome shows the gap,
// and where the topic is going well enough for harder work.
type Recommendation struct {
	SubjectKey  string         `json:"subject_key"`
	SubjectName string         `json:"subject_name"`
	TopicID     int64          `json:"topic_id"`
	TopicName   string         `json:"topic_name"`
	Outcome     *OutcomeRef    `json:"outcome"`
	Reason      string         `json:"reason"`
	Study       *studyrecs.Set `json:"study"`
	Exercise    *Ref           `json:"exercise"`
	Activity    *Ref           `json:"activity"`
}

// Levels counts an assessment's criteria by level.
type Levels struct {
	Demonstrating   int `json:"demonstrating"`
	Developing      int `json:"developing"`
	FurtherPractice int `json:"further_practice"`
}

// SkillEvidence is an assessed activity that builds a generic skill: the levels and feedback a teacher gave.
type SkillEvidence struct {
	ActivityID int64      `json:"activity_id"`
	Kind       string     `json:"kind"`
	Title      string     `json:"title"`
	SubjectKey string     `json:"subject_key"`
	Levels     Levels     `json:"levels"`
	Feedback   string     `json:"feedback"`
	By         string     `json:"by"`
	At         *time.Time `json:"at"`
}

// NextActivity is an activity not yet handed in that builds the skill.
type NextActivity struct {
	Ref
	SubjectKey string `json:"subject_key"`
}

// Skill is a generic skill the learner's assessed work gives evidence of. It carries that evidence and never a score
// (§51); skills no assessment speaks to are left out.
type Skill struct {
	ID       int64           `json:"id"`
	Code     string          `json:"code"`
	Name     string          `json:"name"`
	Summary  string          `json:"summary"`
	Evidence []SkillEvidence `json:"evidence"`
	Next     []NextActivity  `json:"next"`
}

// ProgressPage is GET /api/v1/learner/progress/.
type ProgressPage struct {
	Context         Context           `json:"context"`
	Curriculum      string            `json:"curriculum"`
	Subjects        []SubjectProgress `json:"subjects"`
	ToDo            []ToDo            `json:"to_do"`
	Feedback        []Feedback        `json:"feedback"`
	Recommendations []Recommendation  `json:"recommendations"`
	Skills          []Skill           `json:"skills"`
}

// OutcomeEvidence is a teacher's assessment of the outcome, from an activity.
type OutcomeEvidence struct {
	Level      string     `json:"level"`
	Kind       string     `json:"kind"`
	ActivityID int64      `json:"activity_id"`
	Title      string     `json:"title"`
	By         string     `json:"by"`
	At         *time.Time `json:"at"`
}

// OutcomePractice is the exercise on the outcome the learner tried last (else the first one), and how it reads.
type OutcomePractice struct {
	ExerciseID int64  `json:"exercise_id"`
	Title      string `json:"title"`
	Attempts   int    `json:"attempts"`
	Best       *int   `json:"best"`
	Reading    string `json:"reading"`
}

// OutcomeProgress is an outcome with its assessed level ("" until assessed), its evidence and its practice.
type OutcomeProgress struct {
	OutcomeRef
	Level    string            `json:"level"`
	Evidence []OutcomeEvidence `json:"evidence"`
	Practice *OutcomePractice  `json:"practice"`
}

// TopicProgress is a topic's measures and outcomes.
type TopicProgress struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Measures
	// LearningOutcomes are the topic's outcomes; "outcomes" is its competency measure.
	LearningOutcomes []OutcomeProgress `json:"learning_outcomes"`
}

// SubjectProgressPage is GET /api/v1/learner/progress/subjects/{key}/.
type SubjectProgressPage struct {
	Subject    Subject `json:"subject"`
	Curriculum string  `json:"curriculum"`
	Measures
	Topics []TopicProgress `json:"topics"`
	// Constructs is the learner's construct record in an Advanced Secondary subject: the school's record from its
	// Activities of Integration, never a UNEB result. Nil where the subject is not assessed by constructs.
	Constructs *activities.ConstructRecord `json:"constructs"`
}

// view is one subject's share of the learner's work, indexed so its measures, topics and outcomes read alike.
type view struct {
	s          subjectInput
	activities []dbgen.ProgressActivitiesRow
	exercises  []dbgen.ProgressExercisesRow
	bests      map[int64][]dbgen.ExerciseOutcomeBestsRow // by exercise, where its questions practise outcomes of their own
	teams      map[int64]dbgen.ProgressTeamsRow
	evidence   map[int64][]dbgen.ProgressEvidenceRow // by outcome, newest first
	marked     map[int64]float64                     // by topic
	begun      map[int64]bool                        // the topics with work handed in or tried
	// transferred are the outcomes shown again on unfamiliar work.
	transferred map[int64]bool
}

func viewOf(in progressInput, s subjectInput, evidence map[int64][]dbgen.ProgressEvidenceRow) view {
	v := view{s: s, teams: in.teams, evidence: evidence, marked: in.marked, begun: in.begun, transferred: in.transferred, bests: bestsByExercise(in.byOutcome)}
	p, ok := s.pair()
	if !ok {
		return v
	}
	for _, a := range in.activities {
		if a.ClassLevelID == p.level && a.SubjectID == p.subject {
			v.activities = append(v.activities, a)
		}
	}
	for _, e := range in.exercises {
		if e.ClassLevelID == p.level && e.SubjectID == p.subject {
			v.exercises = append(v.exercises, e)
		}
	}
	return v
}

func bestsByExercise(rows []dbgen.ExerciseOutcomeBestsRow) map[int64][]dbgen.ExerciseOutcomeBestsRow {
	out := map[int64][]dbgen.ExerciseOutcomeBestsRow{}
	for _, r := range rows {
		out[r.ExerciseID] = append(out[r.ExerciseID], r)
	}
	return out
}

// exercisesOn is the exercises that practise the outcome, each with the learner's best on its questions for it.
func (v view) exercisesOn(outcome int64) []dbgen.ProgressExercisesRow {
	out := []dbgen.ProgressExercisesRow{}
	for _, e := range v.exercises {
		bests := v.bests[e.ID]
		if len(bests) == 0 {
			if e.OutcomeID.Valid && e.OutcomeID.Int64 == outcome {
				out = append(out, e)
			}
			continue
		}
		for _, b := range bests {
			if b.OutcomeID == outcome {
				e.Best = b.Best
				out = append(out, e)
			}
		}
	}
	return out
}

func evidenceByOutcome(rows []dbgen.ProgressEvidenceRow) map[int64][]dbgen.ProgressEvidenceRow {
	out := map[int64][]dbgen.ProgressEvidenceRow{}
	for _, e := range rows {
		out[e.CompetencyID] = append(out[e.CompetencyID], e)
	}
	return out
}

// level is the level a teacher last assessed the outcome at, "" until one has.
func (v view) level(outcome int64) string {
	if rows := v.evidence[outcome]; len(rows) > 0 {
		return rows[0].Level
	}
	return ""
}

// handedIn is whether the learner handed the activity in: their attempt, or for a project their team's final report.
func (v view) handedIn(a dbgen.ProgressActivitiesRow) bool {
	if a.SubmittedAt.Valid {
		return true
	}
	t, ok := v.teams[a.ID]
	return ok && t.FinalSubmittedAt.Valid
}

// measures are the subject's (topic 0) or one topic's.
func (v view) measures(topic int64) Measures {
	var m Measures
	m.Coverage = v.coverage(topic)
	for _, a := range v.activities {
		if topic == 0 || slices.Contains(a.TopicIds, topic) {
			m.Activities.Of++
			if v.handedIn(a) {
				m.Activities.Done++
			}
		}
	}
	for _, e := range v.exercises {
		if topic == 0 || e.TopicID == topic {
			m.Practice.add(exerciseReading(e))
		}
	}
	for _, o := range v.s.outcomes {
		if topic == 0 || o.TopicID == topic {
			level := v.level(o.ID)
			m.Outcomes.add(level)
			if !v.s.toCome[o.TopicID] {
				m.Outcomes.Due.add(level, v.transferred[o.ID])
			}
		}
	}
	return m
}

// coverage counts the resources on the topics (each once) and the class's lessons, and what of them the learner
// opened or attended.
func (v view) coverage(topic int64) Count {
	var c Count
	seen := map[string]bool{}
	for _, t := range v.s.topics {
		if topic != 0 && t.ID != topic {
			continue
		}
		for _, id := range v.s.items[t.ID] {
			if seen[id] {
				continue
			}
			seen[id] = true
			c.Of++
			if v.s.opened[id] {
				c.Done++
			}
		}
	}
	for _, l := range v.s.lessons {
		if topic != 0 && (l.Topic == nil || *l.Topic != topic) {
			continue
		}
		c.Of++
		if l.Done {
			c.Done++
		}
	}
	return c
}

func (p *Practice) add(reading string) {
	p.Of++
	if reading == "" {
		return
	}
	p.Tried++
	switch reading {
	case readingSecure:
		p.Secure++
	case levelDeveloping:
		p.Developing++
	case readingGap:
		p.Gap++
	}
}

func (d *Due) add(level string, transferred bool) {
	d.Of++
	if level == "" {
		return
	}
	d.Assessed++
	if level != levelDemonstrating {
		return
	}
	d.Demonstrating++
	if transferred {
		d.TransferVerified++
	}
}

func (a *Achievement) add(level string) {
	a.Of++
	switch level {
	case levelDemonstrating:
		a.Demonstrating++
	case levelDeveloping:
		a.Developing++
	case levelFurtherPractice:
		a.FurtherPractice++
	}
}

// exerciseReading is how the learner's best checked try reads: "" before any try, "check" while their written
// answers wait for their own check, then secure, developing or gap (5d).
func exerciseReading(e dbgen.ProgressExercisesRow) string {
	return readingOf(int(e.Attempts), int(e.Best))
}

// readingOf is how tries read from how many there were and the best checked one (-1 until one is checked).
func readingOf(attempts, best int) string {
	switch {
	case attempts == 0:
		return ""
	case best < 0:
		return readingCheck
	}
	return activities.ExerciseStatus(best, 100, true)
}

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	at := t.Time
	return &at
}

// curriculumName is the version progress is measured against, else the learner's curriculum.
func curriculumName(s subjectInput, fallback string) string {
	if s.curriculum != "" {
		return s.curriculum
	}
	return fallback
}

// subjectPageOf is one subject's topics and outcomes.
func subjectPageOf(in progressInput, s subjectInput) SubjectProgressPage {
	v := viewOf(in, s, evidenceByOutcome(in.evidence))
	page := SubjectProgressPage{Subject: s.Subject, Curriculum: curriculumName(s, ""), Measures: v.measures(0), Topics: []TopicProgress{}}
	for _, t := range s.topics {
		tp := TopicProgress{ID: t.ID, Name: t.Name, Measures: v.measures(t.ID), LearningOutcomes: []OutcomeProgress{}}
		for _, o := range s.outcomes {
			if o.TopicID == t.ID {
				tp.LearningOutcomes = append(tp.LearningOutcomes, v.outcome(o))
			}
		}
		page.Topics = append(page.Topics, tp)
	}
	return page
}

func (v view) outcome(o dbgen.CoverageOutcomesRow) OutcomeProgress {
	out := OutcomeProgress{OutcomeRef: OutcomeRef{ID: o.ID, Code: o.Code, Description: o.Description}, Level: v.level(o.ID),
		Evidence: []OutcomeEvidence{}}
	for _, e := range v.evidence[o.ID] {
		if len(out.Evidence) == maxOutcomeEvidence {
			break
		}
		out.Evidence = append(out.Evidence, OutcomeEvidence{Level: e.Level, Kind: e.SourceKind, ActivityID: e.ActivityID,
			Title: e.ActivityTitle, By: e.Assessor, At: tsPtr(e.RecordedAt)})
	}
	out.Practice = v.practice(o.ID)
	return out
}

// practice is the exercise on the outcome the learner tried last, else the first one, nil without any.
func (v view) practice(outcome int64) *OutcomePractice {
	var pick *dbgen.ProgressExercisesRow
	for _, e := range v.exercisesOn(outcome) {
		if pick == nil || (e.TriedAt.Valid && (!pick.TriedAt.Valid || e.TriedAt.Time.After(pick.TriedAt.Time))) {
			pick = &e
		}
	}
	if pick == nil {
		return nil
	}
	p := &OutcomePractice{ExerciseID: pick.ID, Title: pick.Title, Attempts: int(pick.Attempts), Reading: exerciseReading(*pick)}
	if pick.Best >= 0 {
		best := int(pick.Best)
		p.Best = &best
	}
	return p
}
