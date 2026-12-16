package teachercourses

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// Studio builds a teacher's draft from Maple's own curriculum (no AI): the chosen subject's topics at the chosen class
// level, in the curriculum's order, split into three levels; one lesson for each topic, the first competencies as
// the course's objectives. The teacher then edits the draft in the Course editor like any other.

const (
	minutesPerPeriod = 40
	maxLessonMinutes = 600
	studioObjectives = 4
)

// studioLevels names the three levels the topics are split into, in order.
var studioLevels = [...]string{"Level 1: Foundation", "Level 2: Core Concepts", "Level 3: Exam Mastery"}

var (
	errNoTopics   = invalid("Maple has no curriculum topics for that subject at that level yet.")
	errNotOffered = invalid("The school you are working in doesn't offer that subject.")
)

// offeredHere limits the curriculum to the subjects the chosen school offers ($2; 0 means no school chosen).
const offeredHere = `($2::bigint = 0 OR EXISTS (SELECT 1 FROM institutions_institutionsubject o
	WHERE o.institution_id = $2::bigint AND o.subject_id = t.subject_id AND o.is_offered))`

// workspace is the school the teacher is working in (0 for none or their personal teaching); ok is false
// once an error has been written.
func (h *Handler) workspace(w http.ResponseWriter, r *http.Request) (int64, bool) {
	ws, ok := teacherscope.ResolveOrWrite(r.Context(), dbgen.New(h.pool), w, r, identity.UserFrom(r.Context()))
	return ws.School(), ok
}

// choiceJSON is a subject at a class level the teacher can build from.
type choiceJSON struct {
	SubjectID    int64  `json:"subject_id"`
	Subject      string `json:"subject"`
	ClassLevelID int64  `json:"class_level_id"`
	Level        string `json:"level"`
	Topics       int    `json:"topics"`
	// Mine is a subject the teacher teaches at that level in one of their classes.
	Mine bool `json:"mine"`
}

func (h *Handler) studioChoices(w http.ResponseWriter, r *http.Request) {
	teacher, err := h.teacher(r)
	if err != nil {
		answer(w, "list the studio's subjects", err)
		return
	}
	school, ok := h.workspace(w, r)
	if !ok {
		return
	}
	// In a school, the choices are that school's curriculum, and "mine" counts only its classes.
	rows, err := h.pool.Query(r.Context(), `SELECT t.subject_id, s.name, t.class_level_id, l.name, count(*)::int,
		  EXISTS (SELECT 1 FROM classes_class c JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		    WHERE c.teacher_id = $1 AND i.subject_id = t.subject_id AND c.class_level_id = t.class_level_id
		      AND ($2::bigint = 0 OR c.institution_id = $2::bigint))
		FROM curriculum_topic t JOIN curriculum_subject s ON s.id = t.subject_id JOIN curriculum_classlevel l ON l.id = t.class_level_id
		WHERE `+offeredHere+`
		GROUP BY t.subject_id, s.name, t.class_level_id, l.name, l.internal_canonical_grade
		ORDER BY 6 DESC, l.internal_canonical_grade, s.name`, teacher, school)
	if err != nil {
		answer(w, "list the studio's subjects", fmt.Errorf("the curriculum's subjects: %w", err))
		return
	}
	choices, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (choiceJSON, error) {
		var c choiceJSON
		err := row.Scan(&c.SubjectID, &c.Subject, &c.ClassLevelID, &c.Level, &c.Topics, &c.Mine)
		return c, err
	})
	if err != nil {
		answer(w, "list the studio's subjects", fmt.Errorf("the curriculum's subjects: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"choices": choices})
}

type studioTopic struct {
	id         int64
	name       string
	competency string
	periods    int
}

func (h *Handler) studioBuild(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SubjectID    int64 `json:"subject_id"`
		ClassLevelID int64 `json:"class_level_id"`
	}
	var course courseJSON
	teacher, err := h.teacher(r)
	if err != nil {
		answer(w, "build the draft", err)
		return
	}
	school, ok := h.workspace(w, r)
	if !ok {
		return
	}
	err = func() error {
		if err := decode(r, &in); err != nil {
			return err
		}
		var offered bool
		if err := h.pool.QueryRow(r.Context(), `SELECT `+offeredHere+` FROM (SELECT $1::bigint AS subject_id) t`,
			in.SubjectID, school).Scan(&offered); err != nil {
			return fmt.Errorf("the school's subjects: %w", err)
		}
		if !offered {
			return errNotOffered
		}
		return pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			var subject, level string
			if err := tx.QueryRow(r.Context(), `SELECT s.name, l.name FROM curriculum_subject s, curriculum_classlevel l WHERE s.id = $1 AND l.id = $2`,
				in.SubjectID, in.ClassLevelID).Scan(&subject, &level); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return errNoTopics
				}
				return fmt.Errorf("the subject and level: %w", err)
			}
			rows, err := tx.Query(r.Context(), `SELECT id, name, competency, coalesce(periods, 0) FROM curriculum_topic
				WHERE subject_id = $1 AND class_level_id = $2 ORDER BY term NULLS LAST, "order", id`, in.SubjectID, in.ClassLevelID)
			if err != nil {
				return fmt.Errorf("the topics: %w", err)
			}
			topics, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (studioTopic, error) {
				var t studioTopic
				err := row.Scan(&t.id, &t.name, &t.competency, &t.periods)
				return t, err
			})
			if err != nil {
				return fmt.Errorf("the topics: %w", err)
			}
			if len(topics) == 0 {
				return errNoTopics
			}
			id, err := storeStudioDraft(r, tx, teacher, in.SubjectID, in.ClassLevelID, subject, level, topics)
			if err != nil {
				return err
			}
			course, err = load(r.Context(), tx, id)
			return err
		})
	}()
	if err != nil {
		answer(w, "build the draft", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, h.present(course))
}

