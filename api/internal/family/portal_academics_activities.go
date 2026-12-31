package family

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// childWork is everything the child's Academics page counts as their work: assignments and tests, and the activities,
// projects and practicals set for them, and required reading with a day to finish it by. An activity goes by minus its
// number, so it never reads as an assignment's, and a reading by its place beyond every activity's.
func (s *PostgresStore) childWork(ctx context.Context, learner int64) ([]learnerwork.Work, map[int64]workNotes, error) {
	work, err := learnerwork.ForLearner(ctx, s.pool, learner)
	if err != nil {
		return nil, nil, err
	}
	notes, err := s.notesOn(ctx, learner, work)
	if err != nil {
		return nil, nil, err
	}
	marked, err := s.markedActivities(ctx, learner, notes)
	if err != nil {
		return nil, nil, err
	}
	due, err := s.dueActivities(ctx, learner, notes)
	if err != nil {
		return nil, nil, err
	}
	reading, err := learnerwork.Reading(ctx, s.pool, learner)
	if err != nil {
		return nil, nil, err
	}
	return append(append(append(work, marked...), due...), numbered(reading)...), notes, nil
}

// firstReading is beyond any activity's number.
const firstReading = -(int64(1) << 40)

// numbered gives each required reading, which has no number of its own, one that no other work in the list has.
func numbered(reading []learnerwork.Work) []learnerwork.Work {
	out := make([]learnerwork.Work, 0, len(reading))
	for i, w := range reading {
		w.ID = firstReading - int64(i)
		out = append(out, w)
	}
	return out
}

// markedActivities is the child's assessed activities that carry marks, as they stand after any correction. One
// assessed by level alone has no percentage to show, and a follow-up check is a separate record, so neither is here.
func (s *PostgresStore) markedActivities(ctx context.Context, learner int64, notes map[int64]workNotes) ([]learnerwork.Work, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT -a.id, a.title, a.kind, sb.name, NULLIF(topic.name, ''), m.got::float8, m.out_of::float8, first.at, at.submitted_at,
		       COALESCE(u.full_name, ''), x.feedback
		  FROM activity_attempts at
		  JOIN learning_activities a ON a.id = at.activity_id AND NOT a.follow_up_only
		  JOIN curriculum_subject sb ON sb.id = a.subject_id
		  JOIN activity_assessments x ON x.attempt_id = at.id AND x.superseded_at IS NULL AND x.outcome = 'assessed'
		  JOIN LATERAL (SELECT sum(c.marks) AS got, sum(r.max_marks) AS out_of FROM activity_assessment_criteria c
		                  JOIN assessment_rubric_criteria r ON r.id = c.criterion_id
		                 WHERE c.assessment_id = x.id AND c.marks IS NOT NULL AND r.max_marks > 0) m ON m.out_of > 0
		  JOIN LATERAL (SELECT min(y.assessed_at) AS at FROM activity_assessments y WHERE y.attempt_id = at.id AND y.outcome = 'assessed') first ON true
		  LEFT JOIN accounts_user u ON u.id = x.assessor_id
		  LEFT JOIN LATERAL (SELECT t.name FROM learning_activity_topics o JOIN curriculum_topic t ON t.id = o.topic_id
		                      WHERE o.activity_id = a.id ORDER BY t."order", t.id LIMIT 1) topic ON true
		 WHERE at.learner_id = $1 AND at.status = 'assessed'`, learner)
	if err != nil {
		return nil, fmt.Errorf("load the child's marked activities: %w", err)
	}
	defer rows.Close()
	out := []learnerwork.Work{}
	for rows.Next() {
		w := learnerwork.Work{State: "graded"}
		var n workNotes
		if err := rows.Scan(&w.ID, &w.Title, &w.Kind, &w.Subject, &w.Topic, &w.Score, &w.MaxScore, &w.MarkedAt, &w.SubmittedAt, &n.teacher, &n.comment); err != nil {
			return nil, fmt.Errorf("read a marked activity: %w", err)
		}
		notes[w.ID] = n
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read the child's marked activities: %w", err)
	}
	return out, nil
}

// dueActivities is the activities set for the child with a due time ahead that they haven't handed in. One set for a
// whole level is theirs in a class of that level and subject at the school that set it.
func (s *PostgresStore) dueActivities(ctx context.Context, learner int64, notes map[int64]workNotes) ([]learnerwork.Work, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT -a.id, a.title, a.kind, sb.name, a.due_at, COALESCE(u.full_name, ''), a.framing
		  FROM learning_activities a
		  JOIN curriculum_subject sb ON sb.id = a.subject_id
		  LEFT JOIN accounts_user u ON u.id = a.created_by
		  LEFT JOIN activity_attempts at ON at.activity_id = a.id AND at.learner_id = $1
		 WHERE a.status = 'published' AND NOT a.follow_up_only AND a.due_at > now() AND COALESCE(at.status, 'in_progress') = 'in_progress'
		   AND learning_activity_reaches(a.id, $1)
		   AND (a.audience <> 'level' OR at.id IS NOT NULL OR EXISTS (
		       SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		         JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		        WHERE e.student_id = $1 AND e.status = 'active' AND c.class_level_id = a.class_level_id
		          AND i.subject_id = a.subject_id AND c.institution_id = a.institution_id))`, learner)
	if err != nil {
		return nil, fmt.Errorf("load the child's activities to do: %w", err)
	}
	defer rows.Close()
	out := []learnerwork.Work{}
	for rows.Next() {
		w := learnerwork.Work{State: "due"}
		var n workNotes
		if err := rows.Scan(&w.ID, &w.Title, &w.Kind, &w.Subject, &w.DueAt, &n.teacher, &n.instructions); err != nil {
			return nil, fmt.Errorf("read an activity to do: %w", err)
		}
		notes[w.ID] = n
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read the child's activities to do: %w", err)
	}
	return out, nil
}
