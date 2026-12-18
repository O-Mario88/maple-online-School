package main

// The rest of each class hands in the design teacher's work. The sample's work is set for whole classes, but its
// sample shows only the hand-ins it draws (three for Problem Set 1, eight for the impact quiz). On real records
// everyone else in those classes would then be flagged for missing work, where the teacher's home shows five
// learners flagged for their marks alone. So each other learner in a class the work is set for hands it in a day
// before it was due, and it is marked within the 48 hours Earnings counts as on time. The sample's own hand-ins,
// such as Problem Set 1's three still waiting, are left as they are.

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	handInLead  = 24 * time.Hour
	markingLag  = 24 * time.Hour
	markedSince = time.Hour // marked at least this long before now
	scoreFloor  = 55
	scoreSpread = 40
)

// handInTimes is when a classmate handed work in and when it was marked: a day before it was due, and a day after
// it was due or an hour before now, whichever is sooner.
func handInTimes(due, now time.Time) (handed, marked time.Time) {
	marked = due.Add(markingLag)
	if latest := now.Add(-markedSince); marked.After(latest) {
		marked = latest
	}
	return due.Add(-handInLead), marked
}

// handInScore is a classmate's mark out of 100, spread by who they are so the class isn't all one mark.
func handInScore(student int64) int {
	return scoreFloor + int(student*7%scoreSpread)
}

// handInClassWork hands in and marks, for each other learner in its classes, the design teacher's published work
// that was due more than an hour ago. It is repeatable: a learner who handed the work in already is left alone.
func handInClassWork(ctx context.Context, pool *pgxpool.Pool, teacherEmail string, now time.Time) (int, error) {
	rows, err := pool.Query(ctx, `SELECT a.id, a.due_at FROM assessments_assessment a
		JOIN accounts_user u ON u.id = a.created_by_id
		WHERE u.email = $1 AND a.is_published AND a.due_at < $2
		  AND EXISTS (SELECT 1 FROM assessment_classes t WHERE t.assessment_id = a.id)
		ORDER BY a.id`, teacherEmail, now.Add(-markedSince))
	if err != nil {
		return 0, fmt.Errorf("the teacher's work: %w", err)
	}
	type work struct {
		id  int64
		due time.Time
	}
	var all []work
	for rows.Next() {
		var w work
		if err := rows.Scan(&w.id, &w.due); err != nil {
			rows.Close()
			return 0, err
		}
		all = append(all, w)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	total := 0
	for _, w := range all {
		handed, marked := handInTimes(w.due, now)
		n, err := handIn(ctx, pool, w.id, handed, marked)
		if err != nil {
			return total, fmt.Errorf("work %d: %w", w.id, err)
		}
		total += n
	}
	return total, nil
}

func handIn(ctx context.Context, pool *pgxpool.Pool, assessment int64, handed, marked time.Time) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `SELECT DISTINCT e.student_id FROM assessment_classes t
		LEFT JOIN teacher_class_spaces sp ON sp.id = t.space_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = COALESCE(t.class_id, sp.class_id) AND e.status = 'active'
		WHERE t.assessment_id = $1
		  AND NOT EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = $1 AND s.student_id = e.student_id)
		ORDER BY e.student_id`, assessment)
	if err != nil {
		return 0, err
	}
	var learners []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		learners = append(learners, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	for _, learner := range learners {
		score := handInScore(learner)
		var sub int64
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('graded', $1, '{}', $2, $3, $4) RETURNING id`, handed, score, assessment, learner).Scan(&sub); err != nil {
			return 0, fmt.Errorf("a hand-in: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', $2, $3)`,
			score, marked, sub); err != nil {
			return 0, fmt.Errorf("a mark: %w", err)
		}
	}
	return len(learners), tx.Commit(ctx)
}
