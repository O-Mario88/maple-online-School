package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxCourseTitle = 120
	maxDescription = 2000
	maxLabel       = 80
)

type lessonJSON struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
	// Questions counts the lesson's check questions (a module quiz's questions).
	Questions int    `json:"questions"`
	Type      string `json:"type"`
	Minutes   int    `json:"minutes"`
	// Topic is the curriculum topic the lesson was built from in Studio, if any.
	Topic *topicJSON `json:"topic"`
}

type topicJSON struct {
	ID         int64  `json:"id"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	Competency string `json:"competency"`
}

type moduleJSON struct {
	ID      int64        `json:"id"`
	Title   string       `json:"title"`
	Lessons []lessonJSON `json:"lessons"`
}

// summaryJSON is a course in the teacher's list.
type summaryJSON struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	Status    string    `json:"status"`
	Board     string    `json:"board"`
	Subject   string    `json:"subject"`
	Lessons   int       `json:"lessons"`
	UpdatedAt time.Time `json:"updated_at"`
}

// previewJSON is the course's first video: its poster (one of the course's images) and its length.
type previewJSON struct {
	PosterFileID *int64  `json:"-"`
	PosterURL    *string `json:"poster_url"`
	Seconds      int     `json:"seconds"`
}

// courseJSON is the course with its modules and lessons in order.
type courseJSON struct {
	summaryJSON
	Description string       `json:"description"`
	Objectives  []string     `json:"objectives"`
	Modules     []moduleJSON `json:"modules"`
	settingsJSON
	CoverURL *string `json:"cover_url"`
	// Preview and SampleQuestion are what Studio's review shows of the course: its first video and first question.
	Preview        previewJSON   `json:"preview"`
	SampleQuestion *questionJSON `json:"sample_question"`
	ReviewNote     string        `json:"review_note"`
	ItemID         *int64        `json:"item_id"`
	PublishedAt    *time.Time    `json:"published_at"`
	Checks         checksJSON    `json:"checks"`
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	teacher, err := h.teacher(r)
	if err != nil {
		answer(w, "list", err)
		return
	}
	rows, err := h.pool.Query(r.Context(), `SELECT c.id, c.title, c.status, c.board, c.subject, c.updated_at,
		  (SELECT count(*) FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id WHERE m.course_id = c.id)::int
		FROM teacher_courses c WHERE c.teacher_id = $1 ORDER BY c.updated_at DESC, c.id DESC`, teacher)
	if err != nil {
		answer(w, "list", fmt.Errorf("the courses: %w", err))
		return
	}
	courses, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (summaryJSON, error) {
		var s summaryJSON
		return s, row.Scan(&s.ID, &s.Title, &s.Status, &s.Board, &s.Subject, &s.UpdatedAt, &s.Lessons)
	})
	if err != nil {
		answer(w, "list", fmt.Errorf("the courses: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"courses": courses})
}

// create starts a draft with one module holding one lesson, as a course always has a lesson.
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title string `json:"title"`
	}
	var course courseJSON
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		if err := decode(r, &in); err != nil {
			return err
		}
		name, err := title(in.Title, maxCourseTitle)
		if err != nil {
			return err
		}
		return pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			var id int64
			if err := tx.QueryRow(r.Context(), `INSERT INTO teacher_courses (teacher_id, title) VALUES ($1, $2) RETURNING id`,
				teacher, name).Scan(&id); err != nil {
				return fmt.Errorf("add the course: %w", err)
			}
			if _, err := tx.Exec(r.Context(), `WITH m AS (INSERT INTO teacher_course_modules (course_id, title) VALUES ($1, 'Module 1') RETURNING id)
				INSERT INTO teacher_course_lessons (module_id, title) SELECT id, 'Lesson 1' FROM m`, id); err != nil {
				return fmt.Errorf("add the first lesson: %w", err)
			}
			course, err = load(r.Context(), tx, id)
			return err
		})
	}()
	if err != nil {
		answer(w, "create", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, h.present(course))
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	var course courseJSON
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		return h.read(r.Context(), func(tx pgx.Tx) error {
			id, err := owned(r.Context(), tx, teacher, "course", pathID(r), false)
			if err != nil {
				return err
			}
			course, err = load(r.Context(), tx, id)
			return err
		})
	}()
	if err != nil {
		answer(w, "get", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.present(course))
}

// setup saves Subject Setup, Pricing & Access, Completion Settings and the cover, each only when sent.
func (h *Handler) setup(w http.ResponseWriter, r *http.Request) {
	var in courseChange
	var course courseJSON
	err := h.edit(r, &in, "course", func(tx pgx.Tx, id int64) error {
		if err := in.check(r.Context(), tx, id); err != nil {
			return err
		}
		if err := in.save(r.Context(), tx, id); err != nil {
			return err
		}
		var err error
		course, err = load(r.Context(), tx, id)
		return err
	})
	if err != nil {
		answer(w, "setup", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.present(course))
}

// duplicate copies the course, its modules and lessons with their content, to a new draft named "(copy)".
func (h *Handler) duplicate(w http.ResponseWriter, r *http.Request) {
	var course courseJSON
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		return pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			from, err := owned(r.Context(), tx, teacher, "course", pathID(r), false)
			if err != nil {
				return err
			}
			id, err := copyCourse(r.Context(), tx, from)
			if err != nil {
				return err
			}
			course, err = load(r.Context(), tx, id)
			return err
		})
	}()
	if err != nil {
		answer(w, "duplicate", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, h.present(course))
}

// load reads the course with its modules and lessons in order.
func load(ctx context.Context, tx pgx.Tx, id int64) (courseJSON, error) {
	var c courseJSON
	if err := tx.QueryRow(ctx, `SELECT id, title, status, board, subject, updated_at, description, price_kind, price_ugx, access, enrol,
		  video_done, quiz_pass, certificate, cover_file_id, item_id, published_at, review_note FROM teacher_courses WHERE id = $1`, id).
		Scan(&c.ID, &c.Title, &c.Status, &c.Board, &c.Subject, &c.UpdatedAt, &c.Description, &c.PriceKind, &c.PriceUGX, &c.Access, &c.Enrol,
			&c.VideoDone, &c.QuizPass, &c.Certificate, &c.CoverFileID, &c.ItemID, &c.PublishedAt, &c.ReviewNote); err != nil {
		return c, fmt.Errorf("the course: %w", err)
	}
	var err error
	if c.Checks, err = checks(ctx, tx, c); err != nil {
		return c, err
	}
	objectives, err := tx.Query(ctx, `SELECT text FROM teacher_course_objectives WHERE course_id = $1 ORDER BY position, id`, id)
	if err != nil {
		return c, fmt.Errorf("the objectives: %w", err)
	}
	if c.Objectives, err = pgx.CollectRows(objectives, pgx.RowTo[string]); err != nil {
		return c, fmt.Errorf("the objectives: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT m.id, m.title, l.id, l.title, l.kind, l.type, l.minutes,
		  (SELECT count(*) FROM teacher_course_questions q WHERE q.lesson_id = l.id)::int,
		  t.id, coalesce(t.code, ''), t.name, t.competency
		FROM teacher_course_modules m LEFT JOIN teacher_course_lessons l ON l.module_id = m.id
		  LEFT JOIN curriculum_topic t ON t.id = l.topic_id
		WHERE m.course_id = $1 ORDER BY m.position, m.id, l.position, l.id`, id)
	if err != nil {
		return c, fmt.Errorf("the modules: %w", err)
	}
	defer rows.Close()
	c.Modules = []moduleJSON{}
	for rows.Next() {
		var m moduleJSON
		var lesson *int64
		var lessonTitle, kind, lessonType *string
		var minutes *int
		var questions int
		var topicID *int64
		var topicName, competency *string
		var code string
		if err := rows.Scan(&m.ID, &m.Title, &lesson, &lessonTitle, &kind, &lessonType, &minutes, &questions, &topicID, &code, &topicName, &competency); err != nil {
			return c, fmt.Errorf("a module: %w", err)
		}
		if n := len(c.Modules); n == 0 || c.Modules[n-1].ID != m.ID {
			m.Lessons = []lessonJSON{}
			c.Modules = append(c.Modules, m)
		}
		if lesson != nil {
			last := &c.Modules[len(c.Modules)-1]
			l := lessonJSON{ID: *lesson, Title: *lessonTitle, Kind: *kind, Questions: questions, Type: *lessonType, Minutes: *minutes}
			if topicID != nil {
				l.Topic = &topicJSON{ID: *topicID, Code: code, Name: *topicName, Competency: *competency}
			}
			last.Lessons = append(last.Lessons, l)
			c.Lessons++
		}
	}
	if err := rows.Err(); err != nil {
		return c, fmt.Errorf("the modules: %w", err)
	}
	return c, previewOf(ctx, tx, &c)
}

