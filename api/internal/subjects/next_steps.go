package subjects

import (
	"context"
	"fmt"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
)

const (
	// maxStepsPerSubject keeps the list to what a learner can act on; the rest follow as these are done.
	maxStepsPerSubject = 3
	exerciseMinutes    = 15
	activityMinutes    = 40
	topicMinutes       = 20
	// maxStarters is how much practice a low subject starts with when nothing says which part of it needs work.
	maxStarters   = 2
	reasonLowMark = "low_mark"
)

// whySuggested says what in the learner's record shows the need, in words that read the same to the learner, their
// parent and their teacher.
var whySuggested = map[string]string{
	levelFurtherPractice:     "Marked work shows this needs more practice.",
	levelDeveloping:          "Marked work shows this is still developing.",
	reasonPracticeGap:        "Practice on this shows a gap.",
	reasonMarkedBelow:        "The last assignment on this lost marks.",
	reasonPracticeDeveloping: "Practice on this is part of the way there.",
	reasonGoFurther:          "Marked work shows this well. This is harder work on it.",
	reasonMoveOn:             "The work so far is shown well, and this topic has not been started.",
}

// NextSteps is what the learner should do next, as v may see it: the one list their plan, Progress and Skill Tree show.
func (h *Handler) NextSteps(ctx context.Context, v learnerview.View) ([]nextsteps.Step, error) {
	return h.steps(ctx, v, nextsteps.Ask{}, h.withLaterChecks)
}

// add puts more steps on a learner's list from the same views of their work.
type add func(ctx context.Context, learner int64, views []view, steps []nextsteps.Step) ([]nextsteps.Step, error)

// StepsToLift is the same list with somewhere to start in each subject whose mark for the year is too low, when nothing
// marked says which part of it needs work; of the class they have moved up from, when it is that year's study.
func (h *Handler) StepsToLift(ctx context.Context, v learnerview.View, ask nextsteps.Ask) ([]nextsteps.Step, error) {
	return h.steps(ctx, v, ask, func(_ context.Context, _ int64, _ []view, steps []nextsteps.Step) ([]nextsteps.Step, error) {
		return steps, nil
	})
}

func (h *Handler) steps(ctx context.Context, v learnerview.View, ask nextsteps.Ask, more add) ([]nextsteps.Step, error) {
	lib, viewer, err := h.build(ctx, v.Learner, false)
	if err != nil {
		return nil, fmt.Errorf("next steps: %w", err)
	}
	subjects := readable(v, lib.Subjects)
	if ask.LastClass {
		if subjects, err = h.lastSubjects(ctx, v.Learner.ID); err != nil {
			return nil, fmt.Errorf("next steps: %w", err)
		}
	}
	in, err := h.gather(ctx, v.Learner, viewer, subjects, false)
	if err != nil {
		return nil, fmt.Errorf("next steps: %w", err)
	}
	evidence := evidenceByOutcome(in.evidence)
	views := make([]view, len(in.subjects))
	for i, s := range in.subjects {
		views[i] = viewOf(in, s, evidence)
	}
	steps := stepsOf(views, recommendationsOf(views, in.study))
	if steps, err = more(ctx, v.Learner.ID, views, steps); err != nil {
		return nil, fmt.Errorf("next steps: %w", err)
	}
	return append(steps, startersOf(views, ask.Low, steps)...), nil
}

