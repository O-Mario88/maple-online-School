package promotion

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/yearend"
)

const noteProgression = "class_progression"

// independentDue are the learners with no school whose curriculum's year has ended and who have not moved up from it,
// where their stage has a class after theirs. A stage's last class ends in a national examination, which decides what
// comes next, so nobody is moved past it here. One who chose their class after the year ended was not in it that year,
// unless they are catching up on it already.
const independentDue = `
	SELECT s.account_id, s.class_level_id, cl.name, n.id, n.name, y.year, y.starts, y.ends, y.catch_up, split_part(u.full_name, ' ', 1)
	  FROM account_setups s
	  JOIN accounts_user u ON u.id = s.account_id AND u.is_active AND u.role = 'student'
	  JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
	  JOIN curriculum_educationlevel el ON el.id = cl.level_id
	  JOIN curriculum_classlevel n ON n.level_id = cl.level_id AND n.offered AND n.internal_canonical_grade = cl.internal_canonical_grade + 1
	  JOIN LATERAL (SELECT t.year, min(t.starts_on) AS starts, max(t.ends_on) AS ends,
	              (SELECT min(x.starts_on) - 1 FROM curriculum_terms x WHERE x.track_id = el.track_id AND (x.level_id IS NULL OR x.level_id = el.id) AND x.year > t.year) AS catch_up FROM curriculum_terms t
	        WHERE t.track_id = el.track_id AND (t.level_id IS NULL OR t.level_id = el.id)
	        GROUP BY t.year HAVING max(t.ends_on) < $1::date ORDER BY t.year DESC LIMIT 1) y ON true
	 WHERE NOT EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
	                    WHERE e.student_id = s.account_id AND e.status = 'active' AND c.is_stream)
	   AND NOT EXISTS (SELECT 1 FROM independent_progressions p WHERE p.learner_id = s.account_id AND p.year = y.year AND p.moved_at IS NOT NULL)
	   AND ((s.updated_at AT TIME ZONE 'Africa/Kampala')::date <= y.ends
	        OR EXISTS (SELECT 1 FROM independent_progressions p WHERE p.learner_id = s.account_id AND p.from_level_id = s.class_level_id AND p.year = y.year))
	 ORDER BY s.account_id`

type independentYear struct {
	learner, from int64
	fromName      string
	to            int64
	toName        string
	year          int
	starts, ends  time.Time
	// catchUp is the last day work still counts for the year: the one before the next begins, nil where it isn't set yet.
	catchUp   *time.Time
	firstName string
}

// MoveIndependent moves every learner studying alone who meets Maple's targets for the year that ended to their next
// class, and keeps the others where they are with what is still to do, checked again each day with what they finish
// before the next year begins. today is an ISO day.
func MoveIndependent(ctx context.Context, pool *pgxpool.Pool, today string) (int, error) {
	rows, err := pool.Query(ctx, independentDue, today)
	if err != nil {
		return 0, fmt.Errorf("learners whose year ended: %w", err)
	}
	due, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (independentYear, error) {
		var d independentYear
		return d, row.Scan(&d.learner, &d.from, &d.fromName, &d.to, &d.toName, &d.year, &d.starts, &d.ends, &d.catchUp, &d.firstName)
	})
	if err != nil {
		return 0, fmt.Errorf("learners whose year ended: %w", err)
	}
	moved := 0
	for _, d := range due {
		until := today
		if d.catchUp != nil {
			until = min(today, d.catchUp.Format(time.DateOnly))
		}
		e, err := independentEvidence(ctx, pool, d.learner, d.from, d.year, d.starts, until)
		if err != nil {
			return moved, err
		}
		up, err := d.settle(ctx, pool, e)
		if err != nil {
			return moved, err
		}
		if up {
			moved++
		}
	}
	return moved, nil
}

// independentEvidence reads the year of a learner with no school from the work Maple marked: each subject's result by
// its curriculum's own rule, and the outcomes assessed. A compulsory subject with no result yet has no mark.
func independentEvidence(ctx context.Context, pool *pgxpool.Pool, learner, level int64, year int, starts time.Time, today string) (Evidence, error) {
	rec, err := yearend.YearUntil(ctx, pool, learner, level, year, today, today)
	if err != nil {
		return Evidence{}, err
	}
	e := Evidence{Compulsory: []SubjectMark{}, Critical: []string{}}
	marks := map[int64]float64{}
	sum := 0.0
	for _, s := range rec.Subjects {
		if s.Result == nil {
			continue
		}
		marks[s.ID] = s.Result.Total
		if s.Result.AverageWeight != nil {
			marks[s.ID] = *s.Result.AverageWeight * 100 / topWeight
		}
		sum += marks[s.ID]
	}
	if len(marks) > 0 {
		average := sum / float64(len(marks))
		e.Average = &average
	}
	rows, err := pool.Query(ctx, `SELECT DISTINCT s.id, s.name FROM account_setup_subjects a JOIN curriculum_subject s ON s.id = a.subject_id
		JOIN curriculum_subjectcombination x ON x.subject_id = s.id AND x.class_level_id = $2 AND x.is_core WHERE a.account_id = $1 ORDER BY s.name, s.id`, learner, level)
	if err != nil {
		return Evidence{}, fmt.Errorf("the learner's compulsory subjects: %w", err)
	}
	compulsory, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (SubjectMark, error) {
		var m SubjectMark
		err := row.Scan(&m.SubjectID, &m.Name)
		if mark, ok := marks[m.SubjectID]; ok {
			m.Mark = &mark
		}
		return m, err
	})
	if err != nil {
		return Evidence{}, fmt.Errorf("the learner's compulsory subjects: %w", err)
	}
	e.Compulsory = append(e.Compulsory, compulsory...)
	scope := Scope{From: starts, To: endOf(today), Learners: []int64{learner}}
	for _, c := range compulsory {
		scope.Compulsory = append(scope.Compulsory, c.SubjectID)
	}
	out := map[int64]Evidence{learner: e}
	if err := readOutcomes(ctx, pool, scope, out); err != nil {
		return Evidence{}, err
	}
	return out[learner], nil
}

