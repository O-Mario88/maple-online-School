package subjects

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/laterchecks"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	// maxSlipped is how many topics that slipped are put back at once, so one bad week isn't a wall of work.
	maxSlipped      = 2
	questionMinutes = 2
	checkMinutes    = 5
)

// withLaterChecks adds what the learner showed before and is to show again: one topic at most, as an exercise Maple
// marks, and the topics that slipped, which come back until they are shown. A topic with no exercise can't be checked
// here, so it is left to its teacher.
func (h *Handler) withLaterChecks(ctx context.Context, learner int64, views []view, steps []nextsteps.Step) ([]nextsteps.Step, error) {
	topics := []int64{}
	for _, v := range views {
		for _, t := range v.s.topics {
			if v.checkExercise(t.ID) != nil {
				topics = append(topics, t.ID)
			}
		}
	}
	if len(topics) == 0 {
		return steps, nil
	}
	schedule, err := laterchecks.For(ctx, h.pool, learner)
	if err != nil {
		return nil, err
	}
	work, err := laterchecks.WorkOn(ctx, h.pool, learner, topics)
	if err != nil {
		return nil, err
	}
	check, slipped := laterchecks.Today(schedule.Standings(work), laterchecks.DayOf(schoolday.Now()))
	if check == nil && len(slipped) == 0 {
		return steps, nil
	}
	again, back := []nextsteps.Step{}, []nextsteps.Step{}
	for _, v := range views {
		for _, t := range v.s.topics {
			if check != nil && check.Topic == t.ID && len(again) == 0 {
				again = append(again, v.showAgain(t, *check))
			}
		}
	}
	for _, s := range slipped {
		for _, v := range views {
			i := slices.IndexFunc(v.s.topics, func(t Topic) bool { return t.ID == s.Topic })
			known := slices.ContainsFunc(steps, func(x nextsteps.Step) bool { return x.TopicID == s.Topic && x.Purpose != nextsteps.Challenge })
			if i < 0 || known || len(back) == maxSlipped || slices.ContainsFunc(back, func(x nextsteps.Step) bool { return x.TopicID == s.Topic }) {
				continue
			}
			back = append(back, v.lookAgain(v.s.topics[i], s))
		}
	}
	// Harder work on a topic waits while the topic itself is to be shown or looked at again.
	steps = slices.DeleteFunc(slices.Clone(steps), func(x nextsteps.Step) bool {
		return x.Purpose == nextsteps.Challenge && slices.ContainsFunc(append(slices.Clone(again), back...), func(y nextsteps.Step) bool { return y.TopicID == x.TopicID })
	})
	return append(append(steps, back...), again...), nil
}

// checkExercise is what a topic is shown again with: one the learner hasn't met, or the one they met longest ago.
func (v view) checkExercise(topic int64) *dbgen.ProgressExercisesRow {
	var out *dbgen.ProgressExercisesRow
	for i, e := range v.exercises {
		if e.TopicID != topic || !e.Published {
			continue
		}
		if out == nil || cmp.Compare(triedAt(e), triedAt(*out)) < 0 {
			out = &v.exercises[i]
		}
	}
	return out
}

func triedAt(e dbgen.ProgressExercisesRow) int64 {
	if !e.TriedAt.Valid {
		return 0
	}
	return e.TriedAt.Time.Unix()
}

func (v view) exerciseStep(t Topic, e dbgen.ProgressExercisesRow) nextsteps.Step {
	s := Recommendation{SubjectKey: v.s.Key, SubjectName: v.s.Name, TopicID: t.ID, TopicName: t.Name, Exercise: &Ref{ID: e.ID, Title: e.Title}}.step(0)
	if v.s.Subject.Subject != nil {
		s.SubjectID = *v.s.Subject.Subject
	}
	s.Minutes = max(checkMinutes, int(e.Questions)*questionMinutes)
	if e.Attempts > 0 {
		// It opens on the questions, not on the answers given before.
		s.Link += "&again=1"
	}
	return s
}

func (v view) showAgain(t Topic, at laterchecks.Standing) nextsteps.Step {
	e := *v.checkExercise(t.ID)
	s := v.exerciseStep(t, e)
	s.Reason, s.Purpose, s.Title = "show_again", nextsteps.Retention, "Show it again: "+t.Name
	s.Why = fmt.Sprintf("Last shown on %s. %s to see that it has stayed.", dayWords(at.Last), questionWords(int(e.Questions)))
	return s
}

func (v view) lookAgain(t Topic, at laterchecks.Standing) nextsteps.Step {
	s := v.exerciseStep(t, *v.checkExercise(t.ID))
	s.Reason, s.Purpose, s.Title = "slipped", nextsteps.Support, "Look at it again: "+t.Name
	s.Why = fmt.Sprintf("Shown on %s, but not when it came back on %s.", dayWords(at.Last), dayWords(at.Missed))
	return s
}

func dayWords(d laterchecks.Day) string {
	t, err := time.Parse(time.DateOnly, d.String())
	if err != nil {
		return d.String()
	}
	return t.Format("2 January")
}

func questionWords(n int) string {
	if n == 1 {
		return "One question"
	}
	return fmt.Sprintf("%d questions", n)
}
