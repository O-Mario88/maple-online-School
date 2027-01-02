package studyrecs

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// An exercise a teacher sets for a class, a squad or chosen learners (audit F-23). Maple marks it, so trying it is what
// finishes it; the learner need not say so, and saying so without a try does nothing.

const (
	// SecureFrom and DevelopingFrom are the percentages from which practice reads secure or developing.
	SecureFrom     = int(bands.ReadyFrom)
	DevelopingFrom = int(bands.PracticeFrom)

	// purposeDiagnostic is an exercise set to show where a learner starts. It is their first try or nothing, and is
	// never evidence of what they have learned.
	purposeDiagnostic = "diagnostic"
	kindExercise      = "exercise"

	seenAlready = "Has already tried this exercise, so it can't show where they start."
	notYourSet  = "Choose one of your own classes, or a squad in it."

	// A gap is the class's own once this many have tried and at least half show it: the teaching is looked at before
	// anyone is given more to do.
	classWideMinimum = bands.ClassMinimum
)

func exerciseRef(id int64) string { return kindExercise + ":" + strconv.FormatInt(id, 10) }

// audiences is how many ways the recommendation says who it is for; it must be one.
func (in Input) audiences() int {
	n := 0
	for _, said := range []bool{len(in.Learners) > 0, in.ClassID != nil, in.SquadID != nil} {
		if said {
			n++
		}
	}
	return n
}

// withLearners is the recommendation with the learners of its class or squad today, once it is certain the teacher
// teaches it. Someone who joins later is not given it.
func (in Input) withLearners(ctx context.Context, db dbgen.DBTX, teacher int64) (Input, error) {
	var query string
	var id int64
	switch {
	case in.ClassID != nil:
		id = *in.ClassID
		query = `SELECT c.id, COALESCE(array_agg(e.student_id ORDER BY e.student_id) FILTER (WHERE e.student_id IS NOT NULL), '{}')
			FROM classes_class c LEFT JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
			WHERE c.id = $1 AND c.teacher_id = $2 GROUP BY c.id`
	case in.SquadID != nil:
		id = *in.SquadID
		query = `SELECT q.id, COALESCE(array_agg(m.user_id ORDER BY m.user_id) FILTER (WHERE m.user_id IS NOT NULL), '{}')
			FROM study_squads q JOIN classes_class c ON c.id = q.class_id AND c.teacher_id = $2
			LEFT JOIN study_squad_standing_members m ON m.squad_id = q.id
			WHERE q.id = $1 AND q.ended_at IS NULL GROUP BY q.id`
	default:
		return in, nil
	}
	err := db.QueryRow(ctx, query, id, teacher).Scan(&id, &in.Learners)
	if errors.Is(err, pgx.ErrNoRows) {
		return in, inputError(notYourSet)
	}
	if err != nil {
		return in, fmt.Errorf("who it is for: %w", err)
	}
	return in, nil
}

// seen adds the learners who have tried the exercise before, whom it can't diagnose.
func seen(ctx context.Context, db dbgen.DBTX, r resource, learners []int64, out map[int64]string) error {
	_, id, _ := splitRef(r.Ref)
	rows, err := db.Query(ctx, `SELECT DISTINCT learner_id FROM exercise_attempts WHERE exercise_id = $1 AND learner_id = ANY($2)`, id, learners)
	if err != nil {
		return fmt.Errorf("who has tried it: %w", err)
	}
	tried, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("who has tried it: %w", err)
	}
	for _, learner := range tried {
		out[learner] = seenAlready
	}
	return nil
}

// ExerciseTried marks every study that set this exercise for the learner as attempted, in the transaction that keeps
// the try, and says whether one of them was a diagnostic waiting for it.
func ExerciseTried(ctx context.Context, tx pgx.Tx, learner, exercise int64) (diagnostic bool, err error) {
	purposes, err := finishStudy(ctx, tx, learner, kindExercise, exerciseRef(exercise), "")
	return slices.Contains(purposes, purposeDiagnostic), err
}