// startersOf is practice not yet secure, in the curriculum's order, for each low subject that no step is about; the
// subject's own page where it has none. Harder work on what is already shown doesn't count as being about it.
func startersOf(views []view, low []int64, steps []nextsteps.Step) []nextsteps.Step {
	out := []nextsteps.Step{}
	for _, v := range views {
		id := v.s.Subject.Subject
		if id == nil || !slices.Contains(low, *id) || slices.ContainsFunc(steps, func(s nextsteps.Step) bool {
			return s.SubjectKey == v.s.Key && !isStretch(s.Reason)
		}) {
			continue
		}
		why := fmt.Sprintf("The year's mark in %s holds the average down.", v.s.Name)
		found := 0
		for _, t := range v.s.topics {
			exercise := v.topicExercise(t.ID, "")
			if exercise == nil || found == maxStarters {
				continue
			}
			found++
			step := Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: t.ID, TopicName: t.Name, Reason: reasonLowMark, Exercise: exercise}.step(*id)
			step.Why = why
			out = append(out, step)
		}
		if found == 0 {
			out = append(out, nextsteps.Step{SubjectKey: v.s.Key, SubjectID: *id, Subject: v.s.Name, Topic: v.s.Name, Reason: reasonLowMark, Why: why,
				Kind: "topic", Title: "Revise " + v.s.Name, Link: "/learn/subjects/" + v.s.Key, Minutes: topicMinutes})
		}
	}
	return out
}

// stepsOf is the recommendations as steps, in their order, at most a few of each subject. Outcomes whose step opens the
// same page make one step, on the first of them.
func stepsOf(views []view, recs []Recommendation) []nextsteps.Step {
	subject := map[string]int64{}
	for _, v := range views {
		if v.s.Subject.Subject != nil {
			subject[v.s.Key] = *v.s.Subject.Subject
		}
	}
	taken := map[string]int{}
	opened := map[string]bool{}
	out := []nextsteps.Step{}
	for _, r := range recs {
		if taken[r.SubjectKey] == maxStepsPerSubject {
			continue
		}
		step := r.step(subject[r.SubjectKey])
		if opened[step.Link] && !step.Set {
			continue
		}
		taken[r.SubjectKey]++
		opened[step.Link] = true
		out = append(out, step)
	}
	return out
}

func (r Recommendation) step(subject int64) nextsteps.Step {
	s := nextsteps.Step{SubjectKey: r.SubjectKey, SubjectID: subject, Subject: r.SubjectName, TopicID: r.TopicID, Topic: r.TopicName,
		Reason: r.Reason, Why: whySuggested[r.Reason], Purpose: nextsteps.Support}
	if isStretch(r.Reason) {
		s.Purpose = nextsteps.Challenge
	}
	if r.Outcome != nil {
		s.OutcomeID, s.Outcome = r.Outcome.ID, r.Outcome.Description
	}
	switch {
	case r.Study != nil:
		s.Set, s.Why, s.Kind, s.Title, s.Link, s.Minutes = true, r.Study.Why, r.Study.Kind, r.Study.Title, r.Study.Link, r.Study.Minutes
		if s.Link == "" {
			// It no longer opens; the plan says what the teacher gave in its place.
			s.Link = "/learn/plan"
		}
	case r.Exercise != nil:
		s.Kind, s.Title, s.Minutes = "exercise", "Practise: "+r.Exercise.Title, exerciseMinutes
		s.Link = fmt.Sprintf("/learn/subjects/%s?tab=exercises&exercise=%d", r.SubjectKey, r.Exercise.ID)
		s.Ref = fmt.Sprintf("exercise:%d", r.Exercise.ID)
	case r.Activity != nil:
		s.Kind, s.Title, s.Minutes = r.Activity.Kind, "Try: "+r.Activity.Title, activityMinutes
		s.Link, s.Ref = r.activityLink(), fmt.Sprintf("activity:%d", r.Activity.ID)
	default:
		verb := "Revisit "
		if r.Reason == reasonMoveOn {
			verb = "Start "
		}
		s.Kind, s.Title, s.Minutes = "topic", verb+r.TopicName, topicMinutes
		s.Link = fmt.Sprintf("/learn/subjects/%s?tab=topics&topic=%d", r.SubjectKey, r.TopicID)
	}
	return s
}

// isStretch is whether the reason takes a learner who is doing well further, and so asks for no help with anything.
func isStretch(reason string) bool { return reason == reasonGoFurther || reason == reasonMoveOn }

func (r Recommendation) activityLink() string {
	return learnerlink.Work{Kind: r.Activity.Kind, Subject: r.SubjectKey, Activity: r.Activity.ID}.Link()
}
