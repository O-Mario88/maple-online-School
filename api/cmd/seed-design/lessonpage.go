package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The progress lines of the lesson page's sample that stand for what the learner did.
const (
	activityWatch = "Watch the lesson"
	activityNotes = "Review key notes"
	activityCheck = "Complete quick check"
	// activityPractice is on the page when the lesson has a practice paper; done when the learner finished it.
	activityPractice = "Try practice questions"
	// activityQuiz would need a quiz assessment for the class, which would join the learner's Assignments, so the
	// sample has none.
	activityQuiz = "Take lesson quiz"
)

// lessonPageSample is the lesson page's sample (the design learner's latest lesson) as the export writes it.
type lessonPageSample struct {
	Title      string   `json:"title"`
	Summary    string   `json:"summary"`
	Subject    string   `json:"subject"`
	Strand     string   `json:"strand"`
	Topic      string   `json:"topic"`
	Level      string   `json:"level"`
	Seconds    int      `json:"seconds"`
	Updated    string   `json:"updated"`
	Objectives []string `json:"objectives"`
	Progress   []struct {
		Label string `json:"label"`
		Done  bool   `json:"done"`
	} `json:"progress"`
	Next *struct {
		Title  string `json:"title"`
		Length string `json:"length"`
	} `json:"next"`
	Chapters []struct {
		Text string `json:"text"`
		At   string `json:"at"`
	} `json:"chapters"`
	Transcript []struct {
		At   string `json:"at"`
		Text string `json:"text"`
	} `json:"transcript"`
	Notes []string `json:"notes"`
	Check *struct {
		Question string   `json:"question"`
		Options  []string `json:"options"`
		Answer   int      `json:"answer"`
		Right    string   `json:"right"`
		Wrong    string   `json:"wrong"`
	} `json:"check"`

	updated                     time.Time
	chapterAt, transcriptAt     []int
	nextSeconds                 int
	watched, notesRead, checked bool
	practice, practised         bool
}

func lessonPageFromExport(raw json.RawMessage) (lessonPageSample, error) {
	var l lessonPageSample
	if err := json.Unmarshal(raw, &l); err != nil || l.Title == "" {
		return l, fmt.Errorf("the export has no lesson page sample: %v", err)
	}
	updated, err := time.Parse("2 Jan 2006", l.Updated)
	if err != nil {
		return l, fmt.Errorf("the sample lesson's last update %q: %w", l.Updated, err)
	}
	l.updated = updated
	for _, c := range l.Chapters {
		at, err := clockSeconds(c.At)
		if err != nil {
			return l, fmt.Errorf("the chapter %s: %w", c.Text, err)
		}
		l.chapterAt = append(l.chapterAt, at)
	}
	for _, line := range l.Transcript {
		at, err := clockSeconds(line.At)
		if err != nil {
			return l, fmt.Errorf("a transcript line: %w", err)
		}
		l.transcriptAt = append(l.transcriptAt, at)
	}
	if l.Next != nil && l.Next.Length != "" {
		if l.nextSeconds, err = clockSeconds(l.Next.Length); err != nil {
			return l, fmt.Errorf("the next lesson: %w", err)
		}
	}
	for _, p := range l.Progress {
		switch p.Label {
		case activityWatch:
			l.watched = p.Done
		case activityNotes:
			l.notesRead = p.Done
		case activityCheck:
			l.checked = p.Done
		case activityPractice:
			l.practice, l.practised = true, p.Done
		case activityQuiz:
			return l, errors.New("the sample lesson has a lesson quiz, which would be work on the learner's Assignments list")
		}
	}
	return l, nil
}