// topWeight is the highest grade weight of Advanced Secondary's constructs.
const topWeight = 5

// endOf is the moment after an ISO day ends in Uganda.
func endOf(day string) time.Time {
	d, err := time.ParseInLocation(time.DateOnly, day, schoolday.Zone)
	if err != nil {
		return time.Now()
	}
	return d.AddDate(0, 0, 1)
}

// settle keeps the year's outcome, and moves the learner when they met the targets. The family is told when a learner
// moves, and once when they have more to do.
func (d independentYear) settle(ctx context.Context, pool *pgxpool.Pool, e Evidence) (bool, error) {
	suggested := Starting.Recommend(e)
	goes, _ := suggested.Goes()
	up := goes == Up
	evidence, err := json.Marshal(e)
	if err != nil {
		return false, fmt.Errorf("the year's evidence: %w", err)
	}
	moved := false
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if up {
			if moved, err = MoveSetup(ctx, tx, d.learner, d.from, d.to); err != nil || !moved {
				return err // not moved: they changed class themselves since
			}
		}
		var first bool
		if err := tx.QueryRow(ctx, `INSERT INTO independent_progressions (learner_id, from_level_id, to_level_id, year, suggested, evidence, moved_at)
			VALUES ($1, $2, CASE WHEN $3 THEN $4::bigint END, $5, $6, $7, CASE WHEN $3 THEN now() END)
			ON CONFLICT (learner_id, from_level_id, year) DO UPDATE SET to_level_id = EXCLUDED.to_level_id, suggested = EXCLUDED.suggested, evidence = EXCLUDED.evidence,
				moved_at = EXCLUDED.moved_at, checked_at = now() RETURNING xmax = 0`, d.learner, d.from, up, d.to, d.year, suggested, string(evidence)).Scan(&first); err != nil {
			return fmt.Errorf("keep the year's outcome: %w", err)
		}
		if !up && !first {
			return nil
		}
		return d.tell(ctx, tx, up, e)
	})
	return moved, err
}

// tell says which class the learner is in now, and why.
func (d independentYear) tell(ctx context.Context, tx pgx.Tx, up bool, e Evidence) error {
	if up {
		return Tell(ctx, tx, d.learner, noteProgression,
			Words{Title: "You have moved up to " + d.toName, Body: fmt.Sprintf("You met Maple's targets for %s. The work of %d stays in your records.", d.fromName, d.year)},
			Words{Title: d.firstName + " has moved up to " + d.toName, Body: fmt.Sprintf("They met Maple's targets for %s. The work of %d stays in their records.", d.fromName, d.year)})
	}
	why := fmt.Sprintf("Some of %d's work is not done yet, and it is not counted as zero.", d.year)
	if e.Average != nil && shown(*e.Average) < Starting.Average {
		why = fmt.Sprintf("The year's average is %d%%, and moving up needs %d%%.", shown(*e.Average), Starting.Average)
	}
	return Tell(ctx, tx, d.learner, noteProgression,
		Words{Title: fmt.Sprintf("You stay in %s a little longer", d.fromName), Body: why + " Progress shows what to work on."},
		Words{Title: fmt.Sprintf("%s stays in %s a little longer", d.firstName, d.fromName), Body: why + " Academics shows what they can work on."})
}

// MoveSetup takes a learner's own set-up from one class to the next, when that is where it stands. It keeps the subjects
// the new class also has, and adds those everyone in it takes.
func MoveSetup(ctx context.Context, tx pgx.Tx, learner, from, to int64) (bool, error) {
	tag, err := tx.Exec(ctx, `UPDATE account_setups SET class_level_id = $3, updated_at = now() WHERE account_id = $1 AND class_level_id = $2`, learner, from, to)
	if err != nil {
		return false, fmt.Errorf("move the learner up: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}
	if _, err := tx.Exec(ctx, `DELETE FROM account_setup_subjects a WHERE a.account_id = $1
		AND NOT EXISTS (SELECT 1 FROM curriculum_subjectcombination x WHERE x.class_level_id = $2 AND x.subject_id = a.subject_id)`, learner, to); err != nil {
		return false, fmt.Errorf("leave the old class's subjects: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO account_setup_subjects (account_id, subject_id) SELECT DISTINCT $1::bigint, x.subject_id FROM curriculum_subjectcombination x
		WHERE x.class_level_id = $2 AND x.is_core ON CONFLICT DO NOTHING`, learner, to); err != nil {
		return false, fmt.Errorf("take the new class's subjects: %w", err)
	}
	return true, nil
}
