package lessons

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxCheckWords   = 300
	maxCheckAnswer  = 200
	minCheckAnswers = 2
	maxCheckAnswers = 6
	demonstrating   = "demonstrating"
)

// Refusals of a quick check.
var (
	ErrCheckAnswered = errors.New("learners have answered the quick check")
	ErrNotInTopic    = errors.New("the outcome is not one of the lesson's topic")
)

// QuickCheck is the one question a lesson ends with, as its teacher writes it.
type QuickCheck struct {
	Question  string   `json:"question"`
	Options   []string `json:"options"`
	Answer    *int     `json:"answer"`
	RightNote string   `json:"right_note"`
	WrongNote string   `json:"wrong_note"`
	// Outcome is the learning outcome of the lesson's topic it looks at.
	Outcome *int64 `json:"outcome_id"`
}

// QuickCheckPage is a lesson's quick check with how each learner of the class answered it at first.
type QuickCheckPage struct {
	Check *QuickCheck `json:"check"`
	// Outcomes are the ones the check can look at.
	Outcomes []LessonOutcome `json:"outcomes"`
	Learners []CheckLearner  `json:"learners"`
}

type LessonOutcome struct {
	ID   int64  `json:"id"`
	Text string `json:"text"`
}

type CheckLearner struct {
	Learner int64  `json:"learner"`
	Name    string `json:"name"`
	// First is right, wrong or not_answered.
	First      string     `json:"first"`
	AnsweredAt *time.Time `json:"answered_at"`
}

// Baseline is where a lesson's class stands on each outcome of the lesson's topic, learners with no result included.
type Baseline struct {
	Learners int               `json:"learners"`
	Outcomes []BaselineOutcome `json:"outcomes"`
}

type BaselineOutcome struct {
	LessonOutcome
	// Assessed counts learners a teacher has given a level, and Demonstrated those of them now demonstrating.
	Assessed     int `json:"assessed"`
	Demonstrated int `json:"demonstrated"`
	// NoResult counts learners with no level who have tried nothing on it.
	NoResult int               `json:"no_result"`
	Learners []BaselineLearner `json:"learners"`
}

type BaselineLearner struct {
	Learner int64  `json:"learner"`
	Name    string `json:"name"`
	// Level is the teacher's latest; nil without one.
	Level *string `json:"level"`
	// FirstMarks of FirstMax are from the learner's first try at each exercise and quick check on the outcome. They
	// are never a level.
	FirstMarks int `json:"first_marks"`
	FirstMax   int `json:"first_max"`
}

// cleaned is the check with its words trimmed, or a message for a 400.
func (c QuickCheck) cleaned() (QuickCheck, string) {
	c.Question, c.RightNote, c.WrongNote = strings.TrimSpace(c.Question), strings.TrimSpace(c.RightNote), strings.TrimSpace(c.WrongNote)
	options := make([]string, 0, len(c.Options))
	for _, o := range c.Options {
		options = append(options, strings.TrimSpace(o))
	}
	c.Options = options
	long := func(s string, most int) bool { return utf8.RuneCountInString(s) > most }
	different := slices.Compact(slices.Sorted(slices.Values(options)))
	switch {
	case c.Question == "":
		return c, "Write the question."
	case long(c.Question, maxCheckWords), long(c.RightNote, maxCheckWords), long(c.WrongNote, maxCheckWords):
		return c, fmt.Sprintf("Keep the question and each note to %d characters.", maxCheckWords)
	case len(options) < minCheckAnswers || len(options) > maxCheckAnswers:
		return c, fmt.Sprintf("Give between %d and %d answers to choose from.", minCheckAnswers, maxCheckAnswers)
	case slices.Contains(options, ""):
		return c, "Write each answer."
	case slices.ContainsFunc(options, func(o string) bool { return long(o, maxCheckAnswer) }):
		return c, fmt.Sprintf("Keep each answer to %d characters.", maxCheckAnswer)
	case len(different) != len(options):
		return c, "Two of the answers are the same."
	case c.Answer == nil || *c.Answer < 0 || *c.Answer >= len(options):
		return c, "Choose which answer is right."
	}
	return c, ""
}

