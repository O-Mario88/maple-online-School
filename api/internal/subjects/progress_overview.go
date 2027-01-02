package subjects

import (
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// Attempt states (5a): handed in, returned to the learner, or assessed.
const (
	attemptReturned = "returned"
	attemptAssessed = "assessed"
	stageAssessment = "assessment"
	kindProject     = "project"
)

// overviewOf is the learner's progress across their subjects.
func overviewOf(ctx Context, in progressInput) ProgressPage {
	page := ProgressPage{Context: ctx, Subjects: []SubjectProgress{}}
	evidence := evidenceByOutcome(in.evidence)
	views := make([]view, 0, len(in.subjects))
	for _, s := range in.subjects {
		v := viewOf(in, s, evidence)
		views = append(views, v)
		page.Subjects = append(page.Subjects, SubjectProgress{Subject: s.Subject, Curriculum: curriculumName(s, ctx.Curriculum), Measures: v.measures(0)})
		if page.Curriculum == "" {
			page.Curriculum = s.curriculum
		}
	}
	if page.Curriculum == "" {
		page.Curriculum = ctx.Curriculum
	}
	page.ToDo = toDoOf(views, in)
	page.Feedback = feedbackOf(in)
	recs := recommendationsOf(views, in.study)
	page.Recommendations = recs[:min(len(recs), maxRecommendations)]
	page.Skills = skillsOf(in)
	return page
}

// subjectOf is the learner's subject an activity or exercise belongs to.
func subjectOf(in progressInput, level, subject int64) (Subject, bool) {
	for _, s := range in.subjects {
		if p, ok := s.pair(); ok && p == (pair{level, subject}) {
			return s.Subject, true
		}
	}
	return Subject{}, false
}

// toDoOf is what the learner still has to hand in: work a teacher returned first, then by due date.
func toDoOf(views []view, in progressInput) []ToDo {
	out := []ToDo{}
	for _, v := range views {
		for _, a := range v.activities {
			state := toDoState(v, a, in)
			if state == "" {
				continue
			}
			out = append(out, ToDo{Kind: a.Kind, ActivityID: a.ID, Title: a.Title, SubjectKey: v.s.Key, SubjectName: v.s.Name,
				DueAt: tsPtr(a.DueAt), State: state})
		}
	}
	slices.SortStableFunc(out, func(a, b ToDo) int {
		if (a.State == attemptReturned) != (b.State == attemptReturned) {
			if a.State == attemptReturned {
				return -1
			}
			return 1
		}
		return compareDue(a.DueAt, b.DueAt)
	})
	return out[:min(len(out), maxToDo)]
}

// toDoState is "returned", "in_progress" or "not_started"; "" for work handed in and waiting or assessed.
func toDoState(v view, a dbgen.ProgressActivitiesRow, in progressInput) string {
	switch {
	case a.AttemptStatus == attemptReturned:
		return attemptReturned
	case v.handedIn(a):
		return ""
	case a.AttemptID != 0:
		return "in_progress"
	}
	if _, onTeam := in.teams[a.ID]; onTeam {
		return "in_progress"
	}
	return "not_started"
}

// compareDue orders by due date, those without one last.
func compareDue(a, b *time.Time) int {
	switch {
	case a == nil && b == nil:
		return 0
	case a == nil:
		return 1
	case b == nil:
		return -1
	}
	return a.Compare(*b)
}

// feedbackOf is the latest feedback teachers wrote on the learner's activities and projects.
func feedbackOf(in progressInput) []Feedback {
	out := []Feedback{}
	byID := map[int64]dbgen.ProgressActivitiesRow{}
	for _, a := range in.activities {
		byID[a.ID] = a
		x, ok := in.assessments[a.AttemptID]
		if a.AttemptID == 0 || !ok || x.Feedback == "" {
			continue
		}
		out = append(out, feedbackEntry(in, a, stageAssessment, x.Feedback, x.Assessor, tsPtr(x.AssessedAt)))
	}
	for _, r := range in.reviews {
		if a, ok := byID[r.ActivityID]; ok {
			out = append(out, feedbackEntry(in, a, r.Stage, r.Feedback, r.Reviewer, tsPtr(r.ReviewedAt)))
		}
	}
	slices.SortStableFunc(out, func(a, b Feedback) int { return compareDue(b.At, a.At) })
	return out[:min(len(out), maxFeedback)]
}

func feedbackEntry(in progressInput, a dbgen.ProgressActivitiesRow, stage, text, by string, at *time.Time) Feedback {
	s, _ := subjectOf(in, a.ClassLevelID, a.SubjectID)
	return Feedback{Kind: a.Kind, ActivityID: a.ID, Title: a.Title, SubjectKey: s.Key, SubjectName: s.Name, Stage: stage,
		Feedback: text, By: by, At: at}
}

// recommendationsOf points at the outcomes to work on: what a teacher set study for first, then further practice, then
// developing, then practice gaps and assignments that fell short, and last harder work on what they have shown.
func recommendationsOf(views []view, study map[int64]studyrecs.Set) []Recommendation {
	out := []Recommendation{}
	for _, v := range views {
		names := map[int64]string{}
		for _, t := range v.s.topics {
			names[t.ID] = t.Name
		}
		for _, o := range v.s.outcomes {
			own := Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: o.TopicID, TopicName: names[o.TopicID],
				Outcome: &OutcomeRef{ID: o.ID, Code: o.Code, Description: o.Description}, Reason: v.reason(o.ID),
				Exercise: v.nextExercise(o.ID), Activity: v.nextActivity(o.TopicID)}
			set, ok := study[o.ID]
			if ok {
				theirs := own
				theirs.Reason, theirs.Study = reasonStudySet, &set
				out = append(out, theirs)
			}
			// What a teacher set stands in place of Maple's own suggestion, unless it no longer opens: then the learner has
			// something to go on with while their teacher finds another.
			if own.Reason != "" && (!ok || set.Link == "") {
				out = append(out, own)
			}
		}
		out = append(out, v.topicGaps(names)...)
		out = append(out, v.topicMarks(names, out)...)
		out = append(out, v.goFurther(names, out)...)
	}
	rank := map[string]int{reasonStudySet: 0, levelFurtherPractice: 1, levelDeveloping: 2, reasonPracticeGap: 3, reasonMarkedBelow: 3, reasonGoFurther: 4}
	slices.SortStableFunc(out, func(a, b Recommendation) int { return rank[a.Reason] - rank[b.Reason] })
	return out
}

