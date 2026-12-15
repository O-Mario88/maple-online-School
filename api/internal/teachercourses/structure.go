package teachercourses

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxModuleTitle = 120
	maxLessonTitle = 160
)

func (h *Handler) addModule(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title string `json:"title"`
	}
	var out moduleJSON
	err := h.edit(r, &in, "course", func(tx pgx.Tx, course int64) error {
		name, err := title(in.Title, maxModuleTitle)
		if err != nil {
			return err
		}
		out = moduleJSON{Title: name, Lessons: []lessonJSON{}}
		return tx.QueryRow(r.Context(), `INSERT INTO teacher_course_modules (course_id, title, position)
			VALUES ($1, $2, (SELECT COALESCE(max(position), -1) + 1 FROM teacher_course_modules WHERE course_id = $1)) RETURNING id`,
			course, name).Scan(&out.ID)
	})
	if err != nil {
		answer(w, "add module", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) renameModule(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title string `json:"title"`
	}
	err := h.edit(r, &in, "module", func(tx pgx.Tx, _ int64) error {
		name, err := title(in.Title, maxModuleTitle)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE teacher_course_modules SET title = $2 WHERE id = $1`, pathID(r), name)
		return err
	})
	if err != nil {
		answer(w, "rename module", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": pathID(r)})
}

// removeModule deletes a module and its lessons, unless they are the course's last.
func (h *Handler) removeModule(w http.ResponseWriter, r *http.Request) {
	err := h.edit(r, nil, "module", func(tx pgx.Tx, course int64) error {
		var others int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id
			WHERE m.course_id = $1 AND m.id <> $2`, course, pathID(r)).Scan(&others); err != nil {
			return fmt.Errorf("count the lessons: %w", err)
		}
		if others == 0 {
			return errLastLesson
		}
		_, err := tx.Exec(r.Context(), `DELETE FROM teacher_course_modules WHERE id = $1`, pathID(r))
		return err
	})
	if err != nil {
		answer(w, "remove module", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) addLesson(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title string `json:"title"`
		Kind  string `json:"kind"`
	}
	var out lessonJSON
	err := h.edit(r, &in, "module", func(tx pgx.Tx, _ int64) error {
		name, err := title(in.Title, maxLessonTitle)
		if err != nil {
			return err
		}
		kind, err := lessonKind(in.Kind)
		if err != nil {
			return err
		}
		out = lessonJSON{Title: name, Kind: kind}
		return tx.QueryRow(r.Context(), `INSERT INTO teacher_course_lessons (module_id, title, kind, type, done_rule, position)
			VALUES ($1, $2, $3, CASE WHEN $3 = 'quiz' THEN 'quiz' ELSE 'video' END, CASE WHEN $3 = 'quiz' THEN 'pass_quiz' ELSE 'watch_80' END,
			  (SELECT COALESCE(max(position), -1) + 1 FROM teacher_course_lessons WHERE module_id = $1)) RETURNING id`,
			pathID(r), name, kind).Scan(&out.ID)
	})
	if err != nil {
		answer(w, "add lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// editLesson renames a lesson or changes whether it is a lesson or a quiz.
func (h *Handler) editLesson(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title *string `json:"title"`
		Kind  *string `json:"kind"`
	}
	err := h.edit(r, &in, "lesson", func(tx pgx.Tx, _ int64) error {
		if in.Title != nil {
			name, err := title(*in.Title, maxLessonTitle)
			if err != nil {
				return err
			}
			in.Title = &name
		}
		if in.Kind != nil {
			kind, err := lessonKind(*in.Kind)
			if err != nil {
				return err
			}
			in.Kind = &kind
		}
		_, err := tx.Exec(r.Context(), `UPDATE teacher_course_lessons SET title = COALESCE($2, title), kind = COALESCE($3, kind) WHERE id = $1`,
			pathID(r), in.Title, in.Kind)
		return err
	})
	if err != nil {
		answer(w, "edit lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": pathID(r)})
}

// removeLesson deletes a lesson, unless it is the course's last.
func (h *Handler) removeLesson(w http.ResponseWriter, r *http.Request) {
	err := h.edit(r, nil, "lesson", func(tx pgx.Tx, course int64) error {
		var lessons int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id
			WHERE m.course_id = $1`, course).Scan(&lessons); err != nil {
			return fmt.Errorf("count the lessons: %w", err)
		}
		if lessons <= 1 {
			return errLastLesson
		}
		_, err := tx.Exec(r.Context(), `DELETE FROM teacher_course_lessons WHERE id = $1`, pathID(r))
		return err
	})
	if err != nil {
		answer(w, "remove lesson", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// order puts the modules, and each module's lessons, in the order given. Lessons may move between modules; every
// module of the course and every lesson must be named once.
func (h *Handler) order(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Modules []struct {
			ID      int64   `json:"id"`
			Lessons []int64 `json:"lessons"`
		} `json:"modules"`
	}
	var course courseJSON
	err := h.edit(r, &in, "course", func(tx pgx.Tx, id int64) error {
		current, err := load(r.Context(), tx, id)
		if err != nil {
			return err
		}
		modules, lessons := map[int64]bool{}, map[int64]bool{}
		for _, m := range current.Modules {
			modules[m.ID] = true
			for _, l := range m.Lessons {
				lessons[l.ID] = true
			}
		}
		named := 0
		for _, m := range in.Modules {
			if !modules[m.ID] {
				return errBadOrder
			}
			delete(modules, m.ID)
			for _, l := range m.Lessons {
				if !lessons[l] {
					return errBadOrder
				}
				delete(lessons, l)
				named++
			}
		}
		if len(modules) != 0 || len(lessons) != 0 || named == 0 {
			return errBadOrder
		}
		for i, m := range in.Modules {
			if _, err := tx.Exec(r.Context(), `UPDATE teacher_course_modules SET position = $2 WHERE id = $1`, m.ID, i); err != nil {
				return fmt.Errorf("order the modules: %w", err)
			}
			if _, err := tx.Exec(r.Context(), `UPDATE teacher_course_lessons l SET module_id = $1, position = o.n - 1
				FROM unnest($2::bigint[]) WITH ORDINALITY AS o(id, n) WHERE l.id = o.id`, m.ID, m.Lessons); err != nil {
				return fmt.Errorf("order the lessons: %w", err)
			}
		}
		course, err = load(r.Context(), tx, id)
		return err
	})
	if err != nil {
		answer(w, "order", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, course)
}

// edit is a change by the teacher who owns the course, module or lesson in the path, with the JSON body read into in
// (when in is not nil).
func (h *Handler) edit(r *http.Request, in any, kind string, fn func(tx pgx.Tx, course int64) error) error {
	teacher, err := h.teacher(r)
	if err != nil {
		return err
	}
	if in != nil {
		if err := decode(r, in); err != nil {
			return err
		}
	}
	return h.change(r.Context(), teacher, kind, pathID(r), fn)
}

func lessonKind(raw string) (string, error) {
	switch raw {
	case "", "lesson":
		return "lesson", nil
	case "quiz":
		return "quiz", nil
	}
	return "", invalid("A lesson is a lesson or a quiz.")
}

// copyCourse copies a course and everything in it to a new draft, returning its id.
func copyCourse(ctx context.Context, tx pgx.Tx, from int64) (int64, error) {
	var to int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_courses (teacher_id, title, description, board, subject, cover_id,
		  price_kind, price_ugx, access, enrol, video_done, quiz_pass, certificate)
		SELECT teacher_id, left(title || ' (copy)', 120), description, board, subject, cover_id,
		  price_kind, price_ugx, access, enrol, video_done, quiz_pass, certificate
		FROM teacher_courses WHERE id = $1 RETURNING id`, from).Scan(&to); err != nil {
		return 0, fmt.Errorf("copy the course: %w", err)
	}
	for _, q := range []string{
		`INSERT INTO teacher_course_objectives (course_id, text, position) SELECT $2, text, position FROM teacher_course_objectives WHERE course_id = $1`,
		`INSERT INTO teacher_course_resources (course_id, media_id, title) SELECT $2, media_id, title FROM teacher_course_resources
		 WHERE course_id = $1 AND module_id IS NULL AND lesson_id IS NULL`,
	} {
		if _, err := tx.Exec(ctx, q, from, to); err != nil {
			return 0, fmt.Errorf("copy the course's objectives and resources: %w", err)
		}
	}
	modules, err := ids(ctx, tx, `SELECT id FROM teacher_course_modules WHERE course_id = $1 ORDER BY position, id`, from)
	if err != nil {
		return 0, err
	}
	for _, m := range modules {
		var newModule int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_modules (course_id, title, position)
			SELECT $2, title, position FROM teacher_course_modules WHERE id = $1 RETURNING id`, m, to).Scan(&newModule); err != nil {
			return 0, fmt.Errorf("copy a module: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_resources (course_id, module_id, media_id, title)
			SELECT $3, $2, media_id, title FROM teacher_course_resources WHERE module_id = $1 AND lesson_id IS NULL`, m, newModule, to); err != nil {
			return 0, fmt.Errorf("copy a module's resources: %w", err)
		}
		lessons, err := ids(ctx, tx, `SELECT id FROM teacher_course_lessons WHERE module_id = $1 ORDER BY position, id`, m)
		if err != nil {
			return 0, err
		}
		for _, l := range lessons {
			if err := copyLesson(ctx, tx, l, newModule, to); err != nil {
				return 0, err
			}
		}
	}
	return to, nil
}

// copyLesson copies a lesson, its blocks with their timestamps, its questions and its resources into a module.
func copyLesson(ctx context.Context, tx pgx.Tx, from, module, course int64) error {
	var to int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_lessons (module_id, title, kind, position, type, minutes, done_rule, downloads, comments, in_nav, notes)
		SELECT $2, title, kind, position, type, minutes, done_rule, downloads, comments, in_nav, notes FROM teacher_course_lessons WHERE id = $1
		RETURNING id`, from, module).Scan(&to); err != nil {
		return fmt.Errorf("copy a lesson: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_questions (lesson_id, question, answer, options, position)
		SELECT $2, question, answer, options, position FROM teacher_course_questions WHERE lesson_id = $1`, from, to); err != nil {
		return fmt.Errorf("copy a lesson's questions: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_resources (course_id, module_id, lesson_id, media_id, title)
		SELECT $3, $4, $2, media_id, title FROM teacher_course_resources WHERE lesson_id = $1`, from, to, course, module); err != nil {
		return fmt.Errorf("copy a lesson's resources: %w", err)
	}
	blocks, err := ids(ctx, tx, `SELECT id FROM teacher_course_blocks WHERE lesson_id = $1 ORDER BY position, id`, from)
	if err != nil {
		return err
	}
	for _, b := range blocks {
		var newBlock int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_blocks (lesson_id, kind, title, meta, media_id, url, seconds, position)
			SELECT $2, kind, title, meta, media_id, url, seconds, position FROM teacher_course_blocks WHERE id = $1 RETURNING id`, b, to).Scan(&newBlock); err != nil {
			return fmt.Errorf("copy a block: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_marks (block_id, at, label, kind)
			SELECT $2, at, label, kind FROM teacher_course_marks WHERE block_id = $1`, b, newBlock); err != nil {
			return fmt.Errorf("copy a video's timestamps: %w", err)
		}
	}
	return nil
}

// ids runs a query of one id column.
func ids(ctx context.Context, tx pgx.Tx, query string, args ...any) ([]int64, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}
