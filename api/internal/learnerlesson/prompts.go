package learnerlesson

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const maxReply = 1000

// Prompt is a question the teacher put at a moment of the recording, with what was being said there. The teacher's
// note comes only with the learner's own answer.
type Prompt struct {
	ID      int64  `json:"id"`
	At      int64  `json:"at"`
	Kind    string `json:"kind"`
	Prompt  string `json:"prompt"`
	Caption string `json:"caption"`
	Reply   *Reply `json:"reply"`
	Note    string `json:"note"`
}

// Reply is what the learner wrote, or that they went on without answering.
type Reply struct {
	Text    string    `json:"text"`
	Skipped bool      `json:"skipped"`
	At      time.Time `json:"at"`
}

const promptSQL = `SELECT p.id, p.at_seconds, p.kind, p.prompt, p.caption, p.note, r.reply, r.skipped, r.replied_at
	FROM lesson_video_prompts p LEFT JOIN lesson_video_replies r ON r.prompt_id = p.id AND r.user_id = $1
	WHERE p.retired_at IS NULL `

func scanPrompt(row pgx.CollectableRow) (Prompt, error) {
	var p Prompt
	var note string
	var text *string
	var skipped *bool
	var at *time.Time
	if err := row.Scan(&p.ID, &p.At, &p.Kind, &p.Prompt, &p.Caption, &note, &text, &skipped, &at); err != nil {
		return Prompt{}, err
	}
	if text != nil && skipped != nil && at != nil {
		p.Reply = &Reply{Text: *text, Skipped: *skipped, At: *at}
		if !*skipped {
			p.Note = note
		}
	}
	return p, nil
}

// prompts is the questions in the lesson's newest recording, the one the page plays.
func (h *Handler) prompts(ctx context.Context, learner, recording int64) ([]Prompt, error) {
	rows, err := h.pool.Query(ctx, promptSQL+`AND p.recording_id = $2 ORDER BY p.at_seconds, p.id`, learner, recording)
	if err != nil {
		return nil, fmt.Errorf("read the video's questions: %w", err)
	}
	prompts, err := pgx.CollectRows(rows, scanPrompt)
	if err != nil {
		return nil, fmt.Errorf("read the video's questions: %w", err)
	}
	return prompts, nil
}

// replyIn is PUT …/{id}/prompts/{prompt}/: the learner's answer, or that they leave the question.
type replyIn struct {
	Text    string `json:"text"`
	Skipped bool   `json:"skipped"`
}

// reply keeps what the learner wrote. Their first answer stands: once the teacher's note is open, another would no
// longer be their own thinking.
func (h *Handler) reply(w http.ResponseWriter, r *http.Request) {
	var in replyIn
	err := httpx.DecodeJSON(r, &in)
	in.Text = strings.TrimSpace(in.Text)
	switch {
	case err != nil || in.Skipped != (in.Text == ""):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write your answer, or leave the question.")
		return
	case utf8.RuneCountInString(in.Text) > maxReply:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Keep your answer under %d characters.", maxReply))
		return
	}
	user, lesson, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "prompt"), 10, 64)
	if err != nil {
		id = 0
	}
	p, err := h.keepReply(r.Context(), user, lesson, id, in)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That question isn't in this video any more.")
	case err != nil:
		serverError(w, "keep a video answer", err)
	case p.Reply == nil || p.Reply.Text != in.Text:
		httpx.WriteError(w, http.StatusConflict, "answered", "You've already answered this question.")
	default:
		httpx.WriteJSON(w, http.StatusOK, p)
	}
}

// keepReply keeps the answer unless one already stands, and gives the question back as it now is for the learner.
func (h *Handler) keepReply(ctx context.Context, user, lesson, prompt int64, in replyIn) (Prompt, error) {
	if _, err := h.pool.Exec(ctx, `
		INSERT INTO lesson_video_replies (prompt_id, user_id, reply, skipped)
		SELECT p.id, $1::bigint, $4, $5 FROM lesson_video_prompts p
		WHERE p.id = $2 AND p.retired_at IS NULL AND p.recording_id = (`+newestSQL+`)
		ON CONFLICT (prompt_id, user_id) DO UPDATE SET reply = EXCLUDED.reply, skipped = EXCLUDED.skipped, replied_at = now()
		WHERE lesson_video_replies.skipped`, user, prompt, lesson, in.Text, in.Skipped); err != nil {
		return Prompt{}, fmt.Errorf("keep a video answer: %w", err)
	}
	rows, err := h.pool.Query(ctx, promptSQL+`AND p.id = $2 AND p.recording_id = (`+newestSQL+`)`, user, prompt, lesson)
	if err != nil {
		return Prompt{}, fmt.Errorf("read a video question: %w", err)
	}
	return pgx.CollectExactlyOneRow(rows, scanPrompt)
}

// newestSQL is the recording lesson $3's page plays.
const newestSQL = `SELECT id FROM lessons_lessonrecording WHERE lesson_id = $3 ORDER BY created_at DESC, id DESC LIMIT 1`