// topicGaps are the topics whose practice reads Gap on an exercise tied to no outcome, once each.
func (v view) topicGaps(names map[int64]string) []Recommendation {
	out := []Recommendation{}
	for _, e := range v.exercises {
		if e.OutcomeID.Valid || exerciseReading(e) != readingGap ||
			slices.ContainsFunc(out, func(r Recommendation) bool { return r.TopicID == e.TopicID }) {
			continue
		}
		out = append(out, Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: e.TopicID, TopicName: names[e.TopicID],
			Reason: reasonPracticeGap, Exercise: v.topicExercise(e.TopicID, ""), Activity: v.nextActivity(e.TopicID)})
	}
	return out
}

func named(recs []Recommendation, subject string, topic int64) bool {
	return slices.ContainsFunc(recs, func(r Recommendation) bool { return r.SubjectKey == subject && r.TopicID == topic })
}

// topicMarks are the topics whose latest assignment fell short and which nothing else recommends.
func (v view) topicMarks(names map[int64]string, already []Recommendation) []Recommendation {
	out := []Recommendation{}
	for _, t := range v.s.topics {
		percent, ok := v.marked[t.ID]
		if !ok || percent >= markStandard || named(already, v.s.Key, t.ID) {
			continue
		}
		out = append(out, Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: t.ID, TopicName: names[t.ID],
			Reason: reasonMarkedBelow, Exercise: v.topicExercise(t.ID, ""), Activity: v.nextActivity(t.ID)})
	}
	return out
}

