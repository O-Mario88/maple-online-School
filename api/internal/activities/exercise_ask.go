package activities

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What a learner is asked about one question after a try.
const (
	AskCorrect = "correct" // what went wrong in a wrong answer
	AskExplain = "explain" // why a right answer is right

	// askEvery keeps practice quick: the first try asks, then every third.
	askEvery = 3
	// askFrom is the fewest questions an exercise has before it asks anything more.
	askFrom    = 3
	maxThought = 1000
)

// ExerciseAsk is the one question a try asks the learner to think again about; the zero value asks nothing.
type ExerciseAsk struct {
	Question int64  `json:"question"`
	Kind     string `json:"kind"`
}

// AskAfter chooses what the learner's nth try asks: the wrong answer worth the most marks to correct, or with none
// wrong the right answer worth the most to explain. A written answer is compared with its model answer instead.
func AskAfter(results []Result, attempt int64) ExerciseAsk {
	if len(results) < askFrom || attempt%askEvery != 1 {
		return ExerciseAsk{}
	}
	wrong, right, most, mostRight := ExerciseAsk{}, ExerciseAsk{}, 0, 0
	for _, r := range results {
		switch {
		case r.Correct == nil:
		case !*r.Correct && r.Max > most:
			wrong, most = ExerciseAsk{Question: r.Question, Kind: AskCorrect}, r.Max
		case *r.Correct && r.Max > mostRight:
			right, mostRight = ExerciseAsk{Question: r.Question, Kind: AskExplain}, r.Max
		}
	}
	if wrong.Kind != "" {
		return wrong
	}
	return right
}

// saveThought keeps what the learner wrote about the question their latest try asked about. The score stays.
func (s *store) saveThought(ctx context.Context, p Place, id int64, thought string) (ExercisePractice, error) {
	thought = strings.TrimSpace(thought)
	if tooLong(thought, maxThought) {
		return ExercisePractice{}, bad("Keep your answer under %d characters.", maxThought)
	}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := s.mayPractise(ctx, q, p, id); err != nil {
			return err
		}
		row, err := q.LockLatestExerciseAttempt(ctx, dbgen.LockLatestExerciseAttemptParams{ExerciseID: id, LearnerID: p.Learner})
		if errors.Is(err, pgx.ErrNoRows) {
			return bad("Check your work first.")
		}
		if err != nil {
			return fmt.Errorf("lock attempt: %w", err)
		}
		if !row.AskQuestion.Valid {
			return bad("This try doesn't ask for anything more.")
		}
		if err := q.SaveExerciseThought(ctx, dbgen.SaveExerciseThoughtParams{ID: row.ID, Thought: thought}); err != nil {
			return fmt.Errorf("save the thought: %w", err)
		}
		return nil
	})
	if err != nil {
		return ExercisePractice{}, err
	}
	return practiceView(ctx, dbgen.New(s.pool), p, id)
}
