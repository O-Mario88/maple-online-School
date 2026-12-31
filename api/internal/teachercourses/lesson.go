package teachercourses

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxNotes     = 20000
	maxMinutes   = 600
	maxBlocks    = 50
	maxMarks     = 30
	maxQuestions = 50
	maxOptions   = 6
	maxObjective = 300
	maxURL       = 2000
)

var (
	lessonTypes = []string{"video", "reading", "quiz", "interactive", "live"}
	doneRules   = []string{"watch_80", "watch_all", "pass_quiz", "open"}
	blockKinds  = []string{"video", "text", "image", "pdf", "quiz", "interactive", "youtube", "drive", "link", "discussion"}
	markKinds   = []string{"intro", "objectives", "concept", "example", "practice", "mistakes", "summary", "moment"}
	// linkKinds are the blocks that hold a link rather than a course file.
	linkKinds = []string{"youtube", "drive", "link"}
)

type markJSON struct {
	At    int    `json:"at"`
	Label string `json:"label"`
	Kind  string `json:"kind"`
}

type blockJSON struct {
	ID     int64  `json:"id"`
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	Meta   string `json:"meta"`
	FileID *int64 `json:"file_id"`
	// PosterID is a video's poster image, one of the course's files.
	PosterID *int64     `json:"poster_file_id"`
	URL      string     `json:"url"`
	Seconds  int        `json:"seconds"`
	Marks    []markJSON `json:"marks"`
}

type questionJSON struct {
	ID       int64    `json:"id"`
	Question string   `json:"question"`
	Answer   string   `json:"answer"`
	Options  []string `json:"options"`
}

// lessonDetailJSON is a lesson with its settings and content.
type lessonDetailJSON struct {
	lessonJSON
	ModuleID  int64          `json:"module_id"`
	CourseID  int64          `json:"course_id"`
	Type      string         `json:"type"`
	Minutes   int            `json:"minutes"`
	DoneRule  string         `json:"done_rule"`
	Downloads bool           `json:"downloads"`
	Comments  bool           `json:"comments"`
	InNav     bool           `json:"in_nav"`
	Notes     string         `json:"notes"`
	Blocks    []blockJSON    `json:"blocks"`
	Questions []questionJSON `json:"questions"`
}

