package subjects

// A teacher's next steps for a class (docs/curriculum-cbc.md, 7d; specification §32, §88): for each learning outcome,
// which of the class's learners a teacher last assessed below Demonstrating competency, or whose practice on it reads
// a gap where no teacher has assessed them yet, with an exercise on the outcome and an activity on its topic that can
// help; the learners with most to work on; and the activities not everyone has handed in. It reads the same records
// a learner's own progress does (7c), for the class's learners at once, and never ranks them by a score. The class
// teacher and the school's leaders read it (insights.ManagedClass), no one else.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/insights"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pathClassSupport      = "/api/v1/teacher/classes/{id}/support/"
	maxOutcomeSupport     = 30
	maxActivityCompletion = 20
)

// OutcomeSupport is an outcome some of the class's learners need support on, and what can help them.
type OutcomeSupport struct {
	SubjectName     string     `json:"subject_name"`
	TopicID         int64      `json:"topic_id"`
	TopicName       string     `json:"topic_name"`
	Outcome         OutcomeRef `json:"outcome"`
	FurtherPractice []Person   `json:"further_practice"`
	Developing      []Person   `json:"developing"`
	// PracticeGap is learners no teacher has assessed on the outcome whose practice on it reads a gap.
	PracticeGap   []Person `json:"practice_gap"`
	Demonstrating int      `json:"demonstrating"`
	NotAssessed   int      `json:"not_assessed"`
	Exercise      *Ref     `json:"exercise"`
	Activity      *Ref     `json:"activity"`
}

// LearnerSupport is how many outcomes a learner needs support on, by why, and where their work stands.
type LearnerSupport struct {
	Learner         Person `json:"learner"`
	FurtherPractice int    `json:"further_practice"`
	Developing      int    `json:"developing"`
	PracticeGap     int    `json:"practice_gap"`
	Returned        int    `json:"returned"`
	NotHandedIn     int    `json:"not_handed_in"`
}

// ActivityCompletion is an activity not every learner in the class has handed in.
type ActivityCompletion struct {
	Ref
	SubjectName string     `json:"subject_name"`
	DueAt       *time.Time `json:"due_at"`
	Learners    int        `json:"learners"`
	HandedIn    int        `json:"handed_in"`
	Returned    []Person   `json:"returned"`
	NotHandedIn []Person   `json:"not_handed_in"`
}

// ClassSupport is GET /api/v1/teacher/classes/{id}/support/.
type ClassSupport struct {
	Class       Person `json:"class"`
	LevelName   string `json:"level_name"`
	SubjectName string `json:"subject_name"`
	Curriculum  string `json:"curriculum"`
	Learners    int    `json:"learners"`
	// Assessed is the class's outcomes a teacher has assessed any of its learners on.
	Assessed   Count                `json:"assessed"`
	Outcomes   []OutcomeSupport     `json:"outcomes"`
	ToSupport  []LearnerSupport     `json:"to_support"`
	Activities []ActivityCompletion `json:"activities"`
}

// classInput is everything a class's next steps are worked out from.
type classInput struct {
	class      dbgen.SupportClassRow
	curriculum string
	learners   []dbgen.SupportLearnersRow
	outcomes   []dbgen.SupportOutcomesRow
	evidence   []dbgen.SupportEvidenceRow
	exercises  []dbgen.SupportExercisesRow
	tries      []dbgen.SupportExerciseTriesRow
	byOutcome  []dbgen.ExerciseOutcomeBestsRow // of the exercises whose questions practise outcomes of their own
	activities []dbgen.SupportActivitiesRow
	attempts   []dbgen.SupportAttemptsRow
	// notGiven is the learners each activity was never given to.
	notGiven map[learnerOutcome]bool
}

func (h *Handler) classSupport(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		classNotFound(w)
		return
	}
	switch _, err := insights.ManagedClass(r.Context(), h.q, identity.UserFrom(r.Context()).ID, id); {
	case errors.Is(err, insights.ErrNotFound):
		classNotFound(w)
		return
	case err != nil:
		serverError(w, "class support", err)
		return
	}
	in, err := h.classInputOf(r.Context(), id)
	if err != nil {
		serverError(w, "class support", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, classSupportOf(in))
}

func classNotFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That class isn't one of yours.")
}

// classInputOf reads the class, its learners and its curriculum, then their evidence, practice and activities.
func (h *Handler) classInputOf(ctx context.Context, id int64) (classInput, error) {
	var in classInput
	var err error
	if in.class, err = h.q.SupportClass(ctx, id); err != nil {
		return in, fmt.Errorf("class: %w", err)
	}
	if in.learners, err = h.q.SupportLearners(ctx, id); err != nil {
		return in, fmt.Errorf("learners: %w", err)
	}
	level, subject := in.class.ClassLevelID, in.class.SubjectID
	school := pgtype.Int8{Int64: in.class.InstitutionID, Valid: true}
	version, err := h.q.ProgressVersion(ctx, level)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return in, fmt.Errorf("curriculum version: %w", err)
	default:
		in.curriculum = version.CurriculumName
		if in.outcomes, err = h.q.SupportOutcomes(ctx, dbgen.SupportOutcomesParams{ClassLevelID: level, VersionID: version.ID, SubjectID: subject}); err != nil {
			return in, fmt.Errorf("outcomes: %w", err)
		}
	}
	learners := make([]int64, 0, len(in.learners))
	for _, l := range in.learners {
		learners = append(learners, l.ID)
	}
	outcomes := make([]int64, 0, len(in.outcomes))
	for _, o := range in.outcomes {
		outcomes = append(outcomes, o.ID)
	}
	if in.evidence, err = h.q.SupportEvidence(ctx, dbgen.SupportEvidenceParams{LearnerIds: learners, OutcomeIds: outcomes}); err != nil {
		return in, fmt.Errorf("evidence: %w", err)
	}
	if in.exercises, err = h.q.SupportExercises(ctx, dbgen.SupportExercisesParams{ClassLevelID: level, SubjectID: subject, SchoolID: school}); err != nil {
		return in, fmt.Errorf("exercises: %w", err)
	}
	exercises := make([]int64, 0, len(in.exercises))
	for _, e := range in.exercises {
		exercises = append(exercises, e.ID)
	}
	if in.tries, err = h.q.SupportExerciseTries(ctx, dbgen.SupportExerciseTriesParams{ExerciseIds: exercises, LearnerIds: learners}); err != nil {
		return in, fmt.Errorf("tries: %w", err)
	}
	if in.byOutcome, err = h.q.ExerciseOutcomeBests(ctx, dbgen.ExerciseOutcomeBestsParams{ExerciseIds: exercises, LearnerIds: learners}); err != nil {
		return in, fmt.Errorf("tries by outcome: %w", err)
	}
	if in.activities, err = h.q.SupportActivities(ctx, dbgen.SupportActivitiesParams{ClassLevelID: level, SubjectID: subject, SchoolID: school}); err != nil {
		return in, fmt.Errorf("activities: %w", err)
	}
	activities := make([]int64, 0, len(in.activities))
	for _, a := range in.activities {
		activities = append(activities, a.ID)
	}
	if in.attempts, err = h.q.SupportAttempts(ctx, dbgen.SupportAttemptsParams{ActivityIds: activities, LearnerIds: learners}); err != nil {
		return in, fmt.Errorf("attempts: %w", err)
	}
	notGiven, err := h.q.SupportNotGiven(ctx, dbgen.SupportNotGivenParams{ActivityIds: activities, LearnerIds: learners})
	if err != nil {
		return in, fmt.Errorf("who the work was given to: %w", err)
	}
	in.notGiven = make(map[learnerOutcome]bool, len(notGiven))
	for _, n := range notGiven {
		in.notGiven[learnerOutcome{n.LearnerID, n.ActivityID}] = true
	}
	return in, nil
}

// learnerOutcome is a learner and an outcome (or an activity).
type learnerOutcome struct{ learner, of int64 }

