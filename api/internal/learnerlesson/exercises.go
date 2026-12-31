package learnerlesson

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// maxTopicExercises is how many of its sub-topic's exercises a lesson shows when the teacher placed none after it.
const maxTopicExercises = 3

// exercises are what the learner does after the lesson: the exercises its teacher placed there, or, while there are none,
// a few from the end of its sub-topic, those not tried yet first and the easiest first. An exercise opens in a subject of
// the learner's, so a class that isn't on a subject shows none.
func (h *Handler) exercises(ctx context.Context, learner int64, row *lessonRow, p *Page) error {
	rows, err := h.pool.Query(ctx, `
		WITH class AS (
			SELECT c.id, c.institution_id, c.class_level_id, o.subject_id
			FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id WHERE c.id = $3
		), offered AS (
			SELECT e.*, COALESCE(e.lesson_id = $2, false) AS placed
			FROM exercises e JOIN class ON class.class_level_id = e.class_level_id AND class.subject_id = e.subject_id
			WHERE e.status = 'published' AND (e.origin = 'maple' OR e.institution_id = class.institution_id)
			  AND (e.lesson_id = $2 OR (e.lesson_id IS NULL AND e.topic_id = $4))
		), mine AS (
			SELECT o.id, count(a.id) AS attempts, max(round(a.score * 100.0 / a.max_score)) FILTER (WHERE a.checked)::int AS best
			FROM offered o LEFT JOIN exercise_attempts a ON a.exercise_id = o.id AND a.learner_id = $1 GROUP BY o.id
		)
		SELECT o.id, o.title, 'class-' || $3::bigint, o.difficulty,
		       (SELECT count(*) FROM exercise_questions q WHERE q.exercise_id = o.id), m.attempts, m.best, o.placed
		FROM offered o JOIN mine m ON m.id = o.id
		WHERE o.placed OR NOT EXISTS (SELECT 1 FROM offered x WHERE x.placed)
		ORDER BY (NOT o.placed AND m.attempts > 0), array_position(ARRAY['foundation', 'standard', 'advanced'], o.difficulty), o.id`,
		learner, p.ID, row.class, row.topic)
	if err != nil {
		return fmt.Errorf("read the lesson's exercises: %w", err)
	}
	if p.Exercises, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Exercise]); err != nil {
		return fmt.Errorf("read the lesson's exercises: %w", err)
	}
	if len(p.Exercises) > maxTopicExercises && !p.Exercises[0].Placed {
		p.Exercises = p.Exercises[:maxTopicExercises]
	}
	return nil
}

// exercised is whether the learner did the lesson's exercises: every one the teacher placed after it, or any one of its
// sub-topic's.
func exercised(list []Exercise) bool {
	placed := len(list) > 0 && list[0].Placed
	for _, e := range list {
		tried := e.Attempts > 0
		if placed && !tried {
			return false
		}
		if !placed && tried {
			return true
		}
	}
	return placed
}
