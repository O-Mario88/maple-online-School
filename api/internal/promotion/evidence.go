package promotion

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Scope is whose year is read. Released leaves out every mark of a term whose report card the learner's family has not
// been given yet; a school's own staff read them all.
type Scope struct {
	School, Year int64
	From, To     time.Time
	Learners     []int64
	// Compulsory are the subjects every learner of the class takes.
	Compulsory []int64
	Released   bool
}

// Read gathers each learner's evidence for the year. A learner with nothing recorded is there, with nothing in it.
func Read(ctx context.Context, db dbgen.DBTX, s Scope) (map[int64]Evidence, error) {
	out := make(map[int64]Evidence, len(s.Learners))
	for _, id := range s.Learners {
		out[id] = Evidence{Compulsory: []SubjectMark{}, Critical: []string{}}
	}
	for _, step := range []func(context.Context, dbgen.DBTX, Scope, map[int64]Evidence) error{readMarks, readOutcomes, readAssessments, readProjects, readDecided} {
		if err := step(ctx, db, s, out); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// yearMarks are the learners' marks in the year's terms, by subject and term.
const yearMarks = `
	SELECT g.student_id, COALESCE(g.subject_id, o.subject_id) AS subject, g.term_id, avg(g.total_score) AS mark
	  FROM grading_subjectgrade g
	  JOIN classes_class c ON c.id = g.assigned_class_id AND c.institution_id = $1
	  LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
	  JOIN scheduling_academicterm t ON t.id = g.term_id AND t.academic_year_id = $2
	 WHERE g.student_id = ANY($3) AND g.total_score IS NOT NULL
	   AND (NOT $4 OR EXISTS (SELECT 1 FROM grading_reportcard r WHERE r.student_id = g.student_id AND r.term_id = g.term_id AND r.is_published))
	 GROUP BY 1, 2, 3`

// readMarks adds the year's average, which is the average of the terms' as the report cards give them, and each
// compulsory subject's.
func readMarks(ctx context.Context, db dbgen.DBTX, s Scope, out map[int64]Evidence) error {
	rows, err := db.Query(ctx, `WITH m AS (`+yearMarks+`)
		SELECT student_id, avg(mark)::float8 FROM (SELECT student_id, term_id, avg(mark) AS mark FROM m GROUP BY 1, 2) term GROUP BY 1`,
		s.School, s.Year, s.Learners, s.Released)
	if err != nil {
		return fmt.Errorf("the year's averages: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var learner int64
		var average float64
		if err := rows.Scan(&learner, &average); err != nil {
			return fmt.Errorf("a year's average: %w", err)
		}
		e := out[learner]
		e.Average = &average
		out[learner] = e
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("the year's averages: %w", err)
	}
	subjects, err := db.Query(ctx, `WITH m AS (`+yearMarks+`)
		SELECT l.id, s.id, s.name, (SELECT avg(m.mark)::float8 FROM m WHERE m.student_id = l.id AND m.subject = s.id)
		  FROM unnest($3::bigint[]) AS l(id) CROSS JOIN curriculum_subject s WHERE s.id = ANY($5) ORDER BY s.name, s.id`,
		s.School, s.Year, s.Learners, s.Released, s.Compulsory)
	if err != nil {
		return fmt.Errorf("the compulsory subjects: %w", err)
	}
	defer subjects.Close()
	for subjects.Next() {
		var learner int64
		var m SubjectMark
		if err := subjects.Scan(&learner, &m.SubjectID, &m.Name, &m.Mark); err != nil {
			return fmt.Errorf("a compulsory subject: %w", err)
		}
		e := out[learner]
		e.Compulsory = append(slices.Clone(e.Compulsory), m)
		out[learner] = e
	}
	return subjects.Err()
}

// readOutcomes adds how many of the learning outcomes assessed in the year stand as demonstrated, by their latest
// evidence, and the ones in a compulsory subject that still need practice. One never assessed counts as neither.
func readOutcomes(ctx context.Context, db dbgen.DBTX, s Scope, out map[int64]Evidence) error {
	rows, err := db.Query(ctx, `
		SELECT x.learner_id, count(*)::int, count(*) FILTER (WHERE x.level = 'demonstrating')::int,
		       COALESCE(array_agg(tc.description ORDER BY t.name, tc.position, tc.id) FILTER (WHERE x.level = 'further_practice' AND t.subject_id = ANY($4)), '{}')
		  FROM (SELECT DISTINCT ON (learner_id, competency_id) learner_id, competency_id, level FROM competency_evidence
		         WHERE learner_id = ANY($1) AND superseded_at IS NULL AND recorded_at >= $2 AND recorded_at < $3
		         ORDER BY learner_id, competency_id, recorded_at DESC, id DESC) x
		  JOIN curriculum_topiccompetency tc ON tc.id = x.competency_id JOIN curriculum_topic t ON t.id = tc.topic_id
		 GROUP BY x.learner_id`, s.Learners, s.From, s.To, s.Compulsory)
	if err != nil {
		return fmt.Errorf("the outcomes: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var learner int64
		var c Count
		var critical []string
		if err := rows.Scan(&learner, &c.Of, &c.Met, &critical); err != nil {
			return fmt.Errorf("a learner's outcomes: %w", err)
		}
		e := out[learner]
		e.Outcomes, e.Critical = c, critical
		out[learner] = e
	}
	return rows.Err()
}

// readAssessments adds how much of the school's published work due in the year the learner handed in. Work due before
// they joined the class it was set for isn't theirs.
func readAssessments(ctx context.Context, db dbgen.DBTX, s Scope, out map[int64]Evidence) error {
	return readCounts(ctx, db, out, "the assessments", func(e *Evidence, c Count) { e.Assessments = c }, `
		SELECT w.learner, count(*)::int, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM assessments_submission b
		           WHERE b.assessment_id = w.work AND b.student_id = w.learner AND b.submitted_at IS NOT NULL))::int
		  FROM (SELECT DISTINCT e.student_id AS learner, a.id AS work
		          FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = $2
		          JOIN assessment_classes ac ON ac.class_id = c.id JOIN assessments_assessment a ON a.id = ac.assessment_id
		         WHERE e.student_id = ANY($1) AND (e.status = 'active' OR c.id IN (SELECT f.class_id FROM classes_to_finish(e.student_id) f)) AND a.is_published AND a.withdrawn_at IS NULL
		           AND a.due_at >= $3 AND a.due_at < $4 AND a.due_at >= e.enrolled_at) w
		 GROUP BY w.learner`, s.Learners, s.School, s.From, s.To)
}

// readProjects adds how many of the projects the learner's teams were given in the year reached an assessment.
func readProjects(ctx context.Context, db dbgen.DBTX, s Scope, out map[int64]Evidence) error {
	return readCounts(ctx, db, out, "the projects", func(e *Evidence, c Count) { e.Projects = c }, `
		SELECT l.id, count(*)::int, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM activity_attempts t
		           JOIN activity_assessments x ON x.attempt_id = t.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
		          WHERE t.activity_id = a.id AND t.learner_id = l.id))::int
		  FROM unnest($1::bigint[]) AS l(id)
		  JOIN learning_activities a ON a.kind = 'project' AND a.institution_id = $2 AND a.due_at >= $3 AND a.due_at < $4
		 WHERE learning_activity_set_for(a.id, l.id)
		 GROUP BY l.id`, s.Learners, s.School, s.From, s.To)
}

// readDecided gives a learner already moved up, or staying, the work the decision was made on: moving ends their place
// in the classes it was set for, and nothing would be theirs any more. One who moved on a condition is still at it, so
// theirs is read as it stands.
func readDecided(ctx context.Context, db dbgen.DBTX, s Scope, out map[int64]Evidence) error {
	rows, err := db.Query(ctx, `SELECT d.learner_id, d.evidence FROM promotion_decisions d JOIN promotion_reviews r ON r.id = d.review_id
		WHERE r.school_id = $1 AND r.year_id = $2 AND d.learner_id = ANY($3) AND d.decided = ANY($4)`, s.School, s.Year, s.Learners, kept)
	if err != nil {
		return fmt.Errorf("the work decided on: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var learner int64
		var was []byte
		var then Evidence
		if err := rows.Scan(&learner, &was); err != nil {
			return fmt.Errorf("the work decided on: %w", err)
		}
		if err := json.Unmarshal(was, &then); err != nil {
			return fmt.Errorf("the work decided on: %w", err)
		}
		e := out[learner]
		e.Projects, e.Assessments = then.Projects, then.Assessments
		out[learner] = e
	}
	return rows.Err()
}

func readCounts(ctx context.Context, db dbgen.DBTX, out map[int64]Evidence, what string, set func(*Evidence, Count), query string, args ...any) error {
	rows, err := db.Query(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	defer rows.Close()
	for rows.Next() {
		var learner int64
		var c Count
		if err := rows.Scan(&learner, &c.Of, &c.Met); err != nil {
			return fmt.Errorf("%s: %w", what, err)
		}
		e := out[learner]
		set(&e, c)
		out[learner] = e
	}
	return rows.Err()
}
