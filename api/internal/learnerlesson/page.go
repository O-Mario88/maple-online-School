package learnerlesson

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// mineSQL limits lessons l to those (not drafts) of the classes learner $1 is actively enrolled in.
const mineSQL = `l.access_mode <> 'draft' AND EXISTS (
	SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = l.parent_class_id AND e.student_id = $1 AND e.status = 'active')`

// lessonRow is what the page reads from the lesson itself.
type lessonRow struct {
	page       Page
	scheduled  time.Time
	class      int64
	topic      *int64
	difficulty string
	classLevel string
	objectives []string
}

// page is the learner's lesson, named or (with none) the one they last watched, else their latest that happened, else their next.
func (h *Handler) page(ctx context.Context, learner int64, named *int64) (Page, bool, error) {
	row, found, err := h.lesson(ctx, learner, named)
	if err != nil || !found {
		return Page{}, found, err
	}
	p := row.page
	p.Level = row.difficulty
	if p.Level == "" {
		p.Level = row.classLevel
	}
	steps := []func(context.Context, int64, *lessonRow, *Page) error{
		h.media, h.progress, h.objectives, h.notes, h.next, h.check, h.exercises, h.activities,
	}
	for _, step := range steps {
		if err := step(ctx, learner, &row, &p); err != nil {
			return Page{}, false, err
		}
	}
	return p, true, nil
}

func (h *Handler) lesson(ctx context.Context, learner int64, named *int64) (lessonRow, bool, error) {
	var row lessonRow
	p := &row.page
	err := h.pool.QueryRow(ctx, `
		SELECT l.id, l.title, l.summary, l.difficulty, l.objectives, l.practice_paper_id, l.quiz_assessment_id,
		       COALESCE(l.published_at, l.created_at), l.scheduled_at, l.parent_class_id, l.topic_id,
		       COALESCE(NULLIF(isub.custom_name, ''), cs.name, c.title)::text,
		       COALESCE(t.strand, '')::text, COALESCE(t.name, '')::text, COALESCE(cl.name, '')::text
		FROM lessons_lesson l
		JOIN classes_class c ON c.id = l.parent_class_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		LEFT JOIN curriculum_topic t ON t.id = l.topic_id
		WHERE `+mineSQL+` AND ($2::bigint IS NULL OR l.id = $2)
		ORDER BY (SELECT max(w.watched_at) FROM lesson_watch_progress w WHERE w.lesson_id = l.id AND w.user_id = $1) DESC NULLS LAST,
		         (l.scheduled_at > now()),
		         CASE WHEN l.scheduled_at <= now() THEN l.scheduled_at END DESC,
		         l.scheduled_at, l.id DESC
		LIMIT 1`, learner, named).Scan(
		&p.ID, &p.Title, &p.Summary, &row.difficulty, &row.objectives, &p.PracticePaper, &p.Quiz,
		&p.Updated, &row.scheduled, &row.class, &row.topic, &p.Subject, &p.Strand, &p.Topic, &row.classLevel)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, false, nil
	}
	if err != nil {
		return row, false, fmt.Errorf("read the lesson: %w", err)
	}
	return row, true, nil
}

// media is the lesson's newest recording with its chapters, transcript and the teacher's questions, else the live class it waits for.
func (h *Handler) media(ctx context.Context, learner int64, row *lessonRow, p *Page) error {
	p.Chapters, p.Transcript, p.Prompts = []Chapter{}, []Line{}, []Prompt{}
	var recording int64
	var rec Recording
	err := h.pool.QueryRow(ctx, `SELECT id, url, duration FROM lessons_lessonrecording WHERE lesson_id = $1
		ORDER BY created_at DESC, id DESC LIMIT 1`, p.ID).Scan(&recording, &rec.URL, &rec.Seconds)
	if errors.Is(err, pgx.ErrNoRows) {
		return h.live(ctx, p)
	}
	if err != nil {
		return fmt.Errorf("read the lesson's recording: %w", err)
	}
	p.Recording = &rec
	rows, err := h.pool.Query(ctx, `SELECT starts_at_seconds, title FROM lessons_recording_chapters
		WHERE recording_id = $1 ORDER BY starts_at_seconds, id`, recording)
	if err != nil {
		return fmt.Errorf("read the lesson's chapters: %w", err)
	}
	if p.Chapters, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Chapter]); err != nil {
		return fmt.Errorf("read the lesson's chapters: %w", err)
	}
	rows, err = h.pool.Query(ctx, `SELECT starts_at_seconds, text FROM lesson_transcript_lines
		WHERE recording_id = $1 ORDER BY starts_at_seconds, id`, recording)
	if err != nil {
		return fmt.Errorf("read the lesson's transcript: %w", err)
	}
	if p.Transcript, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Line]); err != nil {
		return fmt.Errorf("read the lesson's transcript: %w", err)
	}
	p.Prompts, err = h.prompts(ctx, learner, recording)
	return err
}

