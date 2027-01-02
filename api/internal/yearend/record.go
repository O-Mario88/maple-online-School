package yearend

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
)

// SubjectYear is one subject's year: the terms with assessed work in it and, once both parts have some, its result.
type SubjectYear struct {
	ID     int64   `json:"id"`
	Name   string  `json:"name"`
	Terms  []int   `json:"terms"`
	Result *Result `json:"result"`
}

// Record is an independent learner's year at a class level. The year has ended the day after its last term does,
// and is complete once it has ended and every subject the learner studied has assessed work in every term and a
// result.
type Record struct {
	Year     int           `json:"year"`
	Terms    []Term        `json:"terms"`
	Subjects []SubjectYear `json:"subjects"`
	Ended    bool          `json:"ended"`
	Complete bool          `json:"complete"`
}

// activityScore is an assessment's score from 0 to 1: the rubric's marks where every criterion was given its marks, as a
// teacher who marked 9 of 10 means 9 of 10, and otherwise Maple's three levels read as 1, 2 and 3 out of 3.
const activityScore = `SELECT CASE WHEN bool_and(c.marks IS NOT NULL AND COALESCE(r.max_marks, 0) > 0)
	THEN least(1, sum(c.marks)::float8 / sum(r.max_marks))
	ELSE avg(CASE c.level WHEN 'further_practice' THEN 1 WHEN 'developing' THEN 2 ELSE 3 END)::float8 / 3 END
	FROM activity_assessment_criteria c JOIN assessment_rubric_criteria r ON r.id = c.criterion_id`

// yearWork is the learner's assessed work handed in between the year's first and last day, with the day it was handed
// in, so work marked after its term still counts in it: marked tests and assignments (by their topic's subject) and
// the latest assessment of each Activity of Integration, project or practical (activityScore).
const yearWork = `
	SELECT s.id, s.name, CASE WHEN a.type = 'assignment' THEN 'assignment' ELSE 'test' END,
	       least(1, greatest(0, g.score::float8 / a.max_score::float8)), to_char(sub.submitted_at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM-DD')
	FROM assessments_submission sub
	JOIN assessments_assessment a ON a.id = sub.assessment_id AND a.max_score > 0
	JOIN grading_graderecord g ON g.submission_id = sub.id
	JOIN curriculum_topic t ON t.id = a.topic_id AND t.class_level_id = $2
	JOIN curriculum_subject s ON s.id = t.subject_id
	WHERE sub.student_id = $1 AND (sub.submitted_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3::date AND $4::date
	UNION ALL
	SELECT s.id, s.name, CASE la.kind WHEN 'project' THEN 'project' ELSE 'activity' END,
	       (` + activityScore + ` WHERE c.assessment_id = x.id)::float8,
	       to_char(at.submitted_at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM-DD')
	FROM activity_attempts at
	JOIN learning_activities la ON la.id = at.activity_id AND la.class_level_id = $2 AND NOT la.follow_up_only
	JOIN curriculum_subject s ON s.id = la.subject_id
	JOIN LATERAL (SELECT id, outcome, assessed_at FROM activity_assessments WHERE attempt_id = at.id
	              ORDER BY assessed_at DESC, id DESC LIMIT 1) x ON x.outcome = 'assessed'
	WHERE at.learner_id = $1 AND (at.submitted_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3::date AND $4::date
	  AND EXISTS (SELECT 1 FROM activity_assessment_criteria WHERE assessment_id = x.id)`

// Year is learner's record of year at classLevel as it stands on today (an ISO day). Work handed in during the holiday
// after a term is that term's; work outside the year's terms isn't the year's.
func Year(ctx context.Context, pool *pgxpool.Pool, learner, classLevel int64, year int, today string) (Record, error) {
	return YearUntil(ctx, pool, learner, classLevel, year, today, "")
}

// YearUntil is the year's record with the work handed in up to an ISO day after it ended, which is how a learner
// catches up. No day, or one before the year's end, is the year itself.
func YearUntil(ctx context.Context, pool *pgxpool.Pool, learner, classLevel int64, year int, today, until string) (Record, error) {
	var (
		level     int64
		levelName string
	)
	if err := pool.QueryRow(ctx, `SELECT c.level_id, l.name FROM curriculum_classlevel c JOIN curriculum_educationlevel l ON l.id = c.level_id
		WHERE c.id = $1`, classLevel).Scan(&level, &levelName); err != nil {
		return Record{}, fmt.Errorf("the class level: %w", err)
	}
	terms, err := TermsFor(ctx, pool, level, year)
	if err != nil {
		return Record{}, err
	}
	rec := Record{Year: year, Terms: terms, Subjects: []SubjectYear{}}
	if len(terms) == 0 {
		return rec, nil
	}
	last := terms[len(terms)-1]
	rec.Ended = today > last.Ends
	until = max(until, last.Ends)
	rows, err := pool.Query(ctx, yearWork, learner, classLevel, terms[0].Starts, until)
	if err != nil {
		return Record{}, fmt.Errorf("the year's work: %w", err)
	}
	defer rows.Close()
	type piece struct {
		mark Mark
		term int
	}
	names := map[int64]string{}
	work := map[int64][]piece{}
	for rows.Next() {
		var (
			subject  int64
			name     string
			kind     string
			fraction float64
			day      string
		)
		if err := rows.Scan(&subject, &name, &kind, &fraction, &day); err != nil {
			return Record{}, fmt.Errorf("a piece of the year's work: %w", err)
		}
		names[subject] = name
		work[subject] = append(work[subject], piece{Mark{Kind: Kind(kind), Fraction: fraction}, termOf(terms, day)})
	}
	if err := rows.Err(); err != nil {
		return Record{}, fmt.Errorf("the year's work: %w", err)
	}
	rec.Complete = rec.Ended
	for id, pieces := range work {
		s := SubjectYear{ID: id, Name: names[id], Terms: []int{}}
		seen := map[int]bool{}
		marks := make([]Mark, 0, len(pieces))
		for _, p := range pieces {
			marks = append(marks, p.mark)
			if !seen[p.term] {
				seen[p.term] = true
				s.Terms = append(s.Terms, p.term)
			}
		}
		sort.Ints(s.Terms)
		if levelName == advancedSecondary {
			if s.Result, err = constructYear(ctx, pool, learner, classLevel, id, terms[0].Starts, until); err != nil {
				return Record{}, err
			}
		} else if rule := rules[levelName]; rule != nil {
			if r, err := rule(marks); err == nil {
				s.Result = &r
			} else if !errors.Is(err, ErrNoSummative) && !errors.Is(err, ErrNoFormative) && !errors.Is(err, ErrNoWork) {
				return Record{}, err
			}
		}
		rec.Complete = rec.Complete && s.Result != nil && len(s.Terms) == len(terms)
		rec.Subjects = append(rec.Subjects, s)
	}
	rec.Complete = rec.Complete && len(rec.Subjects) > 0
	sort.Slice(rec.Subjects, func(i, j int) bool { return rec.Subjects[i].Name < rec.Subjects[j].Name })
	return rec, nil
}

