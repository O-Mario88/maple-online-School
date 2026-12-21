package main

// The design learner's Assignments list (mock learner.assignments) and his marked topic checks (learner.topicChecks):
// his S3 work in his classes, each falling due, kept as a draft, handed in or marked when its label says, counted
// from today. One topic check is handed in on each day of his home's streak (learner.learnerDashboard), today first,
// so the home's streak comes from them; their "Marked …" labels are what the list shows on the day the sample was drawn.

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
	Kind     string   `json:"kind"`
	Title    string   `json:"title"`
	Subject  string   `json:"subject"`
	Due      string   `json:"due"`
	State    string   `json:"state"`
	Max      float64  `json:"max"`
	Score    *float64 `json:"score"`
	Feedback string   `json:"feedback"`
	// Teacher set and marked it, when that isn't the class's own teacher.
	Teacher string `json:"teacher"`
}

type learnerWorkSeed struct {
	kind, title, level, subject, topic, state, feedback, teacher string
	max                                                          float64
	score                                                        *float64
	setAt                                                        time.Time
	dueAt, draftAt, submittedAt, markedAt                        *time.Time
}

const (
	// A named due day is at least this many days off, so it isn't read as today or tomorrow.
	namedDueMinDays = 2
	// Handed-in work is set this long before it was handed in.
	workSetBeforeHandIn = 3 * 24 * time.Hour
	// Handed-in work was handed in on its named day before today.
	handedInMinDays = 1
	// Marked work is handed in in the morning and marked in the afternoon: a topic check on the same day, an
	// assignment two days later (the marked page's "Submitted Mon", "Marked Wed").
	markedHandInAt = "08:00"
	markedAt       = "15:00"
	// The draft was last saved this long ago.
	draftSavedAgo                  = 20 * time.Hour
	markedLastWeek                 = "Marked last week"
	assignmentWork, topicCheckWork = "assignment", "quiz"
	weekDays                       = 7
)

// retiredWork is what the learner's Assignments sample held before Edwin's reference of 21 Dec 2026, by title.
var retiredWork = []string{"S3 Linear Motion — Applied Exercise", "Science Lab Report", "Algebra Worksheet",
	"S3 Quadratic Equations — Activity of Integration", "S3 Respiration — Practical Evidence Report", "Quadratic Equations – Problem Set 2",
	"S3 Formal Letter to the Headteacher (AoI)", "S3 Factorising Expressions — Foundation Exercise"}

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

// learnerWorkFromExport places the sample's assignments, then its topic checks across the streak's days.
func learnerWorkFromExport(assignments, topicChecks json.RawMessage, streak int, now time.Time) ([]learnerWorkSeed, error) {
	var set, checks []sampleLearnerWork
	if err := json.Unmarshal(assignments, &set); err != nil {
		return nil, fmt.Errorf("the sample assignments: %w", err)
	}
	if err := json.Unmarshal(topicChecks, &checks); err != nil {
		return nil, fmt.Errorf("the sample topic checks: %w", err)
	}
	if len(set) == 0 {
		return nil, errors.New("the sample has no assignments")
	}
	out := make([]learnerWorkSeed, 0, len(set)+len(checks))
	marked := 0
	for i, s := range set {
		w, err := placeLearnerWork(s, now)
		if err == nil && s.State == "graded" {
			err = placeMarkedAssignment(&w, s.Due, marked, now)
			marked++
		}
		if err != nil {
			return nil, fmt.Errorf("the assignment %q: %w", s.Title, err)
		}
		out = append(out, setBeforeHandIn(w, i, now))
	}
	days := markedDays(streak, len(checks))
	for i, s := range checks {
		w, err := placeLearnerWork(s, now)
		if err == nil && (s.State != "graded" || s.Kind != topicCheckWork) {
			err = errors.New("it isn't a marked topic check")
		}
		if err == nil {
			err = placeMarked(&w, days[i], now)
		}
		if err != nil {
			return nil, fmt.Errorf("the topic check %q: %w", s.Title, err)
		}
		out = append(out, setBeforeHandIn(w, i, now))
	}
	return out, nil
}

// setBeforeHandIn sets open work within the last hours, and work already handed in some days before that.
func setBeforeHandIn(w learnerWorkSeed, place int, now time.Time) learnerWorkSeed {
	w.setAt = now.Add(-time.Duration(place+1) * time.Hour)
	if w.submittedAt != nil {
		w.setAt = w.submittedAt.Add(-workSetBeforeHandIn)
	}
	return w
}

