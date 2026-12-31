package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// factsOf is each lesson learners see in course $1's order, with its first video's length, how many questions they can
// answer by picking, and what learner $2 has done. A lesson its teacher took out of the navigation is not one of them.
const factsOf = `SELECT l.id, l.module_id, l.title, l.kind, l.done_rule, COALESCE(NULLIF(v.seconds, 0), CASE WHEN v.id IS NULL THEN 0 ELSE l.minutes * 60 END),
	v.id IS NOT NULL, (SELECT count(*) FROM teacher_course_questions q WHERE q.lesson_id = l.id AND cardinality(q.options) > 1),
	(SELECT count(*) FROM teacher_course_questions q JOIN teacher_course_answers a ON a.question_id = q.id AND a.learner_id = $2 AND a.correct
	  WHERE q.lesson_id = l.id AND cardinality(q.options) > 1),
	COALESCE(p.seconds, 0), COALESCE(p.furthest, 0), COALESCE(p.finished, false), COALESCE(p.notes_read, false), p.learner_id IS NOT NULL, p.done_at IS NOT NULL
	FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id
	LEFT JOIN LATERAL (SELECT b.id, b.seconds FROM teacher_course_blocks b WHERE b.lesson_id = l.id AND b.kind = 'video' AND b.file_id IS NOT NULL
	  ORDER BY b.position, b.id LIMIT 1) v ON true
	LEFT JOIN teacher_course_progress p ON p.lesson_id = l.id AND p.learner_id = $2
	WHERE m.course_id = $1 AND l.in_nav ORDER BY m.position, m.id, l.position, l.id`

type lessonFact struct {
	id, module                        int64
	title, kind, rule                 string
	seconds                           int
	video                             bool
	questions, right                  int
	place, furthest                   int
	finished, notesRead, opened, done bool
}

func lessonFacts(ctx context.Context, tx pgx.Tx, course, learner int64) ([]lessonFact, error) {
	rows, err := tx.Query(ctx, factsOf, course, learner)
	if err != nil {
		return nil, fmt.Errorf("the lessons: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (lessonFact, error) {
		var f lessonFact
		err := row.Scan(&f.id, &f.module, &f.title, &f.kind, &f.rule, &f.seconds, &f.video, &f.questions, &f.right,
			&f.place, &f.furthest, &f.finished, &f.notesRead, &f.opened, &f.done)
		return f, err
	})
	if err != nil {
		return nil, fmt.Errorf("the lessons: %w", err)
	}
	return out, nil
}

// watched reports whether the learner saw percent of the lesson's video, or reached its end.
func (f lessonFact) watched(percent int) bool {
	return f.finished || (f.seconds > 0 && f.furthest*100 >= percent*f.seconds)
}

// meets reports whether what the learner did is what the teacher counts as done. A lesson with nothing of the kind its
// rule asks for (no video to watch, no question to pass) is done once it is opened. A lesson left at the usual rule
// follows the share of a video the course asks for: 80, 100, or 0 for opening it.
func (f lessonFact) meets(videoDone, pass int) bool {
	quiz := f.rule == "pass_quiz" || (f.kind == "quiz" && !f.video)
	switch {
	case !f.opened:
		return false
	case quiz && f.questions > 0:
		return f.right*100 >= pass*f.questions
	case f.video && f.rule == "watch_80":
		return videoDone == 0 || f.watched(min(videoDone, watchedAll))
	case f.video && f.rule == "watch_all":
		return f.watched(watchedAll)
	}
	return true
}

type learnerLesson struct {
	ID int64 `json:"id"`
	// Course is the course the lesson belongs to, and Preview says its own teacher is reading it.
	Course     int64             `json:"course"`
	Preview    bool              `json:"preview"`
	Title      string            `json:"title"`
	Summary    string            `json:"summary"`
	Subject    string            `json:"subject"`
	Strand     string            `json:"strand"`
	Topic      string            `json:"topic"`
	Level      string            `json:"level"`
	Updated    time.Time         `json:"updated"`
	Recording  *learnerVideo     `json:"recording"`
	Link       *learnerLink      `json:"link"`
	Live       *struct{}         `json:"live"`
	Place      learnerPlace      `json:"place"`
	Saved      bool              `json:"saved"`
	Objectives []string          `json:"objectives"`
	Chapters   []learnerChapter  `json:"chapters"`
	Transcript []struct{}        `json:"transcript"`
	Prompts    []struct{}        `json:"prompts"`
	Notes      []string          `json:"notes"`
	Next       *learnerNext      `json:"next"`
	InCourse   learnerPosition   `json:"in_course"`
	Check      *struct{}         `json:"check"`
	Checks     []learnerCheck    `json:"checks"`
	Exercises  []struct{}        `json:"exercises"`
	Activities []learnerActivity `json:"activities"`
	Paper      *int64            `json:"practice_paper"`
	Quiz       *int64            `json:"quiz"`
}