// ---- the store ----------------------------------------------------------------------

// QuickCheck is the lesson's check, the outcomes it can look at and the class's first answers.
func (s *PostgresStore) QuickCheck(ctx context.Context, lesson int64) (QuickCheckPage, error) {
	out := QuickCheckPage{}
	var c QuickCheck
	err := s.pool.QueryRow(ctx, `SELECT question, options, answer, right_note, wrong_note, outcome_id FROM lesson_quick_checks WHERE lesson_id = $1`,
		lesson).Scan(&c.Question, &c.Options, &c.Answer, &c.RightNote, &c.WrongNote, &c.Outcome)
	switch {
	case err == nil:
		out.Check = &c
	case !errors.Is(err, pgx.ErrNoRows):
		return out, fmt.Errorf("read the lesson's quick check: %w", err)
	}
	if out.Outcomes, err = s.lessonOutcomes(ctx, lesson); err != nil {
		return out, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT u.id, u.full_name,
		       CASE WHEN a.user_id IS NULL THEN 'not_answered' WHEN COALESCE(a.first_correct, a.correct) THEN 'right' ELSE 'wrong' END,
		       a.answered_at
		FROM lessons_lesson l
		JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id AND e.status = 'active'
		JOIN accounts_user u ON u.id = e.student_id
		LEFT JOIN lesson_quick_check_answers a ON a.lesson_id = l.id AND a.user_id = u.id
		WHERE l.id = $1 ORDER BY u.full_name, u.id`, lesson)
	if err != nil {
		return out, fmt.Errorf("read the class's answers: %w", err)
	}
	if out.Learners, err = pgx.CollectRows(rows, pgx.RowToStructByPos[CheckLearner]); err != nil {
		return out, fmt.Errorf("read the class's answers: %w", err)
	}
	return out, nil
}

func (s *PostgresStore) lessonOutcomes(ctx context.Context, lesson int64) ([]LessonOutcome, error) {
	rows, err := s.pool.Query(ctx, `SELECT o.id, o.description FROM lessons_lesson l
		JOIN curriculum_topiccompetency o ON o.topic_id = l.topic_id WHERE l.id = $1 AND curriculum_outcome_in_use(o.id) ORDER BY o.position, o.id`, lesson)
	if err != nil {
		return nil, fmt.Errorf("read the topic's outcomes: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[LessonOutcome])
	if err != nil {
		return nil, fmt.Errorf("read the topic's outcomes: %w", err)
	}
	return out, nil
}

// SetQuickCheck writes the lesson's check. Once a learner has answered, only its notes can change.
func (s *PostgresStore) SetQuickCheck(ctx context.Context, lesson, writer int64, c QuickCheck) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if c.Outcome != nil {
			var known bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM lessons_lesson l
				JOIN curriculum_topiccompetency o ON o.topic_id = l.topic_id WHERE l.id = $1 AND o.id = $2)`, lesson, *c.Outcome).Scan(&known); err != nil {
				return fmt.Errorf("find the outcome: %w", err)
			}
			if !known {
				return ErrNotInTopic
			}
		}
		var same bool
		err := tx.QueryRow(ctx, `SELECT question = $2 AND options = $3::text[] AND answer = $4 AND outcome_id IS NOT DISTINCT FROM $5::bigint
			FROM lesson_quick_checks WHERE lesson_id = $1 FOR UPDATE`, lesson, c.Question, c.Options, c.Answer, c.Outcome).Scan(&same)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read the quick check: %w", err)
		}
		if err == nil && !same {
			if err := unanswered(ctx, tx, lesson); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_quick_checks
			  (lesson_id, question, options, answer, right_note, wrong_note, outcome_id, written_by, written_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
			ON CONFLICT (lesson_id) DO UPDATE SET question = EXCLUDED.question, options = EXCLUDED.options, answer = EXCLUDED.answer,
			  right_note = EXCLUDED.right_note, wrong_note = EXCLUDED.wrong_note, outcome_id = EXCLUDED.outcome_id,
			  written_by = EXCLUDED.written_by, written_at = EXCLUDED.written_at`,
			lesson, c.Question, c.Options, c.Answer, c.RightNote, c.WrongNote, c.Outcome, writer); err != nil {
			return fmt.Errorf("write the quick check: %w", err)
		}
		return nil
	})
}

// RemoveQuickCheck takes the check off a lesson, unless a learner has answered it.
func (s *PostgresStore) RemoveQuickCheck(ctx context.Context, lesson int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM lesson_quick_checks WHERE lesson_id = $1 FOR UPDATE`, lesson); err != nil {
			return fmt.Errorf("hold the quick check: %w", err)
		}
		if err := unanswered(ctx, tx, lesson); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM lesson_quick_checks WHERE lesson_id = $1`, lesson); err != nil {
			return fmt.Errorf("take off the quick check: %w", err)
		}
		return nil
	})
}

// unanswered refuses once a learner has answered. The caller holds the check, so no answer arrives meanwhile.
func unanswered(ctx context.Context, tx pgx.Tx, lesson int64) error {
	var answered bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM lesson_quick_check_answers WHERE lesson_id = $1)`, lesson).Scan(&answered); err != nil {
		return fmt.Errorf("look for answers to the quick check: %w", err)
	}
	if answered {
		return ErrCheckAnswered
	}
	return nil
}