// placeMarkedAssignment marks an assignment on last week's Wednesday, each an hour before the one above it, and
// hands it in that Monday: always more than a day before the streak of a full week begins.
func placeMarkedAssignment(w *learnerWorkSeed, label string, place int, now time.Time) error {
	if label != markedLastWeek {
		return fmt.Errorf("the marked label %q", label)
	}
	wednesday := lastWeekday(now, time.Wednesday, weekDays)
	marked, err := dayAt(now, -wednesday, markedAt)
	if err != nil {
		return err
	}
	handed, err := dayAt(now, -wednesday-2, markedHandInAt)
	if err != nil {
		return err
	}
	w.submittedAt, w.markedAt, w.dueAt = &handed, ptr(marked.Add(-time.Duration(place)*time.Hour)), ptr(handed.Add(time.Hour))
	return nil
}

func placeLearnerWork(s sampleLearnerWork, now time.Time) (learnerWorkSeed, error) {
	parts := strings.Split(s.Subject, " · ")
	if len(parts) < 2 || s.Max <= 0 {
		return learnerWorkSeed{}, fmt.Errorf("%q isn't a class level, subject and topic", s.Subject)
	}
	if s.Kind != assignmentWork && s.Kind != topicCheckWork {
		return learnerWorkSeed{}, fmt.Errorf("the kind %q", s.Kind)
	}
	w := learnerWorkSeed{kind: s.Kind, title: s.Title, level: parts[0], subject: parts[1], state: s.State, max: s.Max, score: s.Score, feedback: s.Feedback, teacher: s.Teacher}
	if len(parts) > 2 {
		w.topic = parts[2]
	}
	switch s.State {
	case "due", "draft":
		due, err := placeDue(s.Due, now)
		if err != nil {
			return w, err
		}
		w.dueAt = &due
		if s.State == "draft" {
			w.draftAt = ptr(now.Add(-draftSavedAgo))
		}
	case "submitted":
		wd, ok := shortWeekdays[strings.TrimSpace(strings.TrimPrefix(s.Due, "Submitted"))]
		if !ok {
			return w, fmt.Errorf("a handed-in label %q names no day", s.Due)
		}
		at, err := dayAt(now, -lastWeekday(now, wd, handedInMinDays), "16:30")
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
		TopicChecks json.RawMessage   `json:"topicChecks"`
		Home        sampleLearnerHome `json:"learnerDashboard"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.Assignments) == 0 {
		return 0, fmt.Errorf("the export has no sample assignments: %v", err)
	}
	work, err := learnerWorkFromExport(learner.Assignments, learner.TopicChecks, learner.Home.Streak.Days, now)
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
		if err := clearRetiredWork(ctx, tx, id); err != nil {
			return err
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

// clearRetiredWork takes away the work an earlier sample set for the learner's classes and this one no longer has.
// Only the copies his own classes' teachers set for those classes go; the same title elsewhere is another sample's.
func clearRetiredWork(ctx context.Context, tx pgx.Tx, learner int64) error {
	const his = `SELECT a.id FROM assessments_assessment a
		JOIN assessment_classes ac ON ac.assessment_id = a.id
		JOIN classes_class c ON c.id = ac.class_id AND c.teacher_id = a.created_by_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
		WHERE e.student_id = $1 AND a.title = ANY($2)`
	for _, q := range []string{
		`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE assessment_id IN (` + his + `))`,
		`DELETE FROM assessments_submission WHERE assessment_id IN (` + his + `)`,
		`DELETE FROM assessments_assessment WHERE id IN (` + his + `)`,
	} {
		if _, err := tx.Exec(ctx, q, learner, retiredWork); err != nil {
			return fmt.Errorf("clear the retired sample work: %w", err)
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
		LEFT JOIN curriculum_topic tp ON tp.subject_id = sj.id AND tp.class_level_id = l.id AND lower(tp.name) = lower($4)
		WHERE e.student_id = $1 AND e.status = 'active' AND l.name = $2 AND sj.name = $3
		ORDER BY c.id LIMIT 1`, learner, w.level, w.subject, w.topic).Scan(&class, &teacher, &topic)
	if err != nil {
		return fmt.Errorf("the learner's %s %s class: %w", w.level, w.subject, err)
	}
	if err := clearSampleWork(ctx, tx, w.title, teacher); err != nil {
		return err
	}
	if w.teacher != "" {
		if teacher, err = upsertPerson(ctx, tx, w.teacher, "teacher"); err != nil {
			return err
		}
		if err := clearSampleWork(ctx, tx, w.title, teacher); err != nil {
			return err
		}
	}
	var topicID any
	if topic != 0 {
		topicID = topic
	}
	// The topic as the teacher named it, as the assignment builder keeps it: the curriculum may not hold it.
	config := map[string]any{}
	if w.topic != "" {
		config["curriculum"] = map[string]string{"class_level_name": w.level, "subject_name": w.subject, "topic_name": w.topic}
	}
	var assessment int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, topic_id, builder_config)
		VALUES ($1, $2, $3, $4, $5, 'Complete the work as set and hand it in by the due time.', true, $6, $7, $8, $9) RETURNING id`,
		w.kind, assessmentSource, w.max, w.setAt, teacher, w.title, w.dueAt, topicID, config).Scan(&assessment); err != nil {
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
