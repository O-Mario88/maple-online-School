package learnerlesson

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

// answerIn is POST …/{id}/check/: the option the learner picked, from 0.
type answerIn struct {
	Choice *int `json:"choice"`
}

// answerOut says whether the pick was right, with the note for it.
type answerOut struct {
	Correct bool   `json:"correct"`
	Note    string `json:"note"`
}

// learnersLesson is the learner and the lesson the address names, having answered the request itself
// when the caller isn't a learner or the lesson isn't one of theirs.
func (h *Handler) learnersLesson(w http.ResponseWriter, r *http.Request) (user, lesson int64, ok bool) {
	user, ok = learner(w, r)
	if !ok {
		return 0, 0, false
	}
	lesson, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no such lesson.")
		return 0, 0, false
	}
	var mine bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM lessons_lesson l WHERE l.id = $2 AND `+mineSQL+`)`,
		user, lesson).Scan(&mine); err != nil {
		serverError(w, "find the learner's lesson", err)
		return 0, 0, false
	}
	if !mine {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no such lesson in your classes.")
		return 0, 0, false
	}
	return user, lesson, true
}

// answer marks the learner's pick in the lesson's quick check and keeps it as their last answer, beside whether their first was right.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	var in answerIn
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Choice == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Pick one of the answers.")
		return
	}
	user, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	out, found, valid, err := h.mark(r.Context(), user, lesson, *in.Choice)
	switch {
	case err != nil:
		serverError(w, "answer a quick check", err)
	case !found:
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This lesson has no quick check.")
	case !valid:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Pick one of the answers.")
	default:
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}

func (h *Handler) mark(ctx context.Context, user, lesson int64, choice int) (answerOut, bool, bool, error) {
	var options []string
	var answer int
	var right, wrong string
	err := h.pool.QueryRow(ctx, `SELECT options, answer, right_note, wrong_note FROM lesson_quick_checks WHERE lesson_id = $1`,
		lesson).Scan(&options, &answer, &right, &wrong)
	if errors.Is(err, pgx.ErrNoRows) {
		return answerOut{}, false, false, nil
	}
	if err != nil {
		return answerOut{}, false, false, fmt.Errorf("read the quick check: %w", err)
	}
	if choice < 0 || choice >= len(options) {
		return answerOut{}, true, false, nil
	}
	correct := choice == answer
	if _, err := h.pool.Exec(ctx, `
		INSERT INTO lesson_quick_check_answers (user_id, lesson_id, choice, correct, first_correct, answered_at) VALUES ($1, $2, $3, $4, $4, now())
		ON CONFLICT (user_id, lesson_id) DO UPDATE SET choice = EXCLUDED.choice, correct = EXCLUDED.correct, answered_at = now()`,
		user, lesson, choice, correct); err != nil {
		return answerOut{}, false, false, fmt.Errorf("keep the quick check answer: %w", err)
	}
	return answerOut{Correct: correct, Note: noteFor(correct, right, wrong)}, true, true, nil
}

// notesRead marks the lesson's notes read by the learner.
func (h *Handler) notesRead(w http.ResponseWriter, r *http.Request) {
	h.keep(w, r, "mark the lesson's notes read",
		`INSERT INTO lesson_note_reads (user_id, lesson_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`)
}

// save keeps the lesson on the learner's Watch Later list, as the video lessons page shows it.
func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	h.keep(w, r, "save a lesson",
		`INSERT INTO lesson_saves (user_id, lesson_id, list) VALUES ($1, $2, 'later') ON CONFLICT DO NOTHING`)
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	h.keep(w, r, "unsave a lesson", `DELETE FROM lesson_saves WHERE user_id = $1 AND lesson_id = $2 AND list = 'later'`)
}

// keep runs one statement on the learner ($1) and their lesson ($2) and answers 204.
func (h *Handler) keep(w http.ResponseWriter, r *http.Request, what, statement string) {
	user, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), statement, user, lesson); err != nil {
		serverError(w, what, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// videoFault tells the class's teacher that the lesson's video won't play for the learner.
func (h *Handler) videoFault(w http.ResponseWriter, r *http.Request) {
	_, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	var teacher *int64
	var title string
	if err := h.pool.QueryRow(r.Context(), `SELECT c.teacher_id, l.title FROM lessons_lesson l JOIN classes_class c ON c.id = l.parent_class_id
		WHERE l.id = $1`, lesson).Scan(&teacher, &title); err != nil {
		serverError(w, "read the lesson's teacher", err)
		return
	}
	messages.TellVideoFault(w, r, h.writer, teacher, title)
}