// finishStudy marks the learner's active study of the resource as attempted, where the condition also holds, and returns
// the purposes it was set for. Its first three parameters are the learner, the kind and the reference.
func finishStudy(ctx context.Context, tx pgx.Tx, learner int64, kind, ref, condition string, more ...any) ([]string, error) {
	rows, err := tx.Query(ctx, `
		UPDATE study_recommendation_recipients rr SET updated_at = now(),
		    state = CASE WHEN rr.state IN ('reassessed', 'retained') THEN rr.state ELSE 'attempted' END,
		    own_state = CASE WHEN rr.state IN ('reassessed', 'retained') THEN 'attempted' ELSE rr.own_state END
		FROM study_recommendations r
		WHERE r.id = rr.recommendation_id AND rr.learner_id = $1 AND r.resource_kind = $2 AND r.resource_ref = $3
		  AND r.status = 'active' AND rr.state NOT IN ('attempted', 'removed') AND rr.own_state <> 'attempted' `+condition+`
		RETURNING r.purpose`, append([]any{learner, kind, ref}, more...)...)
	if err != nil {
		return nil, fmt.Errorf("study the work finishes: %w", err)
	}
	purposes, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("study the work finishes: %w", err)
	}
	return purposes, nil
}

// exerciseTries is how a learner did on a set exercise since it was set. The first try is theirs alone; the later ones
// were made with the answers seen. A percentage is null until the learner has checked their written answers.
type exerciseTries struct {
	Tries        int  `json:"tries"`
	FirstPercent *int `json:"first_percent"`
	BestPercent  *int `json:"best_percent"`
}

func (s *Store) triesOf(ctx context.Context, rec int64) (map[int64]exerciseTries, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT x.learner_id, count(*)::int,
		       (array_agg(CASE WHEN x.checked THEN round(x.score * 100.0 / x.max_score)::int END ORDER BY x.id))[1],
		       max(round(x.score * 100.0 / x.max_score)::int) FILTER (WHERE x.checked)
		FROM study_recommendations r
		JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		JOIN exercise_attempts x ON x.learner_id = rr.learner_id AND 'exercise:' || x.exercise_id = r.resource_ref AND x.submitted_at >= r.created_at
		WHERE r.id = $1 GROUP BY x.learner_id`, rec)
	if err != nil {
		return nil, fmt.Errorf("tries at the exercise: %w", err)
	}
	defer rows.Close()
	out := map[int64]exerciseTries{}
	for rows.Next() {
		var learner int64
		var t exerciseTries
		if err := rows.Scan(&learner, &t.Tries, &t.FirstPercent, &t.BestPercent); err != nil {
			return nil, fmt.Errorf("tries at the exercise: %w", err)
		}
		out[learner] = t
	}
	return out, rows.Err()
}

// outcomeReading is how the learners' first tries went on one outcome of a set exercise.
type outcomeReading struct {
	OutcomeID  int64  `json:"outcome_id"`
	Outcome    string `json:"outcome"`
	Tried      int    `json:"tried"`
	Secure     int    `json:"secure"`
	Developing int    `json:"developing"`
	Gap        int    `json:"gap"`
	ClassWide  bool   `json:"class_wide"`
}

func (s *Store) readByOutcome(ctx context.Context, rec int64) ([]outcomeReading, error) {
	rows, err := s.pool.Query(ctx, `
		WITH first AS (
		    SELECT DISTINCT ON (x.learner_id) x.id, x.checked FROM study_recommendations r
		    JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		    JOIN exercise_attempts x ON x.learner_id = rr.learner_id AND 'exercise:' || x.exercise_id = r.resource_ref AND x.submitted_at >= r.created_at
		    WHERE r.id = $1 ORDER BY x.learner_id, x.id)
		SELECT o.outcome_id, c.description, count(*)::int,
		       (count(*) FILTER (WHERE o.marks * 100 >= $2 * o.max_marks))::int,
		       (count(*) FILTER (WHERE o.marks * 100 >= $3 * o.max_marks AND o.marks * 100 < $2 * o.max_marks))::int,
		       (count(*) FILTER (WHERE o.marks * 100 < $3 * o.max_marks))::int
		FROM first JOIN exercise_attempt_outcomes o ON o.attempt_id = first.id
		JOIN curriculum_topiccompetency c ON c.id = o.outcome_id
		WHERE first.checked GROUP BY o.outcome_id, c.description ORDER BY o.outcome_id`, rec, SecureFrom, DevelopingFrom)
	if err != nil {
		return nil, fmt.Errorf("the exercise by outcome: %w", err)
	}
	defer rows.Close()
	out := []outcomeReading{}
	for rows.Next() {
		var o outcomeReading
		if err := rows.Scan(&o.OutcomeID, &o.Outcome, &o.Tried, &o.Secure, &o.Developing, &o.Gap); err != nil {
			return nil, fmt.Errorf("the exercise by outcome: %w", err)
		}
		o.ClassWide = o.Tried >= classWideMinimum && o.Gap*2 >= o.Tried
		out = append(out, o)
	}
	return out, rows.Err()
}
