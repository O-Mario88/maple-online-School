package classresults

import (
	"context"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
)

// scopeOf is whose results are read: the teacher, their classes, and one piece of work by its key or "" for all of it.
type scopeOf struct {
	teacher int64
	classes []int64
	key     string
}

func (h *Handler) classes(ctx context.Context, teacher, school int64) ([]Class, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT c.id, c.title, v.name, s.name, (SELECT count(*) FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id AND u.is_active
		                                       WHERE e.enrolled_class_id = c.id AND e.status = 'active')::int
		FROM classes_class c JOIN curriculum_classlevel v ON v.id = c.class_level_id
		JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id JOIN curriculum_subject s ON s.id = o.subject_id
		WHERE c.teacher_id = $1 AND NOT c.is_stream AND ($2::bigint = 0 OR c.institution_id = $2)
		ORDER BY v.internal_canonical_grade, c.title, c.id`, teacher, school)
	if err != nil {
		return nil, fmt.Errorf("the teacher's classes: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Class, error) {
		var c Class
		err := row.Scan(&c.ID, &c.Title, &c.Level, &c.Subject, &c.Learners)
		return c, err
	})
	if err != nil {
		return nil, fmt.Errorf("the teacher's classes: %w", err)
	}
	return out, nil
}

// terms is the terms of the classes' schools that have begun, the newest first.
func (h *Handler) terms(ctx context.Context, classes []int64) ([]Term, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT t.id, t.name, COALESCE(y.name, ''), t.start_date::text, t.end_date::text, t.is_active
		FROM scheduling_academicterm t LEFT JOIN school_academic_years y ON y.id = t.academic_year_id
		WHERE t.institution_id IN (SELECT institution_id FROM classes_class WHERE id = ANY($1)) AND t.start_date <= (now() AT TIME ZONE 'Africa/Kampala')::date
		ORDER BY t.start_date DESC, t.id DESC`, classes)
	if err != nil {
		return nil, fmt.Errorf("the school's terms: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Term, error) {
		var t Term
		err := row.Scan(&t.ID, &t.Name, &t.Year, &t.Starts, &t.Ends, &t.Active)
		return t, err
	})
	if err != nil {
		return nil, fmt.Errorf("the school's terms: %w", err)
	}
	return out, nil
}

// given is the learners of the classes ($1) with each piece of work they were given that somebody among them handed in.
// $2 is the teacher, $3 one piece's key, or "" for every one.
//
// An assignment is for whoever it was set for. A project is read only by the teacher who made it or set it for the class
// (Edwin, 30 December 2026). An exercise is open to everyone at the level, so those who tried it are those it is counted
// for.
const given = `
	c AS MATERIALIZED (
	    SELECT c.id, c.class_level_id AS level, o.subject_id AS subject, c.institution_id AS school
	    FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id WHERE c.id = ANY($1)
	), l AS MATERIALIZED (
	    SELECT c.*, u.id AS learner, u.full_name AS name FROM c
	    JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' JOIN accounts_user u ON u.id = e.student_id AND u.is_active
	), works AS MATERIALIZED (
	    SELECT DISTINCT a.id, l.learner, l.subject, COALESCE(a.opens_at, a.created_at) AS set_at
	    FROM assessment_classes t LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
	    JOIN l ON l.id = COALESCE(t.class_id, s.class_id)
	    JOIN assessments_assessment a ON a.id = t.assessment_id AND a.is_published AND a.withdrawn_at IS NULL
	    WHERE $3::text IN ('', 'work-' || a.id)
	      AND (NOT before_moving_up(l.learner, l.school, COALESCE(a.due_at, a.created_at))
	           OR EXISTS (SELECT 1 FROM assessments_submission b WHERE b.assessment_id = a.id AND b.student_id = l.learner))
	), activities AS MATERIALIZED (
	    SELECT DISTINCT a.id, COALESCE(a.opens_at, a.published_at, a.created_at) AS set_at, a.class_level_id AS level, a.subject_id AS subject
	    FROM l JOIN learning_activities a ON a.class_level_id = l.level AND a.subject_id = l.subject AND a.status = 'published' AND NOT a.follow_up_only
	         AND (a.origin = 'maple' OR a.institution_id = l.school)
	    JOIN activity_attempts x ON x.activity_id = a.id AND x.learner_id = l.learner AND x.submitted_at IS NOT NULL
	    WHERE $3::text IN ('', 'activity-' || a.id)
	      AND (a.kind <> 'project' OR a.created_by = $2 OR EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = l.id AND p.set_by = $2))
	), given AS MATERIALIZED (
	    SELECT 'work-' || w.id AS key, 'work' AS source, w.id, w.learner, w.subject, w.set_at FROM works w
	    WHERE w.id IN (SELECT b.assessment_id FROM assessments_submission b JOIN works o ON o.id = b.assessment_id AND o.learner = b.student_id WHERE b.submitted_at IS NOT NULL)
	    UNION
	    SELECT 'activity-' || a.id, 'activity', a.id, l.learner, l.subject, a.set_at FROM activities a JOIN l ON l.level = a.level AND l.subject = a.subject
	    WHERE learning_activity_given(a.id, l.learner)
	    UNION
	    SELECT 'exercise-' || x.id, 'exercise', x.id, l.learner, l.subject, (SELECT min(t.submitted_at) FROM exercise_attempts t WHERE t.exercise_id = x.id AND t.learner_id = l.learner)
	    FROM exercises x JOIN l ON l.level = x.class_level_id AND l.subject = x.subject_id AND (x.origin = 'maple' OR x.institution_id = l.school)
	    WHERE $3::text IN ('', 'exercise-' || x.id) AND EXISTS (SELECT 1 FROM exercise_attempts t WHERE t.exercise_id = x.id AND t.learner_id = l.learner)
	)`