// seedLessonPage stores the lesson page's sample as a recorded lesson of the design learner's class in its
// subject, with its next lesson, and as the lesson they last watched; it returns the lesson's title.
func seedLessonPage(ctx context.Context, pool *pgxpool.Pool, raw json.RawMessage, learnerEmail string, now time.Time) (string, error) {
	l, err := lessonPageFromExport(raw)
	if err != nil {
		return "", err
	}
	return l.Title, pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var learner int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learner); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		class, err := learnerSubjectClass(ctx, tx, learner, l.Subject)
		if err != nil {
			return err
		}
		topic, err := sampleTopic(ctx, tx, class.level, class.subject, l.Topic)
		if err != nil {
			return err
		}
		var strand string
		if err := tx.QueryRow(ctx, `SELECT strand FROM curriculum_topic WHERE id = $1`, topic).Scan(&strand); err != nil {
			return fmt.Errorf("the strand of %s: %w", l.Topic, err)
		}
		if strand != l.Strand {
			return fmt.Errorf("the sample lesson's strand is %q but the syllabus has %s under %q: align the sample", l.Strand, l.Topic, strand)
		}
		lesson, err := storeSampleLesson(ctx, tx, learner, class.id, topic, l)
		if err != nil {
			return err
		}
		if err := storeSampleLessonParts(ctx, tx, lesson, l); err != nil {
			return err
		}
		if err := storeSampleLessonProgress(ctx, tx, learner, lesson, l, now); err != nil {
			return err
		}
		return storeSampleNextLesson(ctx, tx, class.id, topic, l)
	})
}

// sampleLessonDay is when a sample lesson took place: the morning of the day given, in Kampala.
func sampleLessonDay(day time.Time) string { return day.Format("2006-01-02") }

// storeSampleLesson makes the sample lesson the class's lesson of that title, which the Video Lessons sample stores
// (videolessons.go), on the sample's topic and day; without one it adds it. Its practice paper, when the sample
// lists practice, is the subject's latest the learner has (or hasn't) finished, as the sample says.
func storeSampleLesson(ctx context.Context, tx pgx.Tx, learner, class, topic int64, l lessonPageSample) (int64, error) {
	var lesson int64
	err := tx.QueryRow(ctx, `
		WITH d AS (SELECT $2::date + time '09:00' AT TIME ZONE 'Africa/Kampala' AS at),
		     p AS (SELECT CASE WHEN $10 THEN (SELECT pp.id FROM practice_papers pp WHERE pp.subject_name = $8 AND pp.published
		                 ORDER BY EXISTS (SELECT 1 FROM practice_attempts a WHERE a.user_id = $9 AND a.paper_id = pp.id AND a.completed) = $11 DESC,
		                          pp.year DESC, pp.id DESC LIMIT 1) END AS paper),
		     found AS (
		       UPDATE lessons_lesson SET topic_id = $4, scheduled_at = d.at, published_at = d.at, created_at = d.at,
		              summary = $5, difficulty = $6, objectives = $7, practice_paper_id = p.paper
		       FROM d, p WHERE id = (SELECT id FROM lessons_lesson WHERE parent_class_id = $3 AND title = $1 ORDER BY id LIMIT 1)
		       RETURNING id),
		     made AS (
		       INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id,
		                                   summary, difficulty, objectives, practice_paper_id)
		       SELECT $1, 'published', d.at, d.at, d.at, $3, $4, $5, $6, $7, p.paper FROM d, p WHERE NOT EXISTS (SELECT 1 FROM found)
		       RETURNING id)
		SELECT id FROM found UNION ALL SELECT id FROM made`,
		l.Title, sampleLessonDay(l.updated), class, topic, l.Summary, l.Level, l.Objectives, l.Subject, learner, l.practice, l.practised).Scan(&lesson)
	if err != nil {
		return 0, fmt.Errorf("the sample lesson %s: %w", l.Title, err)
	}
	return lesson, nil
}