func (h *Handler) getLesson(w http.ResponseWriter, r *http.Request) {
	var out lessonDetailJSON
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		return h.read(r.Context(), func(tx pgx.Tx) error {
			if _, err := owned(r.Context(), tx, teacher, "lesson", pathID(r), false); err != nil {
				return err
			}
			out, err = loadLesson(r.Context(), tx, pathID(r))
			return err
		})
	}()
	if err != nil {
		answer(w, "get lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// lessonChange is the lesson's fields a teacher may change, each only when sent.
type lessonChange struct {
	Title     *string `json:"title"`
	Kind      *string `json:"kind"`
	Type      *string `json:"type"`
	Minutes   *int    `json:"minutes"`
	DoneRule  *string `json:"done_rule"`
	Downloads *bool   `json:"downloads"`
	Comments  *bool   `json:"comments"`
	InNav     *bool   `json:"in_nav"`
	Notes     *string `json:"notes"`
}

func (c *lessonChange) check() error {
	if c.Title != nil {
		name, err := title(*c.Title, maxLessonTitle)
		if err != nil {
			return err
		}
		c.Title = &name
	}
	if c.Kind != nil {
		kind, err := lessonKind(*c.Kind)
		if err != nil {
			return err
		}
		c.Kind = &kind
	}
	if c.Type != nil && !slices.Contains(lessonTypes, *c.Type) {
		return invalid("A lesson is a video, reading, quiz, interactive activity or live class.")
	}
	if c.Minutes != nil && (*c.Minutes < 0 || *c.Minutes > maxMinutes) {
		return invalid(fmt.Sprintf("A lesson lasts up to %d minutes.", maxMinutes))
	}
	if c.DoneRule != nil && !slices.Contains(doneRules, *c.DoneRule) {
		return invalid("Choose when the lesson counts as done.")
	}
	if c.Notes != nil && len([]rune(*c.Notes)) > maxNotes {
		return invalid(fmt.Sprintf("Keep the notes to %d characters.", maxNotes))
	}
	return nil
}

// editLesson saves the lesson's title, kind, settings and notes.
func (h *Handler) editLesson(w http.ResponseWriter, r *http.Request) {
	var in lessonChange
	var out lessonDetailJSON
	err := h.edit(r, &in, "lesson", func(tx pgx.Tx, _ int64) error {
		if err := in.check(); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE teacher_course_lessons SET title = COALESCE($2, title), kind = COALESCE($3, kind),
			type = COALESCE($4, type), minutes = COALESCE($5, minutes), done_rule = COALESCE($6, done_rule),
			downloads = COALESCE($7, downloads), comments = COALESCE($8, comments), in_nav = COALESCE($9, in_nav), notes = COALESCE($10, notes)
			WHERE id = $1`, pathID(r), in.Title, in.Kind, in.Type, in.Minutes, in.DoneRule, in.Downloads, in.Comments, in.InNav, in.Notes); err != nil {
			return fmt.Errorf("save the lesson: %w", err)
		}
		var err error
		out, err = loadLesson(r.Context(), tx, pathID(r))
		return err
	})
	if err != nil {
		answer(w, "edit lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// putBlocks replaces the lesson's content blocks, in order, with each video's timestamps.
func (h *Handler) putBlocks(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Blocks []blockJSON `json:"blocks"`
	}
	var out lessonDetailJSON
	err := h.edit(r, &in, "lesson", func(tx pgx.Tx, course int64) error {
		if in.Blocks == nil {
			return invalid("Send the content blocks, or an empty list to take them all out.")
		}
		if len(in.Blocks) > maxBlocks {
			return invalid(fmt.Sprintf("A lesson holds up to %d blocks.", maxBlocks))
		}
		for i := range in.Blocks {
			if err := checkBlock(r.Context(), tx, course, &in.Blocks[i]); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `DELETE FROM teacher_course_blocks WHERE lesson_id = $1`, pathID(r)); err != nil {
			return fmt.Errorf("clear the blocks: %w", err)
		}
		for i, b := range in.Blocks {
			if err := saveBlock(r.Context(), tx, pathID(r), i, b); err != nil {
				return err
			}
		}
		var err error
		out, err = loadLesson(r.Context(), tx, pathID(r))
		return err
	})
	if err != nil {
		answer(w, "save blocks", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// checkBlock trims a block and refuses one the lesson can't keep: an unknown kind, a bad link, a file from another
// course, or a timestamp past the video's end.
func checkBlock(ctx context.Context, tx pgx.Tx, course int64, b *blockJSON) error {
	if !slices.Contains(blockKinds, b.Kind) {
		return invalid("That kind of block isn't one Maple keeps.")
	}
	name, err := title(b.Title, maxLessonTitle)
	if err != nil {
		return err
	}
	b.Title, b.Meta, b.URL = name, strings.TrimSpace(b.Meta), strings.TrimSpace(b.URL)
	if len([]rune(b.Meta)) > maxLabel {
		return invalid(fmt.Sprintf("Keep a block's note to %d characters.", maxLabel))
	}
	if b.URL != "" {
		u, err := url.Parse(b.URL)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || len(b.URL) > maxURL {
			return invalid("Give a web link that starts with https://.")
		}
		if !slices.Contains(linkKinds, b.Kind) {
			return invalid("Only YouTube, Google Drive and web link blocks hold a link.")
		}
	}
	if err := courseFile(ctx, tx, course, b.FileID, false); err != nil {
		return err
	}
	if b.PosterID != nil && b.Kind != "video" {
		return invalid("Only a video has a poster.")
	}
	if err := courseFile(ctx, tx, course, b.PosterID, true); err != nil {
		return err
	}
	if b.Seconds < 0 || (b.Kind != "video" && b.Seconds != 0) {
		return invalid("Only a video has a length.")
	}
	return checkMarks(b)
}

// courseFile refuses a file that isn't one of the course's (or, for a poster, one of its images).
func courseFile(ctx context.Context, tx pgx.Tx, course int64, id *int64, image bool) error {
	if id == nil {
		return nil
	}
	var ok bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_course_resources WHERE id = $1 AND course_id = $2 AND (NOT $3 OR content_type LIKE 'image/%'))`,
		*id, course, image).Scan(&ok); err != nil {
		return fmt.Errorf("the block's file: %w", err)
	}
	switch {
	case !ok && image:
		return invalid("A video's poster is one of this course's images.")
	case !ok:
		return invalid("That file isn't one of this course's files.")
	}
	return nil
}

// checkMarks sorts a video's timestamps and refuses any that are bad or past the video's end.
func checkMarks(b *blockJSON) error {
	if len(b.Marks) > 0 && b.Kind != "video" {
		return invalid("Only a video has timestamps.")
	}
	if len(b.Marks) > maxMarks {
		return invalid(fmt.Sprintf("A video holds up to %d timestamps.", maxMarks))
	}
	for i := range b.Marks {
		m := &b.Marks[i]
		m.Label = strings.TrimSpace(m.Label)
		if m.Kind == "" {
			m.Kind = "moment"
		}
		switch {
		case m.Label == "" || len([]rune(m.Label)) > maxModuleTitle:
			return invalid("Give each timestamp a short label.")
		case !slices.Contains(markKinds, m.Kind):
			return invalid("That kind of timestamp isn't one Maple keeps.")
		case m.At < 0 || (b.Seconds > 0 && m.At > b.Seconds):
			return invalid("A timestamp falls within the video.")
		}
	}
	slices.SortStableFunc(b.Marks, func(x, y markJSON) int { return x.At - y.At })
	return nil
}

func saveBlock(ctx context.Context, tx pgx.Tx, lesson int64, position int, b blockJSON) error {
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_blocks (lesson_id, kind, title, meta, file_id, poster_file_id, url, seconds, position)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, lesson, b.Kind, b.Title, b.Meta, b.FileID, b.PosterID, b.URL, b.Seconds, position).Scan(&id); err != nil {
		return fmt.Errorf("save a block: %w", err)
	}
	for _, m := range b.Marks {
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_marks (block_id, at, label, kind) VALUES ($1, $2, $3, $4)`, id, m.At, m.Label, m.Kind); err != nil {
			return fmt.Errorf("save a timestamp: %w", err)
		}
	}
	return nil
}

// putQuestions replaces the lesson's questions, in order.
func (h *Handler) putQuestions(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Questions []questionJSON `json:"questions"`
	}
	var out lessonDetailJSON
	err := h.edit(r, &in, "lesson", func(tx pgx.Tx, _ int64) error {
		if in.Questions == nil {
			return invalid("Send the questions, or an empty list to take them all out.")
		}
		if len(in.Questions) > maxQuestions {
			return invalid(fmt.Sprintf("A lesson holds up to %d questions.", maxQuestions))
		}
		for i := range in.Questions {
			if err := checkQuestion(&in.Questions[i]); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `DELETE FROM teacher_course_questions WHERE lesson_id = $1`, pathID(r)); err != nil {
			return fmt.Errorf("clear the questions: %w", err)
		}
		for i, q := range in.Questions {
			if _, err := tx.Exec(r.Context(), `INSERT INTO teacher_course_questions (lesson_id, question, answer, options, position)
				VALUES ($1, $2, $3, $4, $5)`, pathID(r), q.Question, q.Answer, q.Options, i); err != nil {
				return fmt.Errorf("save a question: %w", err)
			}
		}
		var err error
		out, err = loadLesson(r.Context(), tx, pathID(r))
		return err
	})
	if err != nil {
		answer(w, "save questions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func checkQuestion(q *questionJSON) error {
	q.Question, q.Answer = strings.TrimSpace(q.Question), strings.TrimSpace(q.Answer)
	if q.Question == "" || len([]rune(q.Question)) > 1000 {
		return invalid("Write each question, in up to 1,000 characters.")
	}
	if q.Answer == "" || len([]rune(q.Answer)) > 500 {
		return invalid("Give each question its answer, in up to 500 characters.")
	}
	if len(q.Options) > maxOptions {
		return invalid(fmt.Sprintf("A question has up to %d choices.", maxOptions))
	}
	options := make([]string, 0, len(q.Options))
	for _, o := range q.Options {
		if o = strings.TrimSpace(o); o != "" {
			options = append(options, o)
		}
	}
	if len(options) > 0 && !slices.Contains(options, q.Answer) {
		return invalid("A question's answer is one of its choices.")
	}
	q.Options = options
	return nil
}

// putObjectives replaces the course's learning objectives, in order.
func (h *Handler) putObjectives(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Objectives []string `json:"objectives"`
	}
	var out courseJSON
	err := h.edit(r, &in, "course", func(tx pgx.Tx, course int64) error {
		if in.Objectives == nil {
			return invalid("Send the objectives, or an empty list to take them all out.")
		}
		if len(in.Objectives) > maxQuestions {
			return invalid(fmt.Sprintf("A course has up to %d objectives.", maxQuestions))
		}
		for i, o := range in.Objectives {
			o = strings.TrimSpace(o)
			if o == "" || len([]rune(o)) > maxObjective {
				return invalid(fmt.Sprintf("Write each objective, in up to %d characters.", maxObjective))
			}
			in.Objectives[i] = o
		}
		if _, err := tx.Exec(r.Context(), `DELETE FROM teacher_course_objectives WHERE course_id = $1`, course); err != nil {
			return fmt.Errorf("clear the objectives: %w", err)
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO teacher_course_objectives (course_id, text, position)
			SELECT $1, o.text, o.n - 1 FROM unnest($2::text[]) WITH ORDINALITY AS o(text, n)`, course, in.Objectives); err != nil {
			return fmt.Errorf("save the objectives: %w", err)
		}
		var err error
		out, err = load(r.Context(), tx, course)
		return err
	})
	if err != nil {
		answer(w, "save objectives", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.present(out))
}

// loadLesson reads a lesson with its settings, blocks with their timestamps, and questions, in order.
func loadLesson(ctx context.Context, tx pgx.Tx, id int64) (lessonDetailJSON, error) {
	var l lessonDetailJSON
	if err := tx.QueryRow(ctx, `SELECT l.id, l.title, l.kind, l.module_id, m.course_id, l.type, l.minutes, l.done_rule, l.downloads, l.comments, l.in_nav, l.notes
		FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id WHERE l.id = $1`, id).
		Scan(&l.ID, &l.Title, &l.Kind, &l.ModuleID, &l.CourseID, &l.Type, &l.Minutes, &l.DoneRule, &l.Downloads, &l.Comments, &l.InNav, &l.Notes); err != nil {
		return l, fmt.Errorf("the lesson: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT b.id, b.kind, b.title, b.meta, b.file_id, b.poster_file_id, b.url, b.seconds,
		  COALESCE((SELECT json_agg(json_build_object('at', k.at, 'label', k.label, 'kind', k.kind) ORDER BY k.at, k.id)
		    FROM teacher_course_marks k WHERE k.block_id = b.id), '[]')
		FROM teacher_course_blocks b WHERE b.lesson_id = $1 ORDER BY b.position, b.id`, id)
	if err != nil {
		return l, fmt.Errorf("the blocks: %w", err)
	}
	if l.Blocks, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (blockJSON, error) {
		var b blockJSON
		return b, row.Scan(&b.ID, &b.Kind, &b.Title, &b.Meta, &b.FileID, &b.PosterID, &b.URL, &b.Seconds, &b.Marks)
	}); err != nil {
		return l, fmt.Errorf("the blocks: %w", err)
	}
	rows, err = tx.Query(ctx, `SELECT id, question, answer, options FROM teacher_course_questions WHERE lesson_id = $1 ORDER BY position, id`, id)
	if err != nil {
		return l, fmt.Errorf("the questions: %w", err)
	}
	if l.Questions, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (questionJSON, error) {
		var q questionJSON
		return q, row.Scan(&q.ID, &q.Question, &q.Answer, &q.Options)
	}); err != nil {
		return l, fmt.Errorf("the questions: %w", err)
	}
	return l, nil
}
