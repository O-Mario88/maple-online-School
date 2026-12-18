package main

// The design learner's Assignments list (mock learner.assignments): his S3 work in his classes, each falling
// due, kept as a draft or handed in when its label says, counted from today. His marked work is handed in one
// piece on each day of his home's streak (learner.learnerDashboard), today first, so the home's streak and
// marked count come from it; its "Marked …" labels are what the list shows on the day the sample was drawn.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type sampleLearnerWork struct {
	Title    string   `json:"title"`
	Subject  string   `json:"subject"`
	Due      string   `json:"due"`
	State    string   `json:"state"`
	Max      float64  `json:"max"`
	Score    *float64 `json:"score"`
	Feedback string   `json:"feedback"`
}

type learnerWorkSeed struct {
	title, level, subject, topic, state, feedback string
	max                                           float64
	score                                         *float64
	setAt                                         time.Time
	dueAt, draftAt, submittedAt, markedAt         *time.Time
}

const (
	// A named due day is at least this many days off, so it isn't read as today or tomorrow.
	namedDueMinDays = 2
	// Handed-in work is set this long before it was handed in.
	workSetBeforeHandIn = 3 * 24 * time.Hour
	// Marked work is handed in in the morning and marked in the afternoon of the same day.
	markedHandInAt = "08:00"
	markedAt       = "15:00"
	// The draft was last saved this long ago.
	draftSavedAgo = 20 * time.Hour
	weekDays      = 7
)

var shortWeekdays = map[string]time.Weekday{"Sun": time.Sunday, "Mon": time.Monday, "Tue": time.Tuesday, "Wed": time.Wednesday,
	"Thu": time.Thursday, "Fri": time.Friday, "Sat": time.Saturday}

// dayAt is the day offset days from now, at the clock time hh:mm, in Kampala.
func dayAt(now time.Time, offset int, clock string) (time.Time, error) {
	at, err := time.Parse("15:04", strings.TrimSpace(clock))
	if err != nil {
		return time.Time{}, fmt.Errorf("the time %q: %w", clock, err)
	}
	local := now.In(kampalaZone()).AddDate(0, 0, offset)
	return time.Date(local.Year(), local.Month(), local.Day(), at.Hour(), at.Minute(), 0, 0, local.Location()), nil
}

// nextWeekday is how many days from now the weekday falls, at least min days off.
func nextWeekday(now time.Time, day time.Weekday, min int) int {
	today := now.In(kampalaZone()).Weekday()
	off := (int(day) - int(today) + weekDays) % weekDays
	for off < min {
		off += weekDays
	}
	return off
}

// lastWeekday is how many days ago the weekday fell, at least min days ago.
func lastWeekday(now time.Time, day time.Weekday, min int) int {
	today := now.In(kampalaZone()).Weekday()
	ago := (int(today) - int(day) + weekDays) % weekDays
	for ago < min {
		ago += weekDays
	}
	return ago
}

func ptr[T any](v T) *T { return &v }

// placeDue reads an open piece of work's due label: "Tomorrow · 08:00", "Today · 17:00" or "Fri 24 Oct · 23:59".
func placeDue(label string, now time.Time) (time.Time, error) {
	day, clock, ok := strings.Cut(label, "·")
	if !ok {
		return time.Time{}, fmt.Errorf("the due label %q has no time", label)
	}
	word := strings.Fields(day)
	if len(word) == 0 {
		return time.Time{}, fmt.Errorf("the due label %q has no day", label)
	}
	switch word[0] {
	case "Today":
		return dayAt(now, 0, clock)
	case "Tomorrow":
		return dayAt(now, 1, clock)
	}
	wd, ok := shortWeekdays[word[0]]
	if !ok {
		return time.Time{}, fmt.Errorf("the due label %q names no day", label)
	}
	return dayAt(now, nextWeekday(now, wd, namedDueMinDays), clock)
}