type learnerVideo struct {
	URL     string `json:"url"`
	Seconds int    `json:"seconds"`
}

// learnerLink is a lesson's video kept on YouTube.
type learnerLink struct {
	URL   string `json:"url"`
	Title string `json:"title"`
}

type learnerPlace struct {
	Seconds int  `json:"seconds"`
	Done    bool `json:"done"`
}

type learnerChapter struct {
	At    int    `json:"at"`
	Title string `json:"title"`
}

type learnerNext struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Seconds *int   `json:"seconds"`
}

// learnerPosition is the lesson's place in its course, as a class lesson's page has it.
type learnerPosition struct {
	Class    int64        `json:"class"`
	Title    string       `json:"title"`
	N        int          `json:"n"`
	Of       int          `json:"of"`
	Previous *learnerStep `json:"previous"`
	Next     *learnerStep `json:"next"`
}

type learnerStep struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
}

type learnerCheck struct {
	ID       int64          `json:"id"`
	Question string         `json:"question"`
	Options  []string       `json:"options"`
	Result   *learnerResult `json:"result"`
}

type learnerResult struct {
	Choice  int    `json:"choice"`
	Correct bool   `json:"correct"`
	Note    string `json:"note"`
}

type learnerActivity struct {
	Key  string `json:"key"`
	Done bool   `json:"done"`
}

func (h *Handler) learnerLesson(w http.ResponseWriter, r *http.Request) {
	var out learnerLesson
	err := h.read(r.Context(), func(tx pgx.Tx) error {
		course, who, err := admit(r.Context(), tx, "lesson", pathID(r))
		if err != nil {
			return err
		}
		out, err = h.lessonPage(r.Context(), tx, course, pathID(r), who)
		return err
	})
	if err != nil {
		answer(w, "learner's lesson", err)
		return
	}
	if watches := out.Recording != nil || out.Link != nil; watches && !out.Preview && !h.gate.Admit(w, r, access.KindLesson, out.ID) {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) lessonPage(ctx context.Context, tx pgx.Tx, course, lesson int64, who viewer) (learnerLesson, error) {
	out := learnerLesson{ID: lesson, Course: course, Preview: who.preview, Objectives: []string{}, Chapters: []learnerChapter{}, Transcript: []struct{}{},
		Prompts: []struct{}{}, Notes: []string{}, Checks: []learnerCheck{}, Exercises: []struct{}{}, Activities: []learnerActivity{}}
	list, err := lessonFacts(ctx, tx, course, who.id)
	if err != nil {
		return out, err
	}
	at := slices.IndexFunc(list, func(f lessonFact) bool { return f.id == lesson })
	if at < 0 {
		return out, errNotOpen
	}
	f := list[at]
	var notes string
	if err := tx.QueryRow(ctx, `SELECT l.title, m.title, l.notes, CASE WHEN $2 THEN c.subject ELSE COALESCE(c.approved->>'subject', c.subject) END,
		CASE WHEN $2 THEN c.title ELSE COALESCE(c.approved->>'title', c.title) END,
		COALESCE(cl.name, CASE WHEN $2 THEN c.board ELSE COALESCE(c.approved->>'board', c.board) END), c.updated_at,
		ARRAY(SELECT text FROM teacher_course_objectives o WHERE o.course_id = c.id ORDER BY o.position, o.id)
		FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id JOIN teacher_courses c ON c.id = m.course_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE l.id = $1`, lesson, who.preview).
		Scan(&out.Title, &out.Topic, &notes, &out.Subject, &out.InCourse.Title, &out.Level, &out.Updated, &out.Objectives); err != nil {
		return out, fmt.Errorf("the lesson: %w", err)
	}
	out.Notes, out.Place = paragraphs(notes), learnerPlace{Seconds: f.place, Done: f.finished}
	out.InCourse.Class, out.InCourse.N, out.InCourse.Of = course, at+1, len(list)
	if at > 0 {
		out.InCourse.Previous = &learnerStep{ID: list[at-1].id, Title: list[at-1].title}
	}
	if at+1 < len(list) {
		out.InCourse.Next = &learnerStep{ID: list[at+1].id, Title: list[at+1].title}
		if out.Next, err = nextLesson(ctx, tx, list[at+1]); err != nil {
			return out, err
		}
	}
	if err := h.addVideo(ctx, tx, f, &out); err != nil {
		return out, err
	}
	if out.Checks, err = lessonChecks(ctx, tx, lesson, who.id); err != nil {
		return out, err
	}
	out.Activities = f.activities(len(out.Notes) > 0)
	return out, nil
}

// paragraphs are the notes as the page lists them: a line each, blank ones left out.
func paragraphs(notes string) []string {
	out := []string{}
	for line := range strings.SplitSeq(notes, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			out = append(out, line)
		}
	}
	return out
}