// levelSizes splits n topics into three levels in order, the first levels taking any remainder.
func levelSizes(n int) []int {
	sizes := make([]int, 0, len(studioLevels))
	for i := range studioLevels {
		size := n / len(studioLevels)
		if i < n%len(studioLevels) {
			size++
		}
		if size > 0 {
			sizes = append(sizes, size)
		}
	}
	return sizes
}

func storeStudioDraft(r *http.Request, tx pgx.Tx, teacher, subjectID, levelID int64, subject, level string, topics []studioTopic) (int64, error) {
	ctx := r.Context()
	description := fmt.Sprintf("Built from Maple's %s %s curriculum: %d topics in three levels.", subject, level, len(topics))
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_courses (teacher_id, title, subject, description, subject_id, class_level_id)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		teacher, clip(subject+" "+level, maxCourseTitle), clip(subject, maxLabel), clip(description, maxDescription), subjectID, levelID).Scan(&id); err != nil {
		return 0, fmt.Errorf("add the draft: %w", err)
	}
	at := 0
	for i, size := range levelSizes(len(topics)) {
		var module int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_modules (course_id, title, position) VALUES ($1, $2, $3) RETURNING id`,
			id, studioLevels[i], i).Scan(&module); err != nil {
			return 0, fmt.Errorf("add a level: %w", err)
		}
		for j, t := range topics[at : at+size] {
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_lessons (module_id, title, position, type, minutes, done_rule, topic_id)
				VALUES ($1, $2, $3, 'reading', $4, 'open', $5)`,
				module, clip(t.name, maxLessonTitle), j, min(t.periods*minutesPerPeriod, maxLessonMinutes), t.id); err != nil {
				return 0, fmt.Errorf("add a lesson: %w", err)
			}
		}
		at += size
	}
	n := 0
	for _, t := range topics {
		if t.competency == "" || n == studioObjectives {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_objectives (course_id, text, position) VALUES ($1, $2, $3)`,
			id, clip(t.competency, maxObjective), n); err != nil {
			return 0, fmt.Errorf("add an objective: %w", err)
		}
		n++
	}
	return id, nil
}