// classSupportOf works the class's next steps out.
func classSupportOf(in classInput) ClassSupport {
	out := ClassSupport{Class: Person{ID: in.class.ID, Name: in.class.Title}, LevelName: in.class.LevelName, SubjectName: in.class.SubjectName,
		Curriculum: in.curriculum, Learners: len(in.learners), Outcomes: []OutcomeSupport{}, ToSupport: []LearnerSupport{},
		Activities: []ActivityCompletion{}}
	per := make([]LearnerSupport, len(in.learners))
	for i, l := range in.learners {
		per[i].Learner = Person{ID: l.ID, Name: l.FullName}
	}
	out.Outcomes, out.Assessed = outcomeSupportOf(in, per)
	out.Activities = completionOf(in, per)
	for _, l := range per {
		if l.FurtherPractice+l.Developing+l.PracticeGap+l.Returned > 0 {
			out.ToSupport = append(out.ToSupport, l)
		}
	}
	slices.SortStableFunc(out.ToSupport, func(a, b LearnerSupport) int {
		for _, d := range [][2]int{{a.FurtherPractice, b.FurtherPractice}, {a.Developing, b.Developing}, {a.PracticeGap, b.PracticeGap}, {a.Returned, b.Returned}} {
			if d[0] != d[1] {
				return d[1] - d[0]
			}
		}
		return 0
	})
	return out
}

// outcomeSupportOf groups the learners on each outcome by the level a teacher last assessed, adding to each learner's
// counts, and lists the outcomes with anyone to support, most further practice first.
func outcomeSupportOf(in classInput, per []LearnerSupport) ([]OutcomeSupport, Count) {
	levels := map[learnerOutcome]string{}
	for _, e := range in.evidence {
		levels[learnerOutcome{e.LearnerID, e.CompetencyID}] = e.Level
	}
	gaps, exercise := practiceGaps(in)
	out, assessed := []OutcomeSupport{}, Count{Of: len(in.outcomes)}
	for _, o := range in.outcomes {
		os := OutcomeSupport{SubjectName: o.SubjectName, TopicID: o.TopicID, TopicName: o.TopicName,
			Outcome: OutcomeRef{ID: o.ID, Code: o.Code, Description: o.Description}, FurtherPractice: []Person{}, Developing: []Person{}, PracticeGap: []Person{}}
		for i := range per {
			l := &per[i]
			switch levels[learnerOutcome{l.Learner.ID, o.ID}] {
			case levelFurtherPractice:
				os.FurtherPractice, l.FurtherPractice = append(os.FurtherPractice, l.Learner), l.FurtherPractice+1
			case levelDeveloping:
				os.Developing, l.Developing = append(os.Developing, l.Learner), l.Developing+1
			case levelDemonstrating:
				os.Demonstrating++
			case "":
				// No level yet: a gap in their practice, else not assessed, so each learner is in one group.
				if gaps[learnerOutcome{l.Learner.ID, o.ID}] {
					os.PracticeGap, l.PracticeGap = append(os.PracticeGap, l.Learner), l.PracticeGap+1
				} else {
					os.NotAssessed++
				}
			}
		}
		if len(os.FurtherPractice)+len(os.Developing)+os.Demonstrating > 0 {
			assessed.Done++
		}
		if len(os.FurtherPractice)+len(os.Developing)+len(os.PracticeGap) == 0 {
			continue
		}
		os.Exercise, os.Activity = exercise[o.ID], activityOn(in.activities, o.TopicID)
		out = append(out, os)
	}
	slices.SortStableFunc(out, func(a, b OutcomeSupport) int {
		for _, d := range [][2]int{{len(a.FurtherPractice), len(b.FurtherPractice)}, {len(a.Developing), len(b.Developing)}, {len(a.PracticeGap), len(b.PracticeGap)}} {
			if d[0] != d[1] {
				return d[1] - d[0]
			}
		}
		return 0
	})
	return out[:min(len(out), maxOutcomeSupport)], assessed
}

