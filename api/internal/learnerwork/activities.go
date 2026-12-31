package learnerwork

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
)

// readingKind is something from the library a teacher requires by a day.
const readingKind = "reading"

// activityStates is where an attempt at an activity leaves the learner; one sent back to improve is open again.
var activityStates = map[string]string{"": "due", "in_progress": "draft", "returned": "draft", "submitted": "submitted", "assessed": "graded"}

// Everything is all the learner's work in the list's order: what ForLearner gives, the activities, practicals and
// projects set for them or that they have begun, the independent checks open to them, and required reading with a day to
// finish it by.
func Everything(ctx context.Context, db Querier, learnerID int64) ([]Work, error) {
	out, err := ForLearner(ctx, db, learnerID)
	if err != nil {
		return nil, err
	}
	activities, err := setActivities(ctx, db, learnerID)
	if err != nil {
		return nil, err
	}
	reading, err := Reading(ctx, db, learnerID)
	if err != nil {
		return nil, err
	}
	return inListOrder(append(append(out, activities...), reading...)), nil
}

// setActivities goes by minus each activity's number, so none reads as an assignment's. Maple's own activities are
// practice until the learner begins one, or a teacher sets it.
func setActivities(ctx context.Context, db Querier, learnerID int64) ([]Work, error) {
	rows, err := db.Query(ctx, `
		WITH theirs AS MATERIALIZED (
		SELECT a.id FROM learning_activities a
		  LEFT JOIN activity_attempts at ON at.activity_id = a.id AND at.learner_id = $1
		 WHERE a.status <> 'draft'
		   AND (at.id IS NOT NULL
		        OR (a.status = 'published' AND EXISTS (SELECT 1 FROM activity_follow_ups w WHERE w.activity_id = a.id AND w.learner_id = $1
		                                                  AND w.status <> 'cancelled' AND w.opens_at <= now()))
		        OR ((a.institution_id IN (SELECT c.institution_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		                                   WHERE e.student_id = $1 AND e.status = 'active')
		             OR a.id IN (SELECT p.activity_id FROM project_settings p JOIN classes_classenrollment e ON e.enrolled_class_id = p.class_id
		                          WHERE e.student_id = $1 AND e.status = 'active'))
		            AND learning_activity_set_for(a.id, $1))))
		SELECT a.id, a.title, a.kind, cardinality(a.tasks) > 0, l.name, sb.name, topic.name, COALESCE(f.due_at, a.due_at), k.key,
		       COALESCE(at.status, ''), CASE WHEN at.status IN ('in_progress', 'returned') THEN at.saved_at END, at.submitted_at,
		       (SELECT x.assessed_at FROM activity_assessments x WHERE x.attempt_id = at.id AND x.superseded_at IS NULL AND x.outcome = 'assessed' ORDER BY x.id DESC LIMIT 1),
		       m.got::float8, COALESCE(m.out_of, 0)::float8,
		       a.institution_id IS NOT NULL
		         OR EXISTS (SELECT 1 FROM project_settings p JOIN classes_classenrollment e ON e.enrolled_class_id = p.class_id
		                     WHERE p.activity_id = a.id AND e.student_id = $1 AND e.status = 'active')
		         OR EXISTS (SELECT 1 FROM activity_follow_ups w WHERE w.activity_id = a.id AND w.learner_id = $1
		                     AND w.status <> 'cancelled' AND w.scheduled_by IS NOT NULL)
		  FROM theirs JOIN learning_activities a ON a.id = theirs.id
		  JOIN curriculum_classlevel l ON l.id = a.class_level_id
		  JOIN curriculum_subject sb ON sb.id = a.subject_id
		  JOIN LATERAL (SELECT learner_subject_key($1, a.class_level_id, a.subject_id) AS key) k ON k.key IS NOT NULL
		  LEFT JOIN activity_attempts at ON at.activity_id = a.id AND at.learner_id = $1
		  LEFT JOIN LATERAL (SELECT w.due_at FROM activity_follow_ups w WHERE w.activity_id = a.id AND w.learner_id = $1
		                        AND w.status <> 'cancelled' AND w.opens_at <= now() ORDER BY w.id DESC LIMIT 1) f ON true
		  LEFT JOIN LATERAL (SELECT sum(c.marks) AS got, sum(r.max_marks) AS out_of FROM activity_assessments x
		                       JOIN activity_assessment_criteria c ON c.assessment_id = x.id AND c.marks IS NOT NULL
		                       JOIN assessment_rubric_criteria r ON r.id = c.criterion_id AND r.max_marks > 0
		                      WHERE x.attempt_id = at.id AND x.superseded_at IS NULL AND x.outcome = 'assessed') m ON true
		  LEFT JOIN LATERAL (SELECT t.name FROM learning_activity_topics o JOIN curriculum_topic t ON t.id = o.topic_id
		                      WHERE o.activity_id = a.id ORDER BY t."order", t.id LIMIT 1) topic ON true
		 ORDER BY a.published_at DESC NULLS LAST, a.id DESC`, learnerID)
	if err != nil {
		return nil, fmt.Errorf("list the learner's activities: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Work, error) {
		var w Work
		var tasks bool
		var key, status string
		if err := row.Scan(&w.ID, &w.Title, &w.Kind, &tasks, &w.Level, &w.Subject, &w.Topic, &w.DueAt, &key,
			&status, &w.DraftSavedAt, &w.SubmittedAt, &w.MarkedAt, &w.Score, &w.MaxScore, &w.School); err != nil {
			return w, err
		}
		at := learnerlink.Work{Kind: w.Kind, Tasks: tasks, Subject: key, Activity: w.ID}
		w.State, w.Link, w.ID = activityStates[status], at.Link(), -w.ID
		if w.State == "graded" && at.HasPage() {
			w.Link += "?tab=results"
		}
		if w.Kind == "integration" {
			w.Kind = "activity"
		}
		return w, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read the learner's activities: %w", err)
	}
	return out, nil
}

// Reading is the learner's required reading with a day to finish it by. It leaves the list once they have finished it:
// nobody hands it in or marks it.
func Reading(ctx context.Context, db Querier, learnerID int64) ([]Work, error) {
	rows, err := db.Query(ctx, `
		SELECT i.title, COALESCE(l.name, ''), COALESCE(sb.name, ''), r.due_date, '/learn/library/' || i.id
		  FROM resources_contentassignment r
		  JOIN resources_contentitem i ON i.id = r.content_item_id AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
		  LEFT JOIN classes_class c ON c.id = r.target_class_id
		  LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		  LEFT JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id
		  LEFT JOIN curriculum_subject sb ON sb.id = s.subject_id
		 WHERE r.student_id = $1 AND r.is_active AND r.assignment_type = 'required' AND r.due_date IS NOT NULL
		   AND NOT EXISTS (SELECT 1 FROM resources_contentengagement g WHERE g.content_item_id = i.id AND g.student_id = $1 AND g.is_completed)
		 ORDER BY r.due_date, i.title`, learnerID)
	if err != nil {
		return nil, fmt.Errorf("list the learner's required reading: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Work, error) {
		w := Work{Kind: readingKind, State: "due", School: true}
		return w, row.Scan(&w.Title, &w.Level, &w.Subject, &w.DueAt, &w.Link)
	})
	if err != nil {
		return nil, fmt.Errorf("read the learner's required reading: %w", err)
	}
	return out, nil
}