// goFurther is harder work on each topic where the learner has shown an outcome and nothing assessed needs work: an
// advanced exercise not yet secure, else an activity not handed in. A topic with neither is left out.
func (v view) goFurther(names map[int64]string, already []Recommendation) []Recommendation {
	out := []Recommendation{}
	for _, t := range v.s.topics {
		shown := slices.ContainsFunc(v.s.outcomes, func(o dbgen.CoverageOutcomesRow) bool {
			return o.TopicID == t.ID && v.level(o.ID) == levelDemonstrating
		})
		if !shown || named(already, v.s.Key, t.ID) {
			continue
		}
		exercise, activity := v.topicExercise(t.ID, hardest), v.nextActivity(t.ID)
		if exercise == nil && activity == nil {
			continue
		}
		out = append(out, Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: t.ID, TopicName: names[t.ID],
			Reason: reasonGoFurther, Exercise: exercise, Activity: activity})
	}
	return out
}

// topicExercise is the exercise to practise next on the topic, of the difficulty where one is given.
func (v view) topicExercise(topic int64, difficulty string) *Ref {
	return practiseNext(slices.DeleteFunc(slices.Clone(v.exercises), func(e dbgen.ProgressExercisesRow) bool {
		return e.TopicID != topic || (difficulty != "" && e.Difficulty != difficulty)
	}))
}

// practiseNext is the first of the exercises, easiest first, that the learner's practice does not yet read secure. Once
// they have tried that one, questions they have not met show more than the same ones again, so an untried exercise no
// harder than it comes first.
func practiseNext(exercises []dbgen.ProgressExercisesRow) *Ref {
	open := slices.DeleteFunc(slices.Clone(exercises), func(e dbgen.ProgressExercisesRow) bool {
		return !e.Published || exerciseReading(e) == readingSecure
	})
	if len(open) == 0 {
		return nil
	}
	next := open[0]
	if i := slices.IndexFunc(open, func(e dbgen.ProgressExercisesRow) bool { return e.Attempts == 0 && e.Difficulty == next.Difficulty }); i >= 0 {
		next = open[i]
	}
	return &Ref{ID: next.ID, Title: next.Title}
}

// reason is why an outcome is recommended: its assessed level below Demonstrating, else a practice gap; "" if neither.
func (v view) reason(outcome int64) string {
	switch level := v.level(outcome); level {
	case levelFurtherPractice, levelDeveloping:
		return level
	case levelDemonstrating:
		return ""
	}
	for _, e := range v.exercisesOn(outcome) {
		if exerciseReading(e) == readingGap {
			return reasonPracticeGap
		}
	}
	return ""
}

// nextExercise is the exercise to practise next on the outcome.
func (v view) nextExercise(outcome int64) *Ref { return practiseNext(v.exercisesOn(outcome)) }

// nextActivity is the first activity on the topic the learner has not handed in.
func (v view) nextActivity(topic int64) *Ref {
	for _, a := range v.activities {
		if slices.Contains(a.TopicIds, topic) && !v.handedIn(a) {
			return &Ref{ID: a.ID, Title: a.Title, Kind: a.Kind}
		}
	}
	return nil
}

// skillsOf is the generic skills the learner's assessed activities build, with that evidence and what can help next.
func skillsOf(in progressInput) []Skill {
	out := []Skill{}
	for _, sk := range in.skills {
		skill := Skill{ID: sk.ID, Code: sk.Code, Name: sk.Name, Summary: sk.Summary, Evidence: []SkillEvidence{}, Next: []NextActivity{}}
		for _, a := range in.activities {
			if !slices.Contains(a.SkillIds, sk.ID) {
				continue
			}
			s, _ := subjectOf(in, a.ClassLevelID, a.SubjectID)
			x, assessed := in.assessments[a.AttemptID]
			switch {
			case a.AttemptID != 0 && assessed && x.Outcome == attemptAssessed:
				skill.Evidence = append(skill.Evidence, SkillEvidence{ActivityID: a.ID, Kind: a.Kind, Title: a.Title, SubjectKey: s.Key,
					Levels:   Levels{Demonstrating: int(x.Demonstrating), Developing: int(x.Developing), FurtherPractice: int(x.FurtherPractice)},
					Feedback: x.Feedback, By: x.Assessor, At: tsPtr(x.AssessedAt)})
			case !a.SubmittedAt.Valid && len(skill.Next) < maxNext:
				skill.Next = append(skill.Next, NextActivity{Ref: Ref{ID: a.ID, Title: a.Title, Kind: a.Kind}, SubjectKey: s.Key})
			}
		}
		if len(skill.Evidence) > 0 {
			out = append(out, skill)
		}
	}
	return out
}