// learnerWorkFromExport places the sample's work, its marked work across the streak's days.
func learnerWorkFromExport(raw json.RawMessage, streak int, now time.Time) ([]learnerWorkSeed, error) {
	var sample []sampleLearnerWork
	if err := json.Unmarshal(raw, &sample); err != nil {
		return nil, fmt.Errorf("the sample assignments: %w", err)
	}
	if len(sample) == 0 {
		return nil, errors.New("the sample has no assignments")
	}
	graded := 0
	for _, s := range sample {
		if s.State == "graded" {
			graded++
		}
	}
	handIns := markedDays(streak, graded)
	out := make([]learnerWorkSeed, 0, len(sample))
	for i, s := range sample {
		w, err := placeLearnerWork(s, now)
		if err != nil {
			return nil, fmt.Errorf("the assignment %q: %w", s.Title, err)
		}
		if s.State == "graded" {
			if err := placeMarked(&w, handIns[0], now); err != nil {
				return nil, fmt.Errorf("the assignment %q: %w", s.Title, err)
			}
			handIns = handIns[1:]
		}
		// Open work is set within the last hours, newest first as the sample lists it.
		w.setAt = now.Add(-time.Duration(i+1) * time.Hour)
		if w.submittedAt != nil {
			w.setAt = w.submittedAt.Add(-workSetBeforeHandIn)
		}
		if i > 0 && !w.setAt.Before(out[i-1].setAt) {
			w.setAt = out[i-1].setAt.Add(-time.Hour)
		}
		out = append(out, w)
	}
	return out, nil
}

func placeLearnerWork(s sampleLearnerWork, now time.Time) (learnerWorkSeed, error) {
	parts := strings.Split(s.Subject, " · ")
	if len(parts) < 2 || s.Max <= 0 {
		return learnerWorkSeed{}, fmt.Errorf("%q isn't a class level, subject and topic", s.Subject)
	}
	w := learnerWorkSeed{title: s.Title, level: parts[0], subject: parts[1], state: s.State, max: s.Max, score: s.Score, feedback: s.Feedback}
	if len(parts) > 2 {
		w.topic = parts[2]
	}
	switch s.State {
	case "due":
		due, err := placeDue(s.Due, now)
		if err != nil {
			return w, err
		}
		w.dueAt = &due
	case "draft":
		wd, ok := shortWeekdays[strings.TrimSpace(s.Due)]
		if !ok {
			return w, fmt.Errorf("a draft's label %q names no day", s.Due)
		}
		due, err := dayAt(now, nextWeekday(now, wd, 0), "23:59")
		if err != nil {
			return w, err
		}
		w.dueAt, w.draftAt = &due, ptr(now.Add(-draftSavedAgo))
	case "submitted":
		wd, ok := shortWeekdays[strings.TrimSpace(strings.TrimPrefix(s.Due, "Submitted"))]
		if !ok {
			return w, fmt.Errorf("a handed-in label %q names no day", s.Due)
		}
		at, err := dayAt(now, -lastWeekday(now, wd, namedDueMinDays), "16:30")
		if err != nil {
			return w, err
		}
		w.submittedAt, w.dueAt = &at, ptr(at.Add(time.Hour))
	case "graded":
		if s.Score == nil {
			return w, errors.New("marked work has no score")
		}
	default:
		return w, fmt.Errorf("the state %q", s.State)
	}
	return w, nil
}

// homeAgreesWithWork checks the learner home's sample summarises the Assignments sample: its marked and
// to-do counts are the list's, and each piece of work it shows is on the list.
func homeAgreesWithWork(home sampleLearnerHome, work []learnerWorkSeed) error {
	marked, open := 0, 0
	titles := make(map[string]bool, len(work))
	for _, w := range work {
		titles[w.title] = true
		switch {
		case w.markedAt != nil:
			marked++
		case w.submittedAt == nil:
			open++
		}
	}
	if marked != home.Marked {
		return fmt.Errorf("the sample assignments have %d pieces of marked work but the learner home counts %d", marked, home.Marked)
	}
	if open != home.ToDo {
		return fmt.Errorf("the sample assignments have %d pieces of work to do but the learner home counts %d", open, home.ToDo)
	}
	for _, w := range home.Work {
		if !titles[w.Title] {
			return fmt.Errorf("the learner home shows %q, which isn't in the sample assignments", w.Title)
		}
	}
	return nil
}

// placeMarked hands marked work in daysAgo days ago in the morning and marks it that afternoon, or by now.
func placeMarked(w *learnerWorkSeed, daysAgo int, now time.Time) error {
	handed, err := dayAt(now, -daysAgo, markedHandInAt)
	if err != nil {
		return err
	}
	marked, err := dayAt(now, -daysAgo, markedAt)
	if err != nil {
		return err
	}
	if handed.After(now) {
		handed = now.Add(-time.Hour)
	}
	if marked.After(now) {
		marked = now
	}
	w.submittedAt, w.markedAt, w.dueAt = &handed, &marked, ptr(handed.Add(time.Hour))
	return nil
}