// Baseline reads the class on each outcome of the lesson's topic: the teacher's latest level, and the marks of each
// learner's first try at whatever practised it.
func (s *PostgresStore) Baseline(ctx context.Context, lesson int64) (Baseline, error) {
	outcomes, err := s.lessonOutcomes(ctx, lesson)
	if err != nil {
		return Baseline{}, err
	}
	rows, err := s.pool.Query(ctx, `
		WITH class AS (
		  SELECT u.id, u.full_name FROM lessons_lesson l
		  JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id AND e.status = 'active'
		  JOIN accounts_user u ON u.id = e.student_id WHERE l.id = $1),
		outcome AS (
		  SELECT o.id FROM lessons_lesson l JOIN curriculum_topiccompetency o ON o.topic_id = l.topic_id WHERE l.id = $1),
		firsts AS (
		  SELECT DISTINCT ON (a.learner_id, a.exercise_id) a.id, a.learner_id FROM exercise_attempts a
		  WHERE a.learner_id IN (SELECT id FROM class) ORDER BY a.learner_id, a.exercise_id, a.submitted_at, a.id),
		tries AS (
		  SELECT f.learner_id, m.outcome_id, m.marks::int AS marks, m.max_marks::int AS most
		  FROM firsts f JOIN exercise_attempt_outcomes m ON m.attempt_id = f.id
		  UNION ALL
		  SELECT a.user_id, c.outcome_id, COALESCE(a.first_correct, a.correct)::int, 1
		  FROM lesson_quick_check_answers a JOIN lesson_quick_checks c ON c.lesson_id = a.lesson_id
		  WHERE a.user_id IN (SELECT id FROM class)),
		tried AS (SELECT learner_id, outcome_id, sum(marks)::int AS marks, sum(most)::int AS most FROM tries GROUP BY 1, 2)
		SELECT o.id, c.id, c.full_name,
		       (SELECT v.level FROM competency_evidence v WHERE v.learner_id = c.id AND v.competency_id = o.id AND v.superseded_at IS NULL
		        ORDER BY v.recorded_at DESC, v.id DESC LIMIT 1),
		       COALESCE(t.marks, 0), COALESCE(t.most, 0)
		FROM outcome o CROSS JOIN class c LEFT JOIN tried t ON t.outcome_id = o.id AND t.learner_id = c.id
		ORDER BY c.full_name, c.id`, lesson)
	if err != nil {
		return Baseline{}, fmt.Errorf("read the class's baseline: %w", err)
	}
	defer rows.Close()
	people := map[int64][]BaselineLearner{}
	for rows.Next() {
		var outcome int64
		var p BaselineLearner
		if err := rows.Scan(&outcome, &p.Learner, &p.Name, &p.Level, &p.FirstMarks, &p.FirstMax); err != nil {
			return Baseline{}, fmt.Errorf("read a learner's baseline: %w", err)
		}
		people[outcome] = append(people[outcome], p)
	}
	if err := rows.Err(); err != nil {
		return Baseline{}, fmt.Errorf("read the class's baseline: %w", err)
	}
	out := Baseline{Outcomes: make([]BaselineOutcome, 0, len(outcomes))}
	for _, o := range outcomes {
		row := baselineOf(o, people[o.ID])
		out.Learners = len(row.Learners)
		out.Outcomes = append(out.Outcomes, row)
	}
	return out, nil
}