// sampleRecording is the lesson's recording, of the sample's length: the one already stored, or a new one.
func sampleRecording(ctx context.Context, tx pgx.Tx, lesson int64, seconds int) (int64, error) {
	var recording int64
	err := tx.QueryRow(ctx, `UPDATE lessons_lessonrecording r SET duration = $2, created_at = l.published_at
		FROM lessons_lesson l WHERE l.id = r.lesson_id AND r.id = (SELECT id FROM lessons_lessonrecording WHERE lesson_id = $1 ORDER BY id LIMIT 1)
		RETURNING r.id`, lesson, seconds).Scan(&recording)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id)
			SELECT $1, $2, published_at, id FROM lessons_lesson WHERE id = $3 RETURNING id`,
			fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), seconds, lesson).Scan(&recording)
	}
	return recording, err
}

// storeSampleLessonParts stores the lesson's recording with its chapters and transcript, its notes and its quick check.
func storeSampleLessonParts(ctx context.Context, tx pgx.Tx, lesson int64, l lessonPageSample) error {
	recording, err := sampleRecording(ctx, tx, lesson, l.Seconds)
	if err != nil {
		return fmt.Errorf("the recording of %s: %w", l.Title, err)
	}
	for i, c := range l.Chapters {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_recording_chapters (recording_id, starts_at_seconds, title) VALUES ($1, $2, $3)`,
			recording, l.chapterAt[i], c.Text); err != nil {
			return fmt.Errorf("the chapter %s: %w", c.Text, err)
		}
	}
	for i, line := range l.Transcript {
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_transcript_lines (recording_id, starts_at_seconds, text) VALUES ($1, $2, $3)`,
			recording, l.transcriptAt[i], line.Text); err != nil {
			return fmt.Errorf("a transcript line of %s: %w", l.Title, err)
		}
	}
	if len(l.Notes) > 0 {
		notes, err := json.Marshal(l.Notes)
		if err != nil {
			return fmt.Errorf("the notes of %s: %w", l.Title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonnote (content_blocks, created_at, updated_at, lesson_id)
			SELECT $1, published_at, published_at, id FROM lessons_lesson WHERE id = $2`, notes, lesson); err != nil {
			return fmt.Errorf("the notes of %s: %w", l.Title, err)
		}
	}
	if l.Check == nil {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lesson_quick_checks (lesson_id, question, options, answer, right_note, wrong_note) VALUES ($1, $2, $3, $4, $5, $6)`,
		lesson, l.Check.Question, l.Check.Options, l.Check.Answer, l.Check.Right, l.Check.Wrong); err != nil {
		return fmt.Errorf("the quick check of %s: %w", l.Title, err)
	}
	return nil
}

// storeSampleLessonProgress keeps what the sample says the learner did: watched it (just now, so it is the
// lesson they last watched), read its notes and answered its quick check.
func storeSampleLessonProgress(ctx context.Context, tx pgx.Tx, learner, lesson int64, l lessonPageSample, now time.Time) error {
	if l.watched {
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, $3, true, $4)
			ON CONFLICT (user_id, lesson_id) DO UPDATE SET seconds = EXCLUDED.seconds, completed = true, watched_at = EXCLUDED.watched_at`,
			learner, lesson, l.Seconds, now); err != nil {
			return fmt.Errorf("the design learner watching %s: %w", l.Title, err)
		}
	}
	if l.notesRead {
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_note_reads (user_id, lesson_id, read_at) VALUES ($1, $2, $3)`, learner, lesson, now); err != nil {
			return fmt.Errorf("the design learner reading the notes of %s: %w", l.Title, err)
		}
	}
	if l.checked && l.Check != nil {
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_quick_check_answers (user_id, lesson_id, choice, correct, answered_at) VALUES ($1, $2, $3, true, $4)`,
			learner, lesson, l.Check.Answer, now); err != nil {
			return fmt.Errorf("the design learner answering the check of %s: %w", l.Title, err)
		}
	}
	return nil
}

// storeSampleNextLesson makes the class's next lesson, which the Video Lessons sample stores, recorded the day after
// on the same topic; without one it adds it.
func storeSampleNextLesson(ctx context.Context, tx pgx.Tx, class, topic int64, l lessonPageSample) error {
	if l.Next == nil {
		return nil
	}
	var next int64
	err := tx.QueryRow(ctx, `
		WITH d AS (SELECT $2::date + time '09:00' AT TIME ZONE 'Africa/Kampala' AS at),
		     found AS (
		       UPDATE lessons_lesson SET topic_id = $4, scheduled_at = d.at, published_at = d.at, created_at = d.at
		       FROM d WHERE id = (SELECT id FROM lessons_lesson WHERE parent_class_id = $3 AND title = $1 ORDER BY id LIMIT 1)
		       RETURNING id),
		     made AS (
		       INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		       SELECT $1, 'published', d.at, d.at, d.at, $3, $4 FROM d WHERE NOT EXISTS (SELECT 1 FROM found)
		       RETURNING id)
		SELECT id FROM found UNION ALL SELECT id FROM made`,
		l.Next.Title, sampleLessonDay(l.updated.AddDate(0, 0, 1)), class, topic).Scan(&next)
	if err != nil {
		return fmt.Errorf("the next lesson %s: %w", l.Next.Title, err)
	}
	if l.nextSeconds == 0 {
		return nil
	}
	if _, err := sampleRecording(ctx, tx, next, l.nextSeconds); err != nil {
		return fmt.Errorf("the recording of %s: %w", l.Next.Title, err)
	}
	return nil
}
