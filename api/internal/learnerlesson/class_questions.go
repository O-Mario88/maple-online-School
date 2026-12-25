package learnerlesson

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	classQuestionsPath = pathLesson + "{id}/class-questions/"
	// fewestVotes is how many votes show without telling a learner what one classmate chose.
	fewestVotes = 3
)

// ClassQuestion is a question the teacher put to the lesson's live class, as one learner of it may see it. What the
// class answered comes only once it has closed, and never with a name.
type ClassQuestion struct {
	ID       int64    `json:"id"`
	Kind     string   `json:"kind"`
	Question string   `json:"question"`
	Options  []string `json:"options"`
	Open     bool     `json:"open"`
	// Seconds left of an open one that closes by itself, so a learner's own clock doesn't matter.
	ClosesIn *int      `json:"closes_in"`
	Mine     *MyAnswer `json:"mine"`
	// Each option's votes and the right one, for a closed vote with enough votes in it.
	Totals  []int  `json:"totals"`
	Correct *int16 `json:"correct"`
	// The solutions the teacher chose to show, once closed.
	Solutions []string `json:"solutions"`
}

// MyAnswer is what the learner chose or wrote.
type MyAnswer struct {
	Choice *int16 `json:"choice"`
	Text   string `json:"text"`
}

// ClassQuestions is what the class has been asked, the newest first.
type ClassQuestions struct {
	Questions []ClassQuestion `json:"questions"`
}

type classAnswerIn struct {
	Choice *int16 `json:"choice"`
	Text   string `json:"text"`
}

func (h *Handler) classQuestions(w http.ResponseWriter, r *http.Request) {
	user, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	questions, err := h.askedOf(r.Context(), user, lesson, nil)
	if err != nil {
		serverError(w, "read class questions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, ClassQuestions{Questions: questions})
}

// askedOf reads the questions the lesson's class has been asked, or one of them.
func (h *Handler) askedOf(ctx context.Context, user, lesson int64, only *int64) ([]ClassQuestion, error) {
	rows, err := h.pool.Query(ctx, `
		WITH asked AS (
		  SELECT q.*, live_class_question_closed(q.closes_at, q.closed_at) AS closed
		  FROM live_class_questions q JOIN live_sessions_livesession s ON s.id = q.session_id
		  WHERE s.lesson_id = $2 AND q.opened_at IS NOT NULL AND ($3::bigint IS NULL OR q.id = $3))
		SELECT q.id, q.kind, q.question, q.options, NOT q.closed, live_class_question_seconds(q.closes_at, q.closed_at), a.user_id IS NOT NULL, a.choice, COALESCE(a.answer, ''),
		  CASE WHEN q.closed THEN q.correct END,
		  CASE WHEN q.closed AND q.kind = 'vote' AND (SELECT count(*) FROM live_class_answers v WHERE v.question_id = q.id) >= $4 THEN
		    ARRAY(SELECT (SELECT count(*) FROM live_class_answers v WHERE v.question_id = q.id AND v.choice = o)::int
		          FROM generate_series(0, cardinality(q.options) - 1) o ORDER BY o) END,
		  CASE WHEN q.closed THEN ARRAY(SELECT v.answer FROM live_class_answers v WHERE v.question_id = q.id AND v.shared
		    ORDER BY md5(v.question_id::text || ':' || v.user_id::text)) ELSE '{}' END
		FROM asked q LEFT JOIN live_class_answers a ON a.question_id = q.id AND a.user_id = $1
		ORDER BY q.opened_at DESC, q.id DESC`, user, lesson, only, fewestVotes)
	if err != nil {
		return nil, fmt.Errorf("read class questions: %w", err)
	}
	questions, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ClassQuestion, error) {
		var q ClassQuestion
		var answered bool
		var mine MyAnswer
		if err := row.Scan(&q.ID, &q.Kind, &q.Question, &q.Options, &q.Open, &q.ClosesIn, &answered, &mine.Choice, &mine.Text,
			&q.Correct, &q.Totals, &q.Solutions); err != nil {
			return q, err
		}
		if answered {
			q.Mine = &mine
		}
		return q, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read class questions: %w", err)
	}
	return questions, nil
}

// answerClass keeps the learner's own answer. They may change it until the question closes, since until then they
// have seen nothing of what the class answered.
func (h *Handler) answerClass(w http.ResponseWriter, r *http.Request) {
	var in classAnswerIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose or write your answer.")
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	user, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "question"), 10, 64)
	if err != nil {
		id = 0
	}
	q, err := h.classQuestion(r.Context(), user, lesson, id)
	if err == nil {
		if problem := in.problemFor(q); problem != "" {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
			return
		}
		var kept bool
		if kept, err = h.keepClassAnswer(r.Context(), user, id, in); err == nil && !kept {
			httpx.WriteError(w, http.StatusConflict, "closed", "Your teacher has closed this question.")
			return
		}
	}
	if err == nil {
		q, err = h.classQuestion(r.Context(), user, lesson, id)
	}
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your class doesn't have that question.")
	case err != nil:
		serverError(w, "answer a class question", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, q)
	}
}

// problemFor says why this can't be an answer to the question, or nothing.
func (in classAnswerIn) problemFor(q ClassQuestion) string {
	if q.Kind == "vote" {
		if in.Choice == nil || in.Text != "" || *in.Choice < 0 || int(*in.Choice) >= len(q.Options) {
			return "Choose one of the options."
		}
		return ""
	}
	if in.Choice != nil || in.Text == "" {
		return "Write your answer."
	}
	if utf8.RuneCountInString(in.Text) > maxReply {
		return fmt.Sprintf("Keep your answer under %d characters.", maxReply)
	}
	return ""
}

func (h *Handler) classQuestion(ctx context.Context, user, lesson, id int64) (ClassQuestion, error) {
	questions, err := h.askedOf(ctx, user, lesson, &id)
	if err != nil {
		return ClassQuestion{}, err
	}
	if len(questions) == 0 {
		return ClassQuestion{}, pgx.ErrNoRows
	}
	return questions[0], nil
}

// keepClassAnswer keeps the answer while the question is open, and reports whether it was. The question is held, so it
// can't close and show what the class answered in between.
func (h *Handler) keepClassAnswer(ctx context.Context, user, question int64, in classAnswerIn) (bool, error) {
	tag, err := h.pool.Exec(ctx, `
		WITH open AS (
		  SELECT id FROM live_class_questions WHERE id = $1 AND opened_at IS NOT NULL AND NOT live_class_question_closed(closes_at, closed_at)
		  FOR SHARE)
		INSERT INTO live_class_answers (question_id, user_id, choice, answer) SELECT id, $2::bigint, $3::smallint, $4::text FROM open
		ON CONFLICT (question_id, user_id) DO UPDATE SET choice = EXCLUDED.choice, answer = EXCLUDED.answer, answered_at = now()`,
		question, user, in.Choice, in.Text)
	if err != nil {
		return false, fmt.Errorf("keep a class answer: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}
