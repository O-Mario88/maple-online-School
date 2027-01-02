package laterchecks

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Of is a school's policy, or Maple's where it has set none.
func Of(ctx context.Context, db dbgen.DBTX, school int64) (Policy, error) {
	p := Policy{}
	err := db.QueryRow(ctx, `SELECT version, days, end_of_term FROM later_check_policies WHERE school_id = $1 ORDER BY version DESC LIMIT 1`, school).
		Scan(&p.Version, &p.Days, &p.EndOfTerm)
	if errors.Is(err, pgx.ErrNoRows) {
		return Maple, nil
	}
	if err != nil {
		return Policy{}, fmt.Errorf("the school's later checks: %w", err)
	}
	return p, nil
}

// For is when a learner is asked to show a skill again: their school's days and terms, or Maple's days and the terms of
// the curriculum they chose.
func For(ctx context.Context, db dbgen.DBTX, learner int64) (Schedule, error) {
	var school int64
	err := db.QueryRow(ctx, `SELECT c.institution_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id IS NOT NULL ORDER BY c.is_stream DESC, e.id DESC LIMIT 1`, learner).Scan(&school)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Schedule{}, fmt.Errorf("the learner's school: %w", err)
	}
	s := Schedule{Policy: Maple}
	if school != 0 {
		if s.Policy, err = Of(ctx, db, school); err != nil {
			return Schedule{}, err
		}
	}
	rows, err := db.Query(ctx, `
		SELECT t.end_date FROM scheduling_academicterm t WHERE t.institution_id = $2
		UNION
		SELECT t.ends_on FROM account_setups u JOIN curriculum_classlevel l ON l.id = u.class_level_id JOIN curriculum_educationlevel e ON e.id = l.level_id
		JOIN curriculum_terms t ON t.track_id = e.track_id AND (t.level_id IS NULL OR t.level_id = e.id) WHERE u.account_id = $1 AND $2 = 0
		ORDER BY 1`, learner, school)
	if err != nil {
		return Schedule{}, fmt.Errorf("the learner's terms: %w", err)
	}
	s.TermEnds, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Day, error) {
		var on time.Time // a date, read as midnight UTC
		err := r.Scan(&on)
		return Day(on.Unix() / secondsADay), err
	})
	if err != nil {
		return Schedule{}, fmt.Errorf("the learner's terms: %w", err)
	}
	return s, nil
}

// WorkOn is the learner's own work on the topics, oldest first: what teachers marked, unless it was done with help or by
// a team, and the exercises Maple marked. Work a learner checked themselves, and a set that only found where they
// started, say nothing here.
func WorkOn(ctx context.Context, db dbgen.DBTX, learner int64, topics []int64) ([]Work, error) {
	rows, err := db.Query(ctx, `
		SELECT o.topic_id, e.worked_at AS at, e.id, e.level = 'demonstrating', true
		FROM competency_evidence_work e JOIN curriculum_topiccompetency o ON o.id = e.competency_id
		WHERE e.learner_id = $1 AND o.topic_id = ANY($2) AND e.superseded_at IS NULL AND e.source_kind <> 'project' AND NOT e.helped
		UNION ALL
		SELECT x.topic_id, a.submitted_at, a.id, a.score * 100 >= $3::int * a.max_score, row_number() OVER (PARTITION BY a.exercise_id ORDER BY a.id) = 1
		FROM exercise_attempts a JOIN exercises x ON x.id = a.exercise_id
		WHERE a.learner_id = $1 AND x.topic_id = ANY($2) AND a.checked AND a.self_checks = '{}' AND NOT a.diagnostic
		ORDER BY at, 3`, learner, topics, bands.ReadyFrom)
	if err != nil {
		return nil, fmt.Errorf("the learner's work by topic: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (w Work, err error) {
		var at time.Time
		var id int64
		err = r.Scan(&w.Topic, &at, &id, &w.Good, &w.First)
		w.On = DayOf(at)
		return w, err
	})
	if err != nil {
		return nil, fmt.Errorf("the learner's work by topic: %w", err)
	}
	return out, nil
}

// Save keeps a school's own days as its next version.
func Save(ctx context.Context, tx pgx.Tx, school, by int64, p Policy) error {
	// One save at a time, so two never take the same version.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM institutions_institution WHERE id = $1 FOR UPDATE`, school); err != nil {
		return fmt.Errorf("hold the school's later checks: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO later_check_policies (school_id, version, days, end_of_term, set_by)
		SELECT $1, COALESCE(max(version), 0) + 1, $2, $3, $4 FROM later_check_policies WHERE school_id = $1`, school, p.Days, p.EndOfTerm, by); err != nil {
		return fmt.Errorf("keep the school's later checks: %w", err)
	}
	return nil
}

// Problem is what is wrong with the days a school typed, or empty.
func (p Policy) Problem() string {
	if len(p.Days) == 0 || len(p.Days) > 6 {
		return "Choose between one and six days."
	}
	for i, d := range p.Days {
		switch {
		case d < 1 || d > 365:
			return "Each check is from 1 to 365 days after the skill is first shown."
		case i > 0 && d <= p.Days[i-1]:
			return "Each check comes later than the one before it."
		}
	}
	return ""
}
