package activities

import (
	"context"
	"fmt"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// An exercise practises one outcome, and any of its questions may practise another of the same topic. A try is then
// read by outcome, so a learner who misses one kind of question is not told they are behind on everything.

// outcomesOf are the outcomes an exercise and its questions name, each once.
func outcomesOf(in ExerciseInput) []int64 {
	out := []int64{}
	add := func(id *int64) {
		if id != nil && !slices.Contains(out, *id) {
			out = append(out, *id)
		}
	}
	add(in.OutcomeID)
	for _, q := range in.Questions {
		add(q.OutcomeID)
	}
	return out
}

// outcomeMarks is a try's marks on one outcome.
type outcomeMarks struct {
	outcome    int64
	marks, max int
}

// marksByOutcome shares a try's marks among the outcomes its questions practise, own being the exercise's. A question
// on no outcome is left out.
func marksByOutcome(qs []ExerciseQuestion, results []Result, checks map[string]string, own *int64) []outcomeMarks {
	out := []outcomeMarks{}
	for i, q := range qs {
		outcome := q.OutcomeID
		if outcome == nil {
			outcome = own
		}
		if outcome == nil {
			continue
		}
		at := slices.IndexFunc(out, func(m outcomeMarks) bool { return m.outcome == *outcome })
		if at < 0 {
			at, out = len(out), append(out, outcomeMarks{outcome: *outcome})
		}
		out[at].max += q.Marks
		switch {
		case isWritten(q.Type):
			out[at].marks += checkMarks(checks[key(q.ID)], q.Marks)
		case i < len(results):
			out[at].marks += results[i].Marks
		}
	}
	return out
}

func saveOutcomeMarks(ctx context.Context, q *dbgen.Queries, attempt int64, marks []outcomeMarks) error {
	for _, m := range marks {
		if err := q.SaveExerciseAttemptOutcome(ctx, dbgen.SaveExerciseAttemptOutcomeParams{AttemptID: attempt, OutcomeID: m.outcome,
			Marks: int16(m.marks), MaxMarks: int16(m.max)}); err != nil {
			return fmt.Errorf("marks on an outcome: %w", err)
		}
	}
	return nil
}
