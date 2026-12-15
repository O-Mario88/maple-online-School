package teachercourses

import (
	"context"
	"fmt"
	"net/http"
	"strings"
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

// courseJSON is the course with its modules and lessons in order.
type courseJSON struct {
	summaryJSON
	Description string       `json:"description"`
	Objectives  []string     `json:"objectives"`
	Modules     []moduleJSON `json:"modules"`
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
	httpx.WriteJSON(w, http.StatusCreated, course)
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
	httpx.WriteJSON(w, http.StatusOK, course)
}

// setup saves Subject Setup: the title, description, exam board and subject, each only when sent.
func (h *Handler) setup(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title       *string `json:"title"`
		Description *string `json:"description"`
		Board       *string `json:"board"`
		Subject     *string `json:"subject"`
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
		return h.change(r.Context(), teacher, "course", pathID(r), func(tx pgx.Tx, id int64) error {
			if in.Title != nil {
				name, err := title(*in.Title, maxCourseTitle)
				if err != nil {
					return err
				}
				in.Title = &name
			}
			for _, f := range []struct {
				v   *string
				max int
				say string
			}{{in.Description, maxDescription, "description"}, {in.Board, maxLabel, "exam board"}, {in.Subject, maxLabel, "subject"}} {
				if f.v != nil && len([]rune(strings.TrimSpace(*f.v))) > f.max {
					return invalid(fmt.Sprintf("Keep the %s to %d characters.", f.say, f.max))
				}
			}
			if _, err := tx.Exec(r.Context(), `UPDATE teacher_courses SET title = COALESCE($2, title),
				description = COALESCE(btrim($3), description), board = COALESCE(btrim($4), board), subject = COALESCE(btrim($5), subject)
				WHERE id = $1`, id, in.Title, in.Description, in.Board, in.Subject); err != nil {
				return fmt.Errorf("save the setup: %w", err)
			}
			var err error
			course, err = load(r.Context(), tx, id)
			return err
		})
	}()
	if err != nil {
		answer(w, "setup", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, course)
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
	httpx.WriteJSON(w, http.StatusCreated, course)
}

// load reads the course with its modules and lessons in order.
func load(ctx context.Context, tx pgx.Tx, id int64) (courseJSON, error) {
	var c courseJSON
	if err := tx.QueryRow(ctx, `SELECT id, title, status, board, subject, updated_at, description FROM teacher_courses WHERE id = $1`, id).
		Scan(&c.ID, &c.Title, &c.Status, &c.Board, &c.Subject, &c.UpdatedAt, &c.Description); err != nil {
		return c, fmt.Errorf("the course: %w", err)
	}
	objectives, err := tx.Query(ctx, `SELECT text FROM teacher_course_objectives WHERE course_id = $1 ORDER BY position, id`, id)
	if err != nil {
		return c, fmt.Errorf("the objectives: %w", err)
	}
	if c.Objectives, err = pgx.CollectRows(objectives, pgx.RowTo[string]); err != nil {
		return c, fmt.Errorf("the objectives: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT m.id, m.title, l.id, l.title, l.kind
		FROM teacher_course_modules m LEFT JOIN teacher_course_lessons l ON l.module_id = m.id
		WHERE m.course_id = $1 ORDER BY m.position, m.id, l.position, l.id`, id)
	if err != nil {
		return c, fmt.Errorf("the modules: %w", err)
	}
	defer rows.Close()
	c.Modules = []moduleJSON{}
	for rows.Next() {
		var m moduleJSON
		var lesson *int64
		var lessonTitle, kind *string
		if err := rows.Scan(&m.ID, &m.Title, &lesson, &lessonTitle, &kind); err != nil {
			return c, fmt.Errorf("a module: %w", err)
		}
		if n := len(c.Modules); n == 0 || c.Modules[n-1].ID != m.ID {
			m.Lessons = []lessonJSON{}
			c.Modules = append(c.Modules, m)
		}
		if lesson != nil {
			last := &c.Modules[len(c.Modules)-1]
			last.Lessons = append(last.Lessons, lessonJSON{ID: *lesson, Title: *lessonTitle, Kind: *kind})
			c.Lessons++
		}
	}
	if err := rows.Err(); err != nil {
		return c, fmt.Errorf("the modules: %w", err)
	}
	return c, nil
}