// previewOf reads the course's first video block and first question, in the course's order.
func previewOf(ctx context.Context, tx pgx.Tx, c *courseJSON) error {
	err := tx.QueryRow(ctx, `SELECT b.poster_file_id, b.seconds FROM teacher_course_blocks b
		JOIN teacher_course_lessons l ON l.id = b.lesson_id JOIN teacher_course_modules m ON m.id = l.module_id
		WHERE m.course_id = $1 AND b.kind = 'video'
		ORDER BY m.position, m.id, l.position, l.id, b.position, b.id LIMIT 1`, c.ID).Scan(&c.Preview.PosterFileID, &c.Preview.Seconds)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("the course's first video: %w", err)
	}
	var q questionJSON
	err = tx.QueryRow(ctx, `SELECT q.id, q.question, q.answer, q.options FROM teacher_course_questions q
		JOIN teacher_course_lessons l ON l.id = q.lesson_id JOIN teacher_course_modules m ON m.id = l.module_id
		WHERE m.course_id = $1 ORDER BY m.position, m.id, l.position, l.id, q.position, q.id LIMIT 1`, c.ID).Scan(&q.ID, &q.Question, &q.Answer, &q.Options)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return nil
	case err != nil:
		return fmt.Errorf("the course's first question: %w", err)
	}
	c.SampleQuestion = &q
	return nil
}