// live is the lesson's class to join: not one its teacher has ended, nor one long over that nobody ended.
func (h *Handler) live(ctx context.Context, p *Page) error {
	var live Live
	err := h.pool.QueryRow(ctx, `SELECT id, scheduled_start FROM live_sessions_livesession
		WHERE lesson_id = $1 AND status = 'scheduled' AND ended_at IS NULL AND scheduled_start > now() - interval '5 hours'
		ORDER BY scheduled_start, id LIMIT 1`, p.ID).Scan(&live.Session, &live.Start)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the lesson's live class: %w", err)
	}
	p.Live = &live
	return nil
}

// progress is where the learner is in the video (attending the lesson counts as watching it) and whether they saved it.
func (h *Handler) progress(ctx context.Context, learner int64, _ *lessonRow, p *Page) error {
	err := h.pool.QueryRow(ctx, `
		SELECT COALESCE((SELECT seconds FROM lesson_watch_progress WHERE user_id = $1 AND lesson_id = $2), 0)::bigint,
		       COALESCE((SELECT completed FROM lesson_watch_progress WHERE user_id = $1 AND lesson_id = $2), false)
		         OR EXISTS (SELECT 1 FROM lessons_lessonattendance a
		                    WHERE a.lesson_id = $2 AND a.student_id = $1 AND a.status IN ('present', 'late')),
		       EXISTS (SELECT 1 FROM lesson_saves WHERE user_id = $1 AND lesson_id = $2 AND list = 'later')`,
		learner, p.ID).Scan(&p.Place.Seconds, &p.Place.Done, &p.Saved)
	if err != nil {
		return fmt.Errorf("read the learner's place in the lesson: %w", err)
	}
	return nil
}

// objectives is what the lesson sets out to teach, else its topic's competencies in the curriculum's active version.
func (h *Handler) objectives(ctx context.Context, _ int64, row *lessonRow, p *Page) error {
	p.Objectives = row.objectives
	if len(p.Objectives) > 0 || row.topic == nil {
		if p.Objectives == nil {
			p.Objectives = []string{}
		}
		return nil
	}
	rows, err := h.pool.Query(ctx, `SELECT btrim(c.description) FROM curriculum_topiccompetency c
		JOIN curriculum_curriculumversion v ON v.id = c.curriculum_version_id AND v.is_active
		WHERE c.topic_id = $1 AND btrim(c.description) <> '' ORDER BY c.position, c.id`, *row.topic)
	if err != nil {
		return fmt.Errorf("read the topic's competencies: %w", err)
	}
	if p.Objectives, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
		return fmt.Errorf("read the topic's competencies: %w", err)
	}
	return nil
}

func (h *Handler) notes(ctx context.Context, _ int64, _ *lessonRow, p *Page) error {
	rows, err := h.pool.Query(ctx, `SELECT content_blocks FROM lessons_lessonnote WHERE lesson_id = $1 ORDER BY created_at, id`, p.ID)
	if err != nil {
		return fmt.Errorf("read the lesson's notes: %w", err)
	}
	blocks, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return fmt.Errorf("read the lesson's notes: %w", err)
	}
	p.Notes = []string{}
	for _, b := range blocks {
		p.Notes = append(p.Notes, notesText(b)...)
	}
	return nil
}

// notesText is a note's paragraphs: the strings (or {text} blocks) of a list, or of {blocks: [...]}.
func notesText(raw []byte) []string {
	var list []json.RawMessage
	if json.Unmarshal(raw, &list) != nil {
		var wrapped struct {
			Blocks []json.RawMessage `json:"blocks"`
		}
		if json.Unmarshal(raw, &wrapped) != nil {
			return nil
		}
		list = wrapped.Blocks
	}
	var out []string
	for _, b := range list {
		var text string
		if json.Unmarshal(b, &text) != nil {
			var block struct {
				Text string `json:"text"`
			}
			_ = json.Unmarshal(b, &block)
			text = block.Text
		}
		if t := strings.TrimSpace(text); t != "" {
			out = append(out, t)
		}
	}
	return out
}

