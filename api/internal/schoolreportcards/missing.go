package schoolreportcards

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// notAssessed is, for each learner of the class, the practicals and projects their school set them that fell due in the
// term and have no assessment that counts. A card names them, so a term is never certified as complete without the
// evidence it asked for. Work returned, waiting to be marked or never handed in is all still not assessed.
func notAssessed(ctx context.Context, tx pgx.Tx, class, term int64) (map[int64][]string, error) {
	rows, err := tx.Query(ctx, `
		SELECT e.student_id, a.title || ' (' || s.name || ' ' || a.kind || ')'
		FROM classes_class c
		JOIN scheduling_academicterm t ON t.id = $2
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
		JOIN learning_activities a ON a.institution_id = c.institution_id AND a.class_level_id = c.class_level_id
		  AND a.origin = 'school' AND a.kind IN ('practical', 'project') AND a.status = 'published' AND NOT a.follow_up_only
		  AND (a.due_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN t.start_date AND t.end_date
		JOIN curriculum_subject s ON s.id = a.subject_id
		WHERE c.id = $1 AND learning_activity_given(a.id, e.student_id)
		  AND NOT EXISTS (SELECT 1 FROM activity_attempts at JOIN activity_assessments x ON x.attempt_id = at.id
		                  WHERE at.activity_id = a.id AND at.learner_id = e.student_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL)
		ORDER BY e.student_id, a.due_at, a.id`, class, term)
	if err != nil {
		return nil, fmt.Errorf("the work not assessed: %w", err)
	}
	defer rows.Close()
	out := map[int64][]string{}
	for rows.Next() {
		var learner int64
		var work string
		if err := rows.Scan(&learner, &work); err != nil {
			return nil, fmt.Errorf("read work not assessed: %w", err)
		}
		out[learner] = append(out[learner], work)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("the work not assessed: %w", err)
	}
	return out, nil
}
