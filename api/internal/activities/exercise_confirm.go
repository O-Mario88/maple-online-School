package activities

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// OutcomesInput is what a person confirms an exercise and its questions practise. A question's null outcome is the
// exercise's own.
type OutcomesInput struct {
	OutcomeID int64             `json:"outcome_id"`
	Questions []QuestionOutcome `json:"questions"`
}

// QuestionOutcome is the outcome one question practises.
type QuestionOutcome struct {
	ID        int64  `json:"id"`
	OutcomeID *int64 `json:"outcome_id"`
}

// confirmOutcomes keeps what each question of an exercise practises, as a person who read them says. It changes no
// question and no score, so it is allowed after learners have tried the exercise; their tries are then read by it.
func (s *store) confirmOutcomes(ctx context.Context, user identity.User, id int64, in OutcomesInput) (Exercise, error) {
	var out Exercise
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if _, err := lockManagedExercise(ctx, q, user, id); err != nil {
			return err
		}
		was, err := loadExercise(ctx, q, id)
		if err != nil {
			return err
		}
		next, err := withOutcomes(was, in)
		if err != nil {
			return err
		}
		named := outcomesOf(ExerciseInput{OutcomeID: next.OutcomeID, Questions: inputsOf(next.Questions)})
		n, err := q.CountActivityCompetenciesFit(ctx, dbgen.CountActivityCompetenciesFitParams{Ids: named, TopicIds: []int64{was.TopicID}})
		if err != nil || n != int64(len(named)) {
			return orBad(err, "Choose learning outcomes of the exercise's topic.")
		}
		if err := keepOutcomes(ctx, tx, user.ID, was, next); err != nil {
			return err
		}
		if err := rereadTries(ctx, tx, next); err != nil {
			return err
		}
		out, err = loadExercise(ctx, q, id)
		return err
	})
	return out, err
}

// withOutcomes is the exercise with the outcomes confirmed, each of its questions named once.
func withOutcomes(ex Exercise, in OutcomesInput) (Exercise, error) {
	if in.OutcomeID <= 0 {
		return ex, bad("Choose the learning outcome the exercise practises.")
	}
	said := make(map[int64]*int64, len(in.Questions))
	for _, x := range in.Questions {
		own := x.OutcomeID
		if own != nil && *own == in.OutcomeID {
			own = nil
		}
		said[x.ID] = own
	}
	qs := make([]ExerciseQuestion, len(ex.Questions))
	for i, x := range ex.Questions {
		outcome, ok := said[x.ID]
		if !ok {
			return ex, bad("The exercise has changed since you opened it. Open it again.")
		}
		x.OutcomeID = outcome
		qs[i] = x
	}
	if len(in.Questions) != len(qs) {
		return ex, bad("The exercise has changed since you opened it. Open it again.")
	}
	ex.OutcomeID, ex.Questions = &in.OutcomeID, qs
	return ex, nil
}

func inputsOf(qs []ExerciseQuestion) []QuestionInput {
	out := make([]QuestionInput, len(qs))
	for i, x := range qs {
		out[i] = x.QuestionInput
	}
	return out
}

// outcomesNamed is an exercise's outcomes as the review's history keeps them.
func outcomesNamed(ex Exercise) OutcomesInput {
	out := OutcomesInput{Questions: make([]QuestionOutcome, len(ex.Questions))}
	if ex.OutcomeID != nil {
		out.OutcomeID = *ex.OutcomeID
	}
	for i, x := range ex.Questions {
		out.Questions[i] = QuestionOutcome{ID: x.ID, OutcomeID: x.OutcomeID}
	}
	return out
}

func keepOutcomes(ctx context.Context, tx pgx.Tx, by int64, was, next Exercise) error {
	if _, err := tx.Exec(ctx, `UPDATE exercises SET outcome_id = $2, outcomes_checked_by = $3, outcomes_checked_at = now() WHERE id = $1`, next.ID, *next.OutcomeID, by); err != nil {
		return fmt.Errorf("confirm the exercise's outcome: %w", err)
	}
	for _, x := range next.Questions {
		if _, err := tx.Exec(ctx, `UPDATE exercise_questions SET outcome_id = $2 WHERE id = $1`, x.ID, x.OutcomeID); err != nil {
			return fmt.Errorf("confirm a question's outcome: %w", err)
		}
	}
	detail, err := json.Marshal(map[string]OutcomesInput{"before": outcomesNamed(was), "after": outcomesNamed(next)})
	if err != nil {
		return fmt.Errorf("the outcomes confirmed: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO resource_alignment_events (resource_kind, resource_ref, action, detail, actor_id) VALUES ('exercises', $1::text, 'outcomes', $2, $3)`,
		key(next.ID), detail, by); err != nil {
		return fmt.Errorf("keep who confirmed the outcomes: %w", err)
	}
	return nil
}

// rereadTries shares the marks of every try among the outcomes as they now stand, and has each learner's mastery worked
// out again from them.
func rereadTries(ctx context.Context, tx pgx.Tx, ex Exercise) error {
	q := dbgen.New(tx)
	rows, err := tx.Query(ctx, `SELECT id, learner_id, results, self_checks FROM exercise_attempts WHERE exercise_id = $1 ORDER BY id FOR UPDATE`, ex.ID)
	if err != nil {
		return fmt.Errorf("the exercise's tries: %w", err)
	}
	type try struct {
		id, learner int64
		results     []Result
		checks      map[string]string
	}
	tries, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (try, error) {
		var t try
		return t, row.Scan(&t.id, &t.learner, &t.results, &t.checks)
	})
	if err != nil {
		return fmt.Errorf("the exercise's tries: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM exercise_attempt_outcomes WHERE attempt_id IN (SELECT id FROM exercise_attempts WHERE exercise_id = $1)`, ex.ID); err != nil {
		return fmt.Errorf("the tries' marks by outcome: %w", err)
	}
	told := map[int64]bool{}
	for _, t := range tries {
		if err := saveOutcomeMarks(ctx, q, t.id, marksByOutcome(ex.Questions, t.results, t.checks, ex.OutcomeID)); err != nil {
			return err
		}
		if told[t.learner] {
			continue
		}
		told[t.learner] = true
		if err := masteryqueue.Changed(ctx, tx, t.learner); err != nil {
			return err
		}
	}
	return nil
}