// next is the lesson's place in its course and the lessons either side, in the order the course page lists them: the
// subject's topics in theirs, each with its lessons by date, then the lessons on none of them.
func (h *Handler) next(ctx context.Context, _ int64, row *lessonRow, p *Page) error {
	in := InCourse{Class: row.class}
	var before, after struct {
		id    *int64
		title *string
	}
	var topic *string
	var seconds *int64
	err := h.pool.QueryRow(ctx, `
		WITH placed AS (
		  SELECT l.id, l.title, c.title AS class_title, COALESCE(any_topic.name, c.title)::text AS topic,
		         row_number() OVER course AS n, count(*) OVER () AS of
		  FROM lessons_lesson l
		  JOIN classes_class c ON c.id = l.parent_class_id
		  LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		  LEFT JOIN curriculum_topic any_topic ON any_topic.id = l.topic_id
		  LEFT JOIN curriculum_topic t ON t.id = l.topic_id AND t.subject_id = isub.subject_id AND t.class_level_id = c.class_level_id
		  WHERE l.parent_class_id = $1 AND l.access_mode <> 'draft'
		  WINDOW course AS (ORDER BY t.id IS NULL, t.version_id IS NULL, t."order", t.id, l.scheduled_at, l.id))
		SELECT me.class_title, me.n, me.of, b.id, b.title, a.id, a.title, a.topic,
		       (SELECT duration::bigint FROM lessons_lessonrecording r WHERE r.lesson_id = a.id ORDER BY r.created_at DESC, r.id DESC LIMIT 1)
		FROM placed me
		LEFT JOIN placed b ON b.n = me.n - 1
		LEFT JOIN placed a ON a.n = me.n + 1
		WHERE me.id = $2`, row.class, p.ID).Scan(&in.Title, &in.N, &in.Of, &before.id, &before.title, &after.id, &after.title, &topic, &seconds)
	if err != nil {
		return fmt.Errorf("read the lesson's place in its course: %w", err)
	}
	if before.id != nil {
		in.Previous = &Step{ID: *before.id, Title: *before.title}
	}
	if after.id != nil {
		in.Next = &Step{ID: *after.id, Title: *after.title}
		p.Next = &Next{ID: *after.id, Title: *after.title, Topic: *topic, Seconds: seconds}
	}
	p.InCourse = &in
	return nil
}

func (h *Handler) check(ctx context.Context, learner int64, _ *lessonRow, p *Page) error {
	var c Check
	var choice *int
	var correct *bool
	var right, wrong string
	err := h.pool.QueryRow(ctx, `
		SELECT q.question, q.options, q.right_note, q.wrong_note, a.choice, a.correct
		FROM lesson_quick_checks q
		LEFT JOIN lesson_quick_check_answers a ON a.lesson_id = q.lesson_id AND a.user_id = $1
		WHERE q.lesson_id = $2`, learner, p.ID).Scan(&c.Question, &c.Options, &right, &wrong, &choice, &correct)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the lesson's quick check: %w", err)
	}
	if choice != nil && correct != nil {
		c.Result = &Result{Choice: *choice, Correct: *correct, Note: noteFor(*correct, right, wrong)}
	}
	p.Check = &c
	return nil
}

func noteFor(correct bool, right, wrong string) string {
	if correct {
		return right
	}
	return wrong
}

// activities is what the lesson asks of the learner, in the page's order, and what they have done.
func (h *Handler) activities(ctx context.Context, learner int64, _ *lessonRow, p *Page) error {
	var notesRead, checked, practised, quizzed bool
	err := h.pool.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM lesson_note_reads WHERE user_id = $1 AND lesson_id = $2),
		       EXISTS (SELECT 1 FROM lesson_quick_check_answers WHERE user_id = $1 AND lesson_id = $2),
		       EXISTS (SELECT 1 FROM practice_attempts WHERE user_id = $1 AND paper_id = $3 AND completed),
		       EXISTS (SELECT 1 FROM assessments_submission WHERE student_id = $1 AND assessment_id = $4 AND submitted_at IS NOT NULL AND status <> 'returned')`,
		learner, p.ID, p.PracticePaper, p.Quiz).Scan(&notesRead, &checked, &practised, &quizzed)
	if err != nil {
		return fmt.Errorf("read the learner's activities in the lesson: %w", err)
	}
	p.Activities = []Activity{{Key: "watch", Done: p.Place.Done}}
	if len(p.Notes) > 0 {
		p.Activities = append(p.Activities, Activity{Key: "notes", Done: notesRead})
	}
	if p.Check != nil {
		p.Activities = append(p.Activities, Activity{Key: "check", Done: checked})
	}
	if len(p.Exercises) > 0 {
		p.Activities = append(p.Activities, Activity{Key: "exercise", Done: exercised(p.Exercises)})
	}
	if p.PracticePaper != nil {
		p.Activities = append(p.Activities, Activity{Key: "practice", Done: practised})
	}
	if p.Quiz != nil {
		p.Activities = append(p.Activities, Activity{Key: "quiz", Done: quizzed})
	}
	return nil
}