func nextLesson(ctx context.Context, tx pgx.Tx, f lessonFact) (*learnerNext, error) {
	n := learnerNext{ID: f.id, Title: f.title}
	if f.seconds > 0 {
		n.Seconds = &f.seconds
	}
	if err := tx.QueryRow(ctx, `SELECT title FROM teacher_course_modules WHERE id = $1`, f.module).Scan(&n.Topic); err != nil {
		return nil, fmt.Errorf("the next lesson: %w", err)
	}
	return &n, nil
}

// addVideo gives the lesson its first uploaded video with its chapters, else its first on YouTube.
func (h *Handler) addVideo(ctx context.Context, tx pgx.Tx, f lessonFact, out *learnerLesson) error {
	if !f.video {
		var link learnerLink
		err := tx.QueryRow(ctx, `SELECT url, title FROM teacher_course_blocks WHERE lesson_id = $1 AND kind = 'youtube' AND url <> '' ORDER BY position, id LIMIT 1`, f.id).
			Scan(&link.URL, &link.Title)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("the lesson's link: %w", err)
		}
		out.Link = &link
		return nil
	}
	var block, file int64
	if err := tx.QueryRow(ctx, `SELECT id, file_id FROM teacher_course_blocks WHERE lesson_id = $1 AND kind = 'video' AND file_id IS NOT NULL ORDER BY position, id LIMIT 1`, f.id).
		Scan(&block, &file); err != nil {
		return fmt.Errorf("the lesson's video: %w", err)
	}
	out.Recording = &learnerVideo{URL: h.sign(fileJSON{ID: file}).URL, Seconds: f.seconds}
	rows, err := tx.Query(ctx, `SELECT at, label FROM teacher_course_marks WHERE block_id = $1 ORDER BY at, id`, block)
	if err != nil {
		return fmt.Errorf("the video's chapters: %w", err)
	}
	marks, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (learnerChapter, error) {
		var c learnerChapter
		err := row.Scan(&c.At, &c.Title)
		return c, err
	})
	if err != nil {
		return fmt.Errorf("the video's chapters: %w", err)
	}
	out.Chapters = append(out.Chapters, marks...)
	return nil
}

// pickNote is what the learner is told of a pick; a wrong one never gives the answer away.
func pickNote(correct bool) string {
	if correct {
		return "Well done."
	}
	return "Look at the lesson again, then pick another answer."
}

// lessonChecks are the lesson's questions a learner answers by picking, never with their answers, each with the
// learner's own last pick.
func lessonChecks(ctx context.Context, tx pgx.Tx, lesson, learner int64) ([]learnerCheck, error) {
	rows, err := tx.Query(ctx, `SELECT q.id, q.question, q.options, a.choice, a.correct FROM teacher_course_questions q
		LEFT JOIN teacher_course_answers a ON a.question_id = q.id AND a.learner_id = $2
		WHERE q.lesson_id = $1 AND cardinality(q.options) > 1 ORDER BY q.position, q.id`, lesson, learner)
	if err != nil {
		return nil, fmt.Errorf("the questions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (learnerCheck, error) {
		var c learnerCheck
		var choice *int
		var correct *bool
		if err := row.Scan(&c.ID, &c.Question, &c.Options, &choice, &correct); err != nil {
			return c, err
		}
		if choice != nil && correct != nil {
			c.Result = &learnerResult{Choice: *choice, Correct: *correct, Note: pickNote(*correct)}
		}
		return c, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the questions: %w", err)
	}
	return append([]learnerCheck{}, out...), nil
}

// activities are what the lesson asks of the learner, each done or not.
func (f lessonFact) activities(notes bool) []learnerActivity {
	out := []learnerActivity{}
	if f.video {
		out = append(out, learnerActivity{Key: "watch", Done: f.watched(watched80)})
	}
	if notes {
		out = append(out, learnerActivity{Key: "notes", Done: f.notesRead})
	}
	if f.questions > 0 {
		out = append(out, learnerActivity{Key: "check", Done: f.right == f.questions})
	}
	return out
}