// seedLearnerWork stores the design learner's sample assignments in his classes of their subjects.
func seedLearnerWork(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		Assignments json.RawMessage   `json:"assignments"`
		Home        sampleLearnerHome `json:"learnerDashboard"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.Assignments) == 0 {
		return 0, fmt.Errorf("the export has no sample assignments: %v", err)
	}
	work, err := learnerWorkFromExport(learner.Assignments, learner.Home.Streak.Days, now)
	if err != nil {
		return 0, err
	}
	if err := homeAgreesWithWork(learner.Home, work); err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var id int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&id); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		for _, w := range work {
			if err := storeLearnerWork(ctx, tx, id, w); err != nil {
				return fmt.Errorf("the assignment %q: %w", w.title, err)
			}
		}
		return nil
	})
	return len(work), err
}

// clearSampleWork takes away an earlier run's copy of the work (by its title and teacher), so a second run
// replaces it rather than adding another.
func clearSampleWork(ctx context.Context, tx pgx.Tx, title string, teacher int64) error {
	const mine = `SELECT id FROM assessments_assessment WHERE title = $1 AND created_by_id = $2`
	for _, q := range []string{
		`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE assessment_id IN (` + mine + `))`,
		`DELETE FROM assessments_submission WHERE assessment_id IN (` + mine + `)`,
		`DELETE FROM assessments_assessment WHERE id IN (` + mine + `)`,
	} {
		if _, err := tx.Exec(ctx, q, title, teacher); err != nil {
			return fmt.Errorf("clear an earlier copy: %w", err)
		}
	}
	return nil
}

func storeLearnerWork(ctx context.Context, tx pgx.Tx, learner int64, w learnerWorkSeed) error {
	var class, teacher, topic int64
	err := tx.QueryRow(ctx, `
		SELECT c.id, c.teacher_id, COALESCE(tp.id, 0)
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		JOIN curriculum_subject sj ON sj.id = isub.subject_id
		LEFT JOIN curriculum_topic tp ON tp.subject_id = sj.id AND tp.class_level_id = l.id AND tp.name = $4
		WHERE e.student_id = $1 AND e.status = 'active' AND l.name = $2 AND sj.name = $3
		ORDER BY c.id LIMIT 1`, learner, w.level, w.subject, w.topic).Scan(&class, &teacher, &topic)
	if err != nil {
		return fmt.Errorf("the learner's %s %s class: %w", w.level, w.subject, err)
	}
	if w.topic != "" && topic == 0 {
		return fmt.Errorf("no %s %s topic %q", w.level, w.subject, w.topic)
	}
	if err := clearSampleWork(ctx, tx, w.title, teacher); err != nil {
		return err
	}
	var topicID any
	if topic != 0 {
		topicID = topic
	}
	var assessment int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, topic_id)
		VALUES ($1, $2, $3, $4, $5, 'Complete the work as set and hand it in by the due time.', true, $6, $7, $8) RETURNING id`,
		assessmentKind, assessmentSource, w.max, w.setAt, teacher, w.title, w.dueAt, topicID).Scan(&assessment); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, assessment, class); err != nil {
		return err
	}
	if w.draftAt != nil {
		if _, err := tx.Exec(ctx, `INSERT INTO learner_work_drafts (assessment_id, student_id, answers_data, saved_at) VALUES ($1, $2, '{"text": "My notes so far."}', $3)`,
			assessment, learner, *w.draftAt); err != nil {
			return err
		}
	}
	if w.submittedAt == nil {
		return nil
	}
	status := "submitted"
	if w.markedAt != nil {
		status = "graded"
	}
	var submission int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ($1, $2, '{"text": "My answers."}', $3, $4, $5) RETURNING id`, status, *w.submittedAt, w.score, assessment, learner).Scan(&submission); err != nil {
		return err
	}
	if w.markedAt == nil {
		return nil
	}
	_, err = tx.Exec(ctx, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, $2, $3, $4)`, *w.score, w.feedback, *w.markedAt, submission)
	return err
}