func baselineOf(o LessonOutcome, people []BaselineLearner) BaselineOutcome {
	out := BaselineOutcome{LessonOutcome: o, Learners: append([]BaselineLearner{}, people...)}
	for _, p := range people {
		switch {
		case p.Level != nil:
			out.Assessed++
			if *p.Level == demonstrating {
				out.Demonstrated++
			}
		case p.FirstMax == 0:
			out.NoResult++
		}
	}
	return out
}

// ---- the routes ---------------------------------------------------------------------

// taught is the lesson in the path, for whoever may change it, and who is asking.
func (h *Handler) taught(w http.ResponseWriter, r *http.Request) (Lesson, int64, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return Lesson{}, 0, false
	}
	l, ok := h.managedLesson(w, r, v, pathID(r))
	return l, v.UserID, ok
}

func (h *Handler) quickCheck(w http.ResponseWriter, r *http.Request) {
	if l, _, ok := h.taught(w, r); ok {
		h.writeQuickCheck(w, r, l.ID)
	}
}

func (h *Handler) writeQuickCheck(w http.ResponseWriter, r *http.Request, lesson int64) {
	out, err := h.store.QuickCheck(r.Context(), lesson)
	if err != nil {
		serverError(w, "read a quick check", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) setQuickCheck(w http.ResponseWriter, r *http.Request) {
	l, user, ok := h.taught(w, r)
	if !ok {
		return
	}
	var in QuickCheck
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the question, its answers and which one is right.")
		return
	}
	check, msg := in.cleaned()
	if msg != "" {
		badRequest(w, msg)
		return
	}
	h.changedCheck(w, r, l.ID, h.store.SetQuickCheck(r.Context(), l.ID, user, check))
}

func (h *Handler) removeQuickCheck(w http.ResponseWriter, r *http.Request) {
	if l, _, ok := h.taught(w, r); ok {
		h.changedCheck(w, r, l.ID, h.store.RemoveQuickCheck(r.Context(), l.ID))
	}
}

func (h *Handler) changedCheck(w http.ResponseWriter, r *http.Request, lesson int64, err error) {
	switch {
	case err == nil:
		h.writeQuickCheck(w, r, lesson)
	case errors.Is(err, ErrNotInTopic):
		badRequest(w, "Choose an outcome of this lesson's topic.")
	case errors.Is(err, ErrCheckAnswered):
		httpx.WriteError(w, http.StatusConflict, "answered", "Learners have answered this quick check, so its question and answers stay. You can still change the notes.")
	default:
		serverError(w, "change a quick check", err)
	}
}

func (h *Handler) baseline(w http.ResponseWriter, r *http.Request) {
	l, _, ok := h.taught(w, r)
	if !ok {
		return
	}
	out, err := h.store.Baseline(r.Context(), l.ID)
	if err != nil {
		serverError(w, "read a class's baseline", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
