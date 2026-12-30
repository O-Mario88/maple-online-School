package yearend

import (
	"context"
	"errors"
	"fmt"
	"math"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// A school's term mark (audit of 24 December 2026, F-36). Maple works it out from the term's marked work by the rule of
// the class's level, and the teacher confirms or changes it: nothing here writes a mark.

// What a proposed mark rests on.
const (
	BasisBoth       = "both"       // tests out of 80 and coursework out of 20
	BasisTests      = "tests"      // tests only: no coursework is marked
	BasisCoursework = "coursework" // coursework only: no test is marked
	BasisAverage    = "average"    // every piece alike (Kenya)
	BasisNone       = "none"       // nothing marked, or a level whose results are not marks out of 100
)

// Piece is one marked piece of the term's work.
type Piece struct {
	Kind    Kind   `json:"kind"`
	Title   string `json:"title"`
	Percent int    `json:"percent"`
	Day     string `json:"day"`
}

// Proposal is the term mark the learner's marked work gives in a subject.
type Proposal struct {
	Mark  *float64 `json:"mark"`
	Basis string   `json:"basis"`
	Work  []Piece  `json:"work"`
	// Waiting counts work handed in and not yet marked, which the mark leaves out.
	Waiting int `json:"waiting"`
	// coursework and tests are the mark's two parts out of 20 and 80, nil where nothing of one is marked.
	coursework, tests *float64
}

// TermScope is a subject in a class for a term of its school.
type TermScope struct{ School, Class, Term, Subject int64 }

// termWork is each learner's work in the subject that their school's staff set, handed in between the term's first day
// and the next term's (an assignment set for a named term is that term's), with its share of its marks, null while it
// waits to be marked. An assignment's subject and level are its topic's, else those of the class it was set for, as the
// learner's own list reads them, and only the latest hand-in of each counts. Maple's own activities and other schools'
// work are not the school's assessment.
const termWork = `
	WITH term AS (
	  SELECT id, start_date, (SELECT min(n.start_date) FROM scheduling_academicterm n
	    WHERE n.institution_id = t.institution_id AND n.start_date > t.start_date) AS until
	  FROM scheduling_academicterm t WHERE id = $3 AND institution_id = $1),
	class AS (SELECT id, class_level_id FROM classes_class WHERE id = $2 AND institution_id = $1),
	learner AS (SELECT student_id AS id FROM classes_classenrollment e JOIN class ON class.id = e.enrolled_class_id WHERE e.status = 'active')
	SELECT w.learner, w.kind, w.title, w.fraction, to_char(w.day, 'YYYY-MM-DD') FROM (
	  SELECT sub.student_id AS learner, CASE WHEN a.type = 'assignment' THEN 'assignment' ELSE 'test' END AS kind, a.title,
	         CASE WHEN g.id IS NOT NULL THEN least(1, greatest(0, g.score::float8 / a.max_score::float8)) END AS fraction,
	         (COALESCE(sub.submitted_at, g.graded_at) AT TIME ZONE 'Africa/Kampala')::date AS day, a.term_id AS set_for
	  FROM assessments_submission sub
	  JOIN learner ON learner.id = sub.student_id
	  JOIN assessments_assessment a ON a.id = sub.assessment_id AND a.max_score > 0
	  LEFT JOIN curriculum_topic t ON t.id = a.topic_id
	  LEFT JOIN LATERAL (
	    SELECT c.institution_id AS school, c.class_level_id AS level, i.subject_id AS subject
	    FROM assessment_classes ac LEFT JOIN teacher_class_spaces s ON s.id = ac.space_id
	    JOIN classes_class c ON c.id = COALESCE(ac.class_id, s.class_id)
	    LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	    WHERE ac.assessment_id = a.id
	    ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = sub.student_id) DESC, ac.id
	    LIMIT 1) set_in ON true
	  LEFT JOIN grading_graderecord g ON g.submission_id = sub.id
	  WHERE (g.id IS NOT NULL OR sub.status = 'submitted')
	    AND NOT EXISTS (SELECT 1 FROM assessments_submission later WHERE later.assessment_id = a.id AND later.student_id = sub.student_id AND later.id > sub.id)
	    AND COALESCE(t.subject_id, set_in.subject) = $4 AND COALESCE(t.class_level_id, set_in.level) = (SELECT class_level_id FROM class)
	    AND CASE WHEN set_in.school IS NOT NULL THEN set_in.school = $1
	             ELSE EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = a.created_by_id AND m.institution_id = $1 AND m.role NOT IN ('student', 'parent')) END
	  UNION ALL
	  SELECT at.learner_id, CASE la.kind WHEN 'project' THEN 'project' ELSE 'activity' END, la.title,
	         (` + activityScore + ` WHERE c.assessment_id = x.id)::float8,
	         (at.submitted_at AT TIME ZONE 'Africa/Kampala')::date, NULL
	  FROM activity_attempts at
	  JOIN learner ON learner.id = at.learner_id
	  JOIN learning_activities la ON la.id = at.activity_id AND la.institution_id = $1 AND la.subject_id = $4
	    AND la.class_level_id = (SELECT class_level_id FROM class) AND NOT la.follow_up_only
	  LEFT JOIN LATERAL (SELECT id, outcome FROM activity_assessments WHERE attempt_id = at.id ORDER BY assessed_at DESC, id DESC LIMIT 1) x
	    ON x.outcome = 'assessed'
	  WHERE at.submitted_at IS NOT NULL AND (x.id IS NOT NULL OR at.status = 'submitted')) w
	JOIN term ON CASE WHEN w.set_for IS NOT NULL THEN w.set_for = term.id
	                  ELSE w.day >= term.start_date AND (term.until IS NULL OR w.day < term.until) END
	ORDER BY w.learner, w.day, w.title`

// TermProposals is the mark each learner of the class has from the term's work, by learner. One with no work handed in
// is left out, never given a zero.
func TermProposals(ctx context.Context, db dbgen.DBTX, at TermScope) (map[int64]Proposal, error) {
	var level string
	if err := db.QueryRow(ctx, `SELECT COALESCE(el.name, '') FROM classes_class c LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE c.id = $1`, at.Class).Scan(&level); err != nil {
		return nil, fmt.Errorf("the class's level: %w", err)
	}
	rows, err := db.Query(ctx, termWork, at.School, at.Class, at.Term, at.Subject)
	if err != nil {
		return nil, fmt.Errorf("the term's work: %w", err)
	}
	defer rows.Close()
	marks, out := map[int64][]Mark{}, map[int64]Proposal{}
	for rows.Next() {
		var learner int64
		var p Piece
		var fraction *float64
		if err := rows.Scan(&learner, &p.Kind, &p.Title, &fraction, &p.Day); err != nil {
			return nil, fmt.Errorf("a piece of the term's work: %w", err)
		}
		was, seen := out[learner]
		if !seen {
			was = Proposal{Basis: BasisNone, Work: []Piece{}}
		}
		if fraction == nil {
			was.Waiting++
		} else {
			p.Percent = int(math.Round(*fraction * 100))
			was.Work = append(was.Work, p)
			marks[learner] = append(marks[learner], Mark{Kind: p.Kind, Fraction: *fraction})
		}
		out[learner] = was
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("the term's work: %w", err)
	}
	for learner, work := range marks {
		p := out[learner]
		if p.Mark, p.Basis, err = termMark(level, work); err != nil {
			return nil, err
		}
		if p.Mark != nil && !averaged[level] {
			p.coursework, p.tests = parts(work)
		}
		out[learner] = p
	}
	return out, nil
}

// parts are the marks' coursework out of 20 and tests out of 80.
func parts(marks []Mark) (coursework, tests *float64) {
	var course, test []float64
	for _, m := range marks {
		if m.Kind == KindTest {
			test = append(test, m.Fraction)
		} else {
			course = append(course, m.Fraction)
		}
	}
	of := func(fractions []float64, max float64) *float64 {
		if len(fractions) == 0 {
			return nil
		}
		part := tenth(mean(fractions) * max)
		return &part
	}
	return of(course, formativeOutOf), of(test, summativeOutOf)
}

// TermWork is what the term's marked work gives the marks sheet to start from.
func TermWork(ctx context.Context, db dbgen.DBTX, school, class, term, subject int64) (map[int64]reports.TermWork, error) {
	proposed, err := TermProposals(ctx, db, TermScope{School: school, Class: class, Term: term, Subject: subject})
	if err != nil {
		return nil, err
	}
	out := make(map[int64]reports.TermWork, len(proposed))
	for learner, p := range proposed {
		out[learner] = reports.TermWork{Classwork: p.coursework, Exam: p.tests, Waiting: p.Waiting}
	}
	return out, nil
}

// termMark is the marks' result by the level's rule, and what it rests on. Where one part of the rule has no marked work
// the other stands alone, and the basis says so. Advanced Secondary is graded on constructs, not marks out of 100.
func termMark(level string, marks []Mark) (*float64, string, error) {
	rule := rules[level]
	if rule == nil {
		return nil, BasisNone, nil
	}
	whole := func(basis string) (*float64, string, error) {
		fractions := make([]float64, len(marks))
		for i, m := range marks {
			fractions[i] = m.Fraction
		}
		mark := tenth(mean(fractions) * 100)
		return &mark, basis, nil
	}
	r, err := rule(marks)
	switch {
	case errors.Is(err, ErrNoSummative):
		return whole(BasisCoursework)
	case errors.Is(err, ErrNoFormative):
		return whole(BasisTests)
	case errors.Is(err, ErrNoWork):
		return nil, BasisNone, nil
	case err != nil:
		return nil, "", err
	}
	if averaged[level] {
		return whole(BasisAverage)
	}
	return &r.Total, BasisBoth, nil
}

// averaged are the levels whose rule weighs every piece alike.
var averaged = map[string]bool{"Upper Primary": true, "Junior School": true, "Senior School": true}