// rules are the year-end rules by education level. Primary follows Lower Secondary's, as Maple's own until NCDC
// publishes one, and Kenya's levels average the year on KNEC's levels (Edwin, 23 Dec 2026). Advanced Secondary is
// graded on its constructs (constructYear). A level without a rule shows its work and no result.
var rules = map[string]func([]Mark) (Result, error){
	"Lower Secondary": LowerSecondaryYear,
	"Primary":         LowerSecondaryYear,
	"Upper Primary":   KenyaYear,
	"Junior School":   KenyaYear,
	"Senior School":   KenyaYear,
}

// termOf is the number of the term day falls in, or in whose following holiday it falls; day is within the year.
func termOf(terms []Term, day string) int {
	n := terms[0].Number
	for _, t := range terms {
		if day >= t.Starts {
			n = t.Number
		}
	}
	return n
}

const advancedSecondary = "Advanced Secondary"

// constructWork is the learner's Activities of Integration in a subject on each construct, handed in between the
// year's first and last day, whose latest assessment scored their bases: how many, their scores added and their bases
// counted, as the construct record combines them.
const constructWork = `
	SELECT a.construct_id, count(*)::int, sum(x.total)::int, sum(cardinality(x.basis_scores))::int
	FROM activity_attempts at
	JOIN learning_activities a ON a.id = at.activity_id AND a.kind = 'integration' AND a.construct_id IS NOT NULL
	  AND a.class_level_id = $2 AND a.subject_id = $3 AND NOT a.follow_up_only
	JOIN LATERAL (SELECT y.outcome, y.basis_scores, (SELECT sum(v) FROM unnest(y.basis_scores) v)::int AS total
	              FROM activity_assessments y WHERE y.attempt_id = at.id ORDER BY y.assessed_at DESC, y.id DESC LIMIT 1) x
	  ON x.outcome = 'assessed' AND cardinality(x.basis_scores) > 0
	WHERE at.learner_id = $1 AND (at.submitted_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $4::date AND $5::date
	GROUP BY a.construct_id`

// constructYear is an Advanced Secondary subject's year on the new curriculum's Assessment Framework: the year's
// Activities of Integration give each of the subject's constructs a performance level and grade weight, and once every
// construct has one their average gives the letter grade (Tables 5 and 6). Without that, there is no result yet.
func constructYear(ctx context.Context, pool *pgxpool.Pool, learner, classLevel, subject int64, from, to string) (*Result, error) {
	rows, err := pool.Query(ctx, constructWork, learner, classLevel, subject, from, to)
	if err != nil {
		return nil, fmt.Errorf("the year's constructs: %w", err)
	}
	scores := map[int64]activities.ConstructScore{}
	ids := []int64{}
	for rows.Next() {
		var (
			id int64
			sc activities.ConstructScore
		)
		if err := rows.Scan(&id, &sc.Activities, &sc.Total, &sc.Bases); err != nil {
			rows.Close()
			return nil, fmt.Errorf("a construct's year: %w", err)
		}
		scores[id] = sc
		ids = append(ids, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("the year's constructs: %w", err)
	}
	if len(ids) == 0 {
		return nil, nil
	}
	// Every construct of the subject on the curriculum the scored activities follow.
	crows, err := pool.Query(ctx, `SELECT DISTINCT c2.id, c2.number, c2.name FROM curriculum_assessment_constructs c
		JOIN curriculum_assessment_constructs c2 ON c2.version_id = c.version_id AND c2.subject_id = c.subject_id
		WHERE c.id = ANY($1) ORDER BY c2.number, c2.id`, ids)
	if err != nil {
		return nil, fmt.Errorf("the subject's constructs: %w", err)
	}
	defer crows.Close()
	var constructs []activities.RecordConstruct
	for crows.Next() {
		var k activities.RecordConstruct
		var number int16
		if err := crows.Scan(&k.ID, &number, &k.Name); err != nil {
			return nil, fmt.Errorf("a construct: %w", err)
		}
		k.Number = int32(number)
		constructs = append(constructs, k)
	}
	if err := crows.Err(); err != nil {
		return nil, fmt.Errorf("the subject's constructs: %w", err)
	}
	record := activities.BuildRecord(constructs, scores, nil)
	if record.Grade == "" {
		return nil, nil
	}
	return &Result{Grade: record.Grade, AverageWeight: record.AverageWeight}, nil
}
