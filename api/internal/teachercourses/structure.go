package teachercourses

import (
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
	httpx.WriteJSON(w, http.StatusOK, h.present(course))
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
