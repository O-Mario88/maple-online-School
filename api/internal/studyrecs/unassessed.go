package studyrecs

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// mostNotAssessed keeps the note short: the topics taught most lately.
const mostNotAssessed = 3

// NotAssessed is a topic the learner was taught that no work has been set on, so nothing is known of it.
type NotAssessed struct {
	Subject string `json:"subject"`
	Topic   string `json:"topic"`
}

// notAssessed is the topics taught in the learner's classes that they have no set work on, nor any work of their own. A
// topic is taught once a lesson on it has been held, or its teacher has reflected on a week of their scheme of work on it,
// as a school's delivery report reads it. Work is an assignment on the topic or on one of its outcomes, one of the school's activities, an exercise tried
// or a past paper's question answered.
func (s *Store) notAssessed(ctx context.Context, learner int64) ([]NotAssessed, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT sub.name, t.name FROM (
		    SELECT d.topic_id, max(d.at) AS taught, array_agg(DISTINCT c.institution_id) AS schools
		    FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		    CROSS JOIN LATERAL (
		        SELECT l.topic_id, l.scheduled_at AS at FROM lessons_lesson l WHERE l.parent_class_id = c.id AND l.scheduled_at <= now()
		        UNION ALL
		        SELECT w.topic_id, p.updated_at FROM schemes_of_work p JOIN scheme_entries w ON w.scheme_id = p.id AND w.reflection <> ''
		        WHERE p.institution_id = c.institution_id AND p.author_id = c.teacher_id AND p.class_level_id = c.class_level_id AND p.subject_id = i.subject_id
		    ) d
		    WHERE e.student_id = $1 AND e.status = 'active' AND d.topic_id IS NOT NULL GROUP BY d.topic_id
		) x JOIN curriculum_topic t ON t.id = x.topic_id JOIN curriculum_subject sub ON sub.id = t.subject_id
		WHERE NOT EXISTS (SELECT 1 FROM learner_work(ARRAY[$1]::bigint[]) w JOIN assessments_assessment a ON a.id = w.assessment_id AND a.is_published AND a.withdrawn_at IS NULL
		                  WHERE a.topic_id = t.id OR EXISTS (SELECT 1 FROM assessment_rubric_lines r JOIN curriculum_topiccompetency o ON o.id = r.competency_id WHERE r.assessment_id = a.id AND o.topic_id = t.id))
		  AND NOT EXISTS (SELECT 1 FROM learning_activities a JOIN learning_activity_topics lt ON lt.activity_id = a.id
		                  WHERE lt.topic_id = t.id AND a.status = 'published' AND a.institution_id = ANY(x.schools))
		  AND NOT EXISTS (SELECT 1 FROM activity_attempts p JOIN learning_activity_topics lt ON lt.activity_id = p.activity_id WHERE p.learner_id = $1 AND lt.topic_id = t.id)
		  AND NOT EXISTS (SELECT 1 FROM competency_evidence v JOIN curriculum_topiccompetency o ON o.id = v.competency_id WHERE v.learner_id = $1 AND o.topic_id = t.id AND v.superseded_at IS NULL)
		  AND NOT EXISTS (SELECT 1 FROM exercise_attempts p JOIN exercises q ON q.id = p.exercise_id WHERE p.learner_id = $1 AND q.topic_id = t.id)
		  AND NOT EXISTS (SELECT 1 FROM practice_attempts p JOIN practice_questions q ON q.paper_id = p.paper_id WHERE p.user_id = $1 AND p.completed AND q.topic_id = t.id)
		ORDER BY x.taught DESC, t.id LIMIT $2`, learner, mostNotAssessed)
	if err != nil {
		return nil, fmt.Errorf("topics not assessed: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[NotAssessed])
	if err != nil {
		return nil, fmt.Errorf("topics not assessed: %w", err)
	}
	return out, nil
}
