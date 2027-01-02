// Package outcomemarks reads the percentage marked work was given on the learning outcome it is evidence of, for those
// who show a learner's marks before and after something: a teacher's What helps, and a parent's page.
package outcomemarks

import "strings"

// PercentOn is SQL for the percentage a piece of evidence's work was given on its outcome, as it stands now if a mark was
// corrected: on the criteria that name the outcome, or for an assignment with none of those, on the whole of it. Null
// where the work was judged by a level alone. evidence is the query's name for a row of competency_evidence; it must be a
// name of the query's own, never words from a request.
func PercentOn(evidence string) string {
	return strings.ReplaceAll(`CASE WHEN EV.source_kind = 'assignment' THEN (
		SELECT least(100, COALESCE((
		           SELECT sum((g.rubric_scores ->> ('c' || n.n))::float8) * 100 / NULLIF(sum(n.weight) / max(n.total) * w.max_score, 0)
		           FROM (SELECT row_number() OVER (ORDER BY x.position) AS n, x.weight, sum(x.weight) OVER () AS total, x.competency_id FROM assessment_rubric_lines x WHERE x.assessment_id = w.id) n
		           WHERE n.competency_id = EV.competency_id AND jsonb_typeof(g.rubric_scores -> ('c' || n.n)) = 'number'), g.score * 100.0 / w.max_score))::float8
		FROM assessments_submission b JOIN assessments_assessment w ON w.id = b.assessment_id AND w.max_score > 0 JOIN grading_graderecord g ON g.submission_id = b.id
		WHERE b.id = EV.source_id)
	ELSE (
		SELECT (sum(k.marks) * 100.0 / sum(c.max_marks))::float8
		FROM activity_assessments old JOIN activity_assessments x ON x.attempt_id = old.attempt_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
		JOIN activity_assessment_criteria k ON k.assessment_id = x.id AND k.marks IS NOT NULL
		JOIN assessment_rubric_criteria c ON c.id = k.criterion_id AND c.competency_id = EV.competency_id AND c.max_marks > 0
		WHERE old.id = EV.source_id) END`, "EV", evidence)
}