// firstTries is each learner's first try at an exercise, and whether Maple marked it. Handing one in shows the answers,
// so a later try is practice; one the learner marked against the model answer themselves is not a mark.
const firstTries = `
	SELECT DISTINCT ON (t.exercise_id, t.learner_id) t.exercise_id, t.learner_id, t.score, t.max_score, t.results, t.submitted_at,
	       t.checked AND t.self_checks = '{}'::jsonb AND t.max_score > 0 AS marked
	FROM exercise_attempts t ORDER BY t.exercise_id, t.learner_id, t.id`

// assessments is the work the classes handed in, the newest marked first, with the class's figures on each.
func (h *Handler) assessments(ctx context.Context, in scopeOf, during *Term) ([]Assessment, error) {
	var starts, ends *string
	if during != nil {
		starts, ends = &during.Starts, &during.Ends
	}
	rows, err := h.pool.Query(ctx, `WITH `+given+`, marked AS (
		    SELECT g.key, g.learner, (r.score * 100 / a.max_score)::float8 AS percent, r.graded_at AS at
		    FROM given g JOIN assessments_assessment a ON a.id = g.id AND a.max_score > 0
		    JOIN assessments_submission b ON b.assessment_id = a.id AND b.student_id = g.learner JOIN grading_graderecord r ON r.submission_id = b.id
		    WHERE g.source = 'work'
		    UNION ALL
		    SELECT g.key, g.learner, (sum(k.marks) * 100.0 / sum(r.max_marks))::float8, max(x.assessed_at)
		    FROM given g JOIN activity_attempts p ON p.activity_id = g.id AND p.learner_id = g.learner
		    JOIN activity_assessments x ON x.attempt_id = p.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
		    LEFT JOIN activity_assessment_criteria k ON k.assessment_id = x.id AND k.marks IS NOT NULL
		    LEFT JOIN assessment_rubric_criteria r ON r.id = k.criterion_id AND r.max_marks > 0
		    WHERE g.source = 'activity' GROUP BY g.key, g.learner
		    UNION ALL
		    SELECT g.key, g.learner, (t.score * 100.0 / t.max_score)::float8, t.submitted_at
		    FROM given g JOIN (SELECT * FROM (`+firstTries+`) f WHERE f.marked) t ON t.exercise_id = g.id AND t.learner_id = g.learner
		    WHERE g.source = 'exercise'
		), works_of AS (
		    SELECT g.key, g.source, g.id, min(g.set_at) AS set_at, max(m.at) AS marked_at, count(DISTINCT g.learner)::int AS learners, min(g.subject) AS subject,
		           COALESCE(array_agg(m.percent) FILTER (WHERE m.percent IS NOT NULL), '{}')::float8[] AS percents
		    FROM given g LEFT JOIN marked m ON m.key = g.key AND m.learner = g.learner GROUP BY g.key, g.source, g.id
		)
		SELECT w.key,
		       CASE w.source
		           WHEN 'work' THEN CASE WHEN a.practice_paper_id IS NOT NULL THEN 'past_paper' WHEN a.type IN ('quiz', 'test') THEN 'test' ELSE 'assignment' END
		           WHEN 'activity' THEN CASE v.kind WHEN 'integration' THEN 'activity' ELSE v.kind END
		           ELSE 'exercise' END,
		       COALESCE(a.title, v.title, x.title), (SELECT s.name FROM curriculum_subject s WHERE s.id = w.subject),
		       n.names, n.ids,
		       w.set_at, w.marked_at, w.learners, w.percents
		FROM works_of w
		LEFT JOIN assessments_assessment a ON w.source = 'work' AND a.id = w.id
		LEFT JOIN learning_activities v ON w.source = 'activity' AND v.id = w.id
		LEFT JOIN exercises x ON w.source = 'exercise' AND x.id = w.id
		CROSS JOIN LATERAL (
		    SELECT COALESCE(array_agg(t.name ORDER BY t."order", t.id), '{}')::text[] AS names, COALESCE(array_agg(t.id), '{}')::bigint[] AS ids FROM curriculum_topic t
		    WHERE t.id IN (a.topic_id, x.topic_id)
		       OR t.id IN (SELECT q.topic_id FROM practice_questions q WHERE q.paper_id = a.practice_paper_id)
		       OR t.id IN (SELECT k.topic_id FROM learning_activity_topics k WHERE k.activity_id = v.id)) n
		WHERE $4::date IS NULL OR (w.set_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $4::date AND $5::date
		ORDER BY COALESCE(w.marked_at, w.set_at) DESC, w.key`, in.classes, in.teacher, in.key, starts, ends)
	if err != nil {
		return nil, fmt.Errorf("the classes' assessments: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Assessment, error) {
		var a Assessment
		var percents []float64
		if err := row.Scan(&a.Key, &a.Kind, &a.Title, &a.Subject, &a.Topics, &a.topicIDs, &a.SetAt, &a.MarkedAt, &a.Learners, &percents); err != nil {
			return a, err
		}
		a.Summary = summarise(percents)
		return a, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the classes' assessments: %w", err)
	}
	return out, nil
}

// had is which of the teacher's classes have a learner who was given the work.
func (h *Handler) had(ctx context.Context, in scopeOf, all []Class) ([]Class, error) {
	ids := make([]int64, 0, len(all))
	for _, c := range all {
		ids = append(ids, c.ID)
	}
	rows, err := h.pool.Query(ctx, `WITH `+given+` SELECT DISTINCT l.id FROM given g JOIN l ON l.learner = g.learner AND l.subject = g.subject`, ids, in.teacher, in.key)
	if err != nil {
		return nil, fmt.Errorf("the classes that had the work: %w", err)
	}
	had, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the classes that had the work: %w", err)
	}
	out := []Class{}
	for _, c := range all {
		if slices.Contains(had, c.ID) {
			out = append(out, c)
		}
	}
	return out, nil
}

// people is the learners who were given the work, by name.
func (h *Handler) people(ctx context.Context, in scopeOf) ([]Person, error) {
	rows, err := h.pool.Query(ctx, `WITH `+given+` SELECT DISTINCT g.learner, l.name FROM given g JOIN l ON l.learner = g.learner ORDER BY l.name, g.learner`,
		in.classes, in.teacher, in.key)
	if err != nil {
		return nil, fmt.Errorf("who was given the work: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Person, error) {
		var p Person
		err := row.Scan(&p.ID, &p.Name)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("who was given the work: %w", err)
	}
	return out, nil
}