// practiceGaps is which learners' practice on which outcome reads a gap, and the first exercise on each outcome.
func practiceGaps(in classInput) (map[learnerOutcome]bool, map[int64]*Ref) {
	outcomeOf, first := map[int64]int64{}, map[int64]*Ref{}
	gaps := map[learnerOutcome]bool{}
	apart := map[int64][]int64{} // the outcomes of an exercise whose questions practise their own
	for _, b := range in.byOutcome {
		if !slices.Contains(apart[b.ExerciseID], b.OutcomeID) {
			apart[b.ExerciseID] = append(apart[b.ExerciseID], b.OutcomeID)
		}
		if b.Best >= 0 && readingOf(1, int(b.Best)) == readingGap {
			gaps[learnerOutcome{b.LearnerID, b.OutcomeID}] = true
		}
	}
	for _, e := range in.exercises {
		outcomes := apart[e.ID]
		if len(outcomes) == 0 && e.OutcomeID.Valid {
			outcomes = []int64{e.OutcomeID.Int64}
			outcomeOf[e.ID] = e.OutcomeID.Int64
		}
		for _, o := range outcomes {
			if first[o] == nil {
				first[o] = &Ref{ID: e.ID, Title: e.Title, Kind: kindExercise}
			}
		}
	}
	for _, t := range in.tries {
		if o, ok := outcomeOf[t.ExerciseID]; ok && readingOf(int(t.Attempts), int(t.Best)) == readingGap {
			gaps[learnerOutcome{t.LearnerID, o}] = true
		}
	}
	return gaps, first
}

// activityOn is the first activity on the topic, nil without one.
func activityOn(rows []dbgen.SupportActivitiesRow, topic int64) *Ref {
	for _, a := range rows {
		if slices.Contains(a.TopicIds, topic) {
			return &Ref{ID: a.ID, Title: a.Title, Kind: a.Kind}
		}
	}
	return nil
}

// completionOf lists the activities not every learner has handed in, counting each learner's returned and missing work.
// Work a teacher returned is not handed in until the learner hands it in again.
func completionOf(in classInput, per []LearnerSupport) []ActivityCompletion {
	returned, handedIn := attemptStates(in.attempts)
	subjects := map[int64]string{}
	for _, o := range in.outcomes {
		subjects[o.SubjectID] = o.SubjectName
	}
	out := []ActivityCompletion{}
	for _, a := range in.activities {
		ac := ActivityCompletion{Ref: Ref{ID: a.ID, Title: a.Title, Kind: a.Kind}, SubjectName: subjects[a.SubjectID], DueAt: tsPtr(a.DueAt),
			Returned: []Person{}, NotHandedIn: []Person{}}
		if ac.SubjectName == "" {
			ac.SubjectName = in.class.SubjectName
		}
		for i := range per {
			l, key := &per[i], learnerOutcome{per[i].Learner.ID, a.ID}
			if in.notGiven[key] {
				continue
			}
			ac.Learners++
			switch {
			case returned[key]:
				ac.Returned, l.Returned = append(ac.Returned, l.Learner), l.Returned+1
			case handedIn[key]:
				ac.HandedIn++
			default:
				ac.NotHandedIn, l.NotHandedIn = append(ac.NotHandedIn, l.Learner), l.NotHandedIn+1
			}
		}
		if ac.HandedIn < ac.Learners {
			out = append(out, ac)
		}
	}
	return out[:min(len(out), maxActivityCompletion)]
}

// attemptStates is which learners a teacher returned each activity to, and which handed it in.
func attemptStates(attempts []dbgen.SupportAttemptsRow) (returned, handedIn map[learnerOutcome]bool) {
	returned, handedIn = map[learnerOutcome]bool{}, map[learnerOutcome]bool{}
	for _, a := range attempts {
		key := learnerOutcome{a.LearnerID, a.ActivityID}
		returned[key] = returned[key] || a.Status == attemptReturned
		handedIn[key] = handedIn[key] || a.HandedIn
	}
	return returned, handedIn
}
