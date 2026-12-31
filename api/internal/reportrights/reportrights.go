// Package reportrights says who may write what on a learner's report card (Edwin, 30 December 2026). A teacher's
// remark is for the learners they supported in their own subject that term: those who took an assignment, an exercise,
// an activity or a project they set or marked, or a Study Squad they look after. The class teacher's remark is the
// learner's own class teacher's. School leaders are the callers' to let through.
package reportrights

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Scope is a teacher's remarks in one subject of a class for a term of its school. Subject is 0 for a class kept
// without one, where the work counted is what was set for that class.
type Scope struct{ Teacher, Class, Subject, Term int64 }

// supported finds which of the learners ($5) the teacher ($1) supported in the subject ($3) of the class ($2) during the
// term ($4): from its first day until the next term's. Work counts once it is handed in. An assignment's subject is
// its topic's, else that of the class it was set for; where neither names one it is what the teacher has on that
// class's timetable.
const supported = `
	WITH term AS (
	  SELECT t.id, t.start_date, (SELECT min(n.start_date) FROM scheduling_academicterm n
	    WHERE n.institution_id = t.institution_id AND n.start_date > t.start_date) AS until
	  FROM scheduling_academicterm t WHERE t.id = $4),
	taught AS (
	  SELECT EXISTS (SELECT 1 FROM scheduling_timetableslot
	    WHERE assigned_class_id = $2 AND term_id = $4 AND teacher_id = $1 AND subject_id = $3 AND is_active) AS here),
	work AS (
	  SELECT sub.student_id AS learner, sub.submitted_at AS at, a.term_id AS set_for
	  FROM assessments_submission sub
	  JOIN assessments_assessment a ON a.id = sub.assessment_id
	  LEFT JOIN curriculum_topic t ON t.id = a.topic_id
	  LEFT JOIN LATERAL (
	    SELECT c.id AS class, i.subject_id AS subject
	    FROM assessment_classes ac LEFT JOIN teacher_class_spaces s ON s.id = ac.space_id
	    JOIN classes_class c ON c.id = COALESCE(ac.class_id, s.class_id)
	    LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	    WHERE ac.assessment_id = a.id
	    ORDER BY c.id = $2 DESC, EXISTS (SELECT 1 FROM classes_classenrollment e
	      WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = sub.student_id) DESC, ac.id
	    LIMIT 1) set_in ON true
	  WHERE sub.student_id = ANY($5) AND sub.submitted_at IS NOT NULL AND sub.status IN ('submitted', 'graded', 'returned')
	    AND (a.created_by_id = $1 OR EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = sub.id AND g.marked_by_id = $1))
	    AND CASE WHEN $3 = 0 THEN set_in.class = $2
	             WHEN COALESCE(t.subject_id, set_in.subject) IS NULL THEN set_in.class = $2 AND (SELECT here FROM taught)
	             ELSE COALESCE(t.subject_id, set_in.subject) = $3 END
	  UNION ALL
	  SELECT x.learner_id, x.submitted_at, NULL
	  FROM exercise_attempts x JOIN exercises e ON e.id = x.exercise_id
	  WHERE x.learner_id = ANY($5) AND e.created_by = $1 AND e.subject_id = $3
	  UNION ALL
	  SELECT at.learner_id, COALESCE(at.submitted_at, team.final_submitted_at), NULL
	  FROM activity_attempts at
	  JOIN learning_activities la ON la.id = at.activity_id
	  LEFT JOIN project_team_members m ON m.attempt_id = at.id
	  LEFT JOIN project_teams team ON team.id = m.team_id
	  WHERE at.learner_id = ANY($5) AND la.subject_id = $3
	    AND (la.created_by = $1
	      OR EXISTS (SELECT 1 FROM activity_assessments s WHERE s.attempt_id = at.id AND s.assessor_id = $1)
	      OR EXISTS (SELECT 1 FROM project_team_marks p WHERE p.team_id = team.id AND p.marked_by = $1)))
	SELECT w.learner FROM work w JOIN term ON CASE WHEN w.set_for IS NOT NULL THEN w.set_for = term.id
	  ELSE (w.at AT TIME ZONE 'Africa/Kampala')::date >= term.start_date
	       AND (term.until IS NULL OR (w.at AT TIME ZONE 'Africa/Kampala')::date < term.until) END
	UNION
	SELECT m.user_id
	FROM study_squad_members m
	JOIN study_squads q ON q.id = m.squad_id AND $1 IN (COALESCE(q.moderator_id, q.created_by), q.co_moderator_id)
	JOIN term ON (m.joined_at AT TIME ZONE 'Africa/Kampala')::date < COALESCE(term.until, 'infinity'::date)
	  AND (m.removed_at IS NULL OR (m.removed_at AT TIME ZONE 'Africa/Kampala')::date >= term.start_date)
	  AND (q.ended_at IS NULL OR (q.ended_at AT TIME ZONE 'Africa/Kampala')::date >= term.start_date)
	LEFT JOIN curriculum_topic t ON t.id = q.topic_id
	LEFT JOIN classes_class c ON c.id = q.class_id
	LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	WHERE m.user_id = ANY($5)
	  AND CASE WHEN $3 = 0 THEN q.class_id = $2
	           WHEN COALESCE(t.subject_id, i.subject_id) IS NULL THEN q.class_id = $2 AND (SELECT here FROM taught)
	           ELSE COALESCE(t.subject_id, i.subject_id) = $3 END`

// Supported is which of the learners the teacher supported in the subject this term.
func Supported(ctx context.Context, db dbgen.DBTX, at Scope, learners []int64) (map[int64]bool, error) {
	rows, err := db.Query(ctx, supported, at.Teacher, at.Class, at.Subject, at.Term, learners)
	if err != nil {
		return nil, fmt.Errorf("the learners a teacher supported: %w", err)
	}
	defer rows.Close()
	out := make(map[int64]bool, len(learners))
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("a learner a teacher supported: %w", err)
		}
		out[id] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("the learners a teacher supported: %w", err)
	}
	return out, nil
}

// IsClassTeacher is whether the person is the class teacher of the card's learner: of the class the card was made for,
// else of the stream the learner is in, else, at a school that keeps no streams, of a class of theirs with no subject.
// The teacher of a subject's class is that subject's teacher and nothing more.
func IsClassTeacher(ctx context.Context, db dbgen.DBTX, card, person int64) (bool, error) {
	var is bool
	err := db.QueryRow(ctx, `
		WITH card AS (SELECT student_id, institution_id, class_id FROM grading_reportcard WHERE id = $1),
		mine AS (
		  SELECT c.teacher_id, c.is_stream FROM card
		  JOIN classes_classenrollment e ON e.student_id = card.student_id AND e.status = 'active'
		  JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = card.institution_id
		  WHERE c.is_stream OR c.institution_subject_id IS NULL)
		SELECT CASE WHEN card.class_id IS NOT NULL THEN EXISTS (SELECT 1 FROM classes_class WHERE id = card.class_id AND teacher_id = $2)
		            ELSE EXISTS (SELECT 1 FROM mine WHERE teacher_id = $2 AND (is_stream OR NOT EXISTS (SELECT 1 FROM mine WHERE is_stream))) END
		FROM card`, card, person).Scan(&is)
	if err != nil {
		return false, fmt.Errorf("the learner's class teacher: %w", err)
	}
	return is, nil
}
