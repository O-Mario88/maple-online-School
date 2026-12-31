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
	// A video that stops for questions every minute is no longer a lesson.
	maxVideoPrompts    = 6
	maxVideoPromptText = 300
	maxVideoPromptNote = 1000
	compareKind        = "compare"
)

// predict: what comes next; pause: work something out; compare: their answer beside the teacher's; takeaway: what
// they keep from the lesson.
var videoPromptKinds = []string{"predict", "pause", compareKind, "takeaway"}

// Refusals of a set of questions for a recording.
var (
	ErrNoRecording    = errors.New("the lesson has no recording")
	ErrNewerRecording = errors.New("the lesson has a newer recording")
	ErrPromptAnswered = errors.New("learners have answered this question")
)

// VideoPrompts is the questions of a lesson's newest recording, as its teacher works on them.
type VideoPrompts struct {
	// None until the lesson is recorded.
	Recording *int64        `json:"recording"`
	Seconds   int32         `json:"seconds"`
	Prompts   []VideoPrompt `json:"prompts"`
	// Earlier is the questions of the recording before this one while this one has none, for the teacher to place
	// again: their moments belong to the other video.
	Earlier []VideoPrompt `json:"earlier"`
}

type VideoPrompt struct {
	ID     int64  `json:"id"`
	At     int32  `json:"at"`
	Kind   string `json:"kind"`
	Prompt string `json:"prompt"`
	Note   string `json:"note"`
	// Caption is what the transcript said there when the question was written; Moved says it says something else now.
	Caption string `json:"caption"`
	Moved   bool   `json:"moved"`
	// Left is how many learners went on without answering.
	Left    int          `json:"left"`
	Replies []VideoReply `json:"replies"`
}

type VideoReply struct {
	Learner   int64     `json:"learner"`
	Name      string    `json:"name"`
	Reply     string    `json:"reply"`
	RepliedAt time.Time `json:"replied_at"`
}

// VideoPromptsInput is the PUT body: every question the recording should have, on the recording the teacher saw.
type VideoPromptsInput struct {
	Recording int64              `json:"recording"`
	Prompts   []VideoPromptInput `json:"prompts"`
}

type VideoPromptInput struct {
	// None writes a new question.
	ID     *int64 `json:"id"`
	At     int32  `json:"at"`
	Kind   string `json:"kind"`
	Prompt string `json:"prompt"`
	Note   string `json:"note"`
}

// cleaned is the input with its words trimmed, in the order of the video, or a message for a 400. A length of 0 is not
// known, so any moment is taken.
func (in VideoPromptsInput) cleaned(seconds int32) ([]VideoPromptInput, string) {
	if len(in.Prompts) > maxVideoPrompts {
		return nil, fmt.Sprintf("Ask at most %d questions in one video.", maxVideoPrompts)
	}
	out := make([]VideoPromptInput, 0, len(in.Prompts))
	moments, ids := map[int32]bool{}, map[int64]bool{}
	for _, p := range in.Prompts {
		p.Prompt, p.Note = strings.TrimSpace(p.Prompt), strings.TrimSpace(p.Note)
		switch {
		case !slices.Contains(videoPromptKinds, p.Kind):
			return nil, "Choose what each question asks for."
		case p.Prompt == "":
			return nil, "Write each question."
		case utf8.RuneCountInString(p.Prompt) > maxVideoPromptText:
			return nil, fmt.Sprintf("Keep each question under %d characters.", maxVideoPromptText)
		case utf8.RuneCountInString(p.Note) > maxVideoPromptNote:
			return nil, fmt.Sprintf("Keep each note under %d characters.", maxVideoPromptNote)
		case p.Kind == compareKind && p.Note == "":
			return nil, "Write your own answer for learners to compare theirs with."
		case p.At < 0 || (seconds > 0 && p.At > seconds):
			return nil, "Put each question at a moment inside the video."
		case moments[p.At]:
			return nil, "Two questions are at the same moment."
		case p.ID != nil && ids[*p.ID]:
			return nil, "The same question is there twice."
		}
		moments[p.At] = true
		if p.ID != nil {
			ids[*p.ID] = true
		}
		out = append(out, p)
	}
	slices.SortFunc(out, func(a, b VideoPromptInput) int { return int(a.At - b.At) })
	return out, ""
}

// ---- the store ----------------------------------------------------------------------

// saidAtSQL is what the transcript of recording r says at a moment: the line begun last by then.
const saidAtSQL = `COALESCE((SELECT t.text FROM lesson_transcript_lines t
	WHERE t.recording_id = %s AND t.starts_at_seconds <= %s ORDER BY t.starts_at_seconds DESC, t.id DESC LIMIT 1), '')`

// VideoPrompts is the questions of the lesson's newest recording with what learners answered.
func (s *PostgresStore) VideoPrompts(ctx context.Context, lessonID int64) (VideoPrompts, error) {
	out := VideoPrompts{Prompts: []VideoPrompt{}, Earlier: []VideoPrompt{}}
	rows, err := s.pool.Query(ctx, `SELECT id, duration FROM lessons_lessonrecording WHERE lesson_id = $1
		ORDER BY created_at DESC, id DESC LIMIT 2`, lessonID)
	if err != nil {
		return out, fmt.Errorf("find the lesson's recordings: %w", err)
	}
	type recording struct {
		ID      int64
		Seconds int32
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[recording])
	if err != nil {
		return out, fmt.Errorf("find the lesson's recordings: %w", err)
	}
	if len(found) == 0 {
		return out, nil
	}
	out.Recording, out.Seconds = &found[0].ID, found[0].Seconds
	if out.Prompts, err = s.promptsOf(ctx, found[0].ID); err != nil {
		return out, err
	}
	if len(out.Prompts) == 0 && len(found) > 1 {
		if out.Earlier, err = s.promptsOf(ctx, found[1].ID); err != nil {
			return out, err
		}
	}
	return out, nil
}

func (s *PostgresStore) promptsOf(ctx context.Context, recording int64) ([]VideoPrompt, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.at_seconds, p.kind, p.prompt, p.note, p.caption,
		       p.caption <> `+fmt.Sprintf(saidAtSQL, "p.recording_id", "p.at_seconds")+`,
		       (SELECT count(*) FROM lesson_video_replies r WHERE r.prompt_id = p.id AND r.skipped)
		FROM lesson_video_prompts p WHERE p.recording_id = $1 AND p.retired_at IS NULL ORDER BY p.at_seconds, p.id`, recording)
	if err != nil {
		return nil, fmt.Errorf("read the video's questions: %w", err)
	}
	prompts, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (VideoPrompt, error) {
		p := VideoPrompt{Replies: []VideoReply{}}
		err := row.Scan(&p.ID, &p.At, &p.Kind, &p.Prompt, &p.Note, &p.Caption, &p.Moved, &p.Left)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the video's questions: %w", err)
	}
	for i := range prompts {
		if prompts[i].Replies, err = s.repliesTo(ctx, prompts[i].ID); err != nil {
			return nil, err
		}
	}
	return prompts, nil
}

func (s *PostgresStore) repliesTo(ctx context.Context, prompt int64) ([]VideoReply, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT u.id, u.full_name, r.reply, r.replied_at
		FROM lesson_video_replies r JOIN accounts_user u ON u.id = r.user_id
		WHERE r.prompt_id = $1 AND NOT r.skipped ORDER BY 2, 1`, prompt)
	if err != nil {
		return nil, fmt.Errorf("read the answers: %w", err)
	}
	replies, err := pgx.CollectRows(rows, pgx.RowToStructByPos[VideoReply])
	if err != nil {
		return nil, fmt.Errorf("read the answers: %w", err)
	}
	return replies, nil
}

// SetVideoPrompts makes these the recording's questions. One that learners have answered keeps its words and its
// moment, since their answers are to those; its note may still be put right, and taking it off keeps the answers.
func (s *PostgresStore) SetVideoPrompts(ctx context.Context, lessonID, writer, recording int64, prompts []VideoPromptInput) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := newestRecording(ctx, tx, lessonID, recording); err != nil {
			return err
		}
		kept := []int64{}
		for _, p := range prompts {
			id, err := keepPrompt(ctx, tx, recording, writer, p)
			if err != nil {
				return err
			}
			kept = append(kept, id)
		}
		return takeOffOthers(ctx, tx, recording, kept)
	})
}

// newestRecording locks the recording, refusing one that is no longer the lesson's newest.
func newestRecording(ctx context.Context, tx pgx.Tx, lessonID, recording int64) error {
	var newest int64
	err := tx.QueryRow(ctx, `SELECT id FROM lessons_lessonrecording WHERE lesson_id = $1
		ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`, lessonID).Scan(&newest)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNoRecording
	}
	if err != nil {
		return fmt.Errorf("find the lesson's recording: %w", err)
	}
	if newest != recording {
		return ErrNewerRecording
	}
	return nil
}

func keepPrompt(ctx context.Context, tx pgx.Tx, recording, writer int64, p VideoPromptInput) (int64, error) {
	said := fmt.Sprintf(saidAtSQL, "$1::bigint", "$2::int")
	if p.ID == nil {
		var id int64
		err := tx.QueryRow(ctx, `INSERT INTO lesson_video_prompts (recording_id, at_seconds, kind, prompt, note, written_by, caption)
			VALUES ($1::bigint, $2::int, $3, $4, $5, $6, `+said+`) RETURNING id`,
			recording, p.At, p.Kind, p.Prompt, p.Note, writer).Scan(&id)
		if err != nil {
			return 0, fmt.Errorf("write a video question: %w", err)
		}
		return id, nil
	}
	var same, answered bool
	err := tx.QueryRow(ctx, `
		SELECT at_seconds = $3 AND kind = $4 AND prompt = $5,
		       EXISTS (SELECT 1 FROM lesson_video_replies r WHERE r.prompt_id = p.id AND NOT r.skipped)
		FROM lesson_video_prompts p WHERE p.id = $1 AND p.recording_id = $2 AND p.retired_at IS NULL FOR UPDATE`,
		*p.ID, recording, p.At, p.Kind, p.Prompt).Scan(&same, &answered)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("find a video question: %w", err)
	}
	if answered && !same {
		return 0, ErrPromptAnswered
	}
	// Saving is the teacher looking at the question where it is, so its caption is taken again.
	if _, err := tx.Exec(ctx, `UPDATE lesson_video_prompts SET at_seconds = $2::int, kind = $4, prompt = $5, note = $6, caption = `+said+`
		WHERE id = $3 AND recording_id = $1::bigint`, recording, p.At, *p.ID, p.Kind, p.Prompt, p.Note); err != nil {
		return 0, fmt.Errorf("change a video question: %w", err)
	}
	return *p.ID, nil
}

// takeOffOthers takes off the recording's other questions: one nobody met goes, and one learners met is put aside.
func takeOffOthers(ctx context.Context, tx pgx.Tx, recording int64, kept []int64) error {
	if _, err := tx.Exec(ctx, `UPDATE lesson_video_prompts p SET retired_at = now()
		WHERE p.recording_id = $1 AND p.retired_at IS NULL AND NOT p.id = ANY($2)
		  AND EXISTS (SELECT 1 FROM lesson_video_replies r WHERE r.prompt_id = p.id)`, recording, kept); err != nil {
		return fmt.Errorf("put answered questions aside: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM lesson_video_prompts
		WHERE recording_id = $1 AND retired_at IS NULL AND NOT id = ANY($2)`, recording, kept); err != nil {
		return fmt.Errorf("take questions off: %w", err)
	}
	return nil
}

// videoAnswered reports whether learners wrote answers in the recording, holding it so none arrives meanwhile.
func videoAnswered(ctx context.Context, tx pgx.Tx, recording int64) (bool, error) {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM lesson_video_prompts WHERE recording_id = $1 FOR UPDATE`, recording); err != nil {
		return false, fmt.Errorf("hold the video's questions: %w", err)
	}
	var answered bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM lesson_video_replies r JOIN lesson_video_prompts p ON p.id = r.prompt_id
		WHERE p.recording_id = $1 AND NOT r.skipped)`, recording).Scan(&answered); err != nil {
		return false, fmt.Errorf("look for answers in the recording: %w", err)
	}
	return answered, nil
}

// ---- the routes ---------------------------------------------------------------------

func (h *Handler) videoPrompts(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if l, ok := h.managedLesson(w, r, v, pathID(r)); ok {
		h.writeVideoPrompts(w, r, l.ID)
	}
}

func (h *Handler) writeVideoPrompts(w http.ResponseWriter, r *http.Request, lessonID int64) {
	out, err := h.store.VideoPrompts(r.Context(), lessonID)
	if err != nil {
		serverError(w, "read video questions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) setVideoPrompts(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in VideoPromptsInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	l, ok := h.managedLesson(w, r, v, pathID(r))
	if !ok {
		return
	}
	now, err := h.store.VideoPrompts(r.Context(), l.ID)
	if err != nil {
		serverError(w, "read video questions", err)
		return
	}
	prompts, msg := in.cleaned(now.Seconds)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	switch err := h.store.SetVideoPrompts(r.Context(), l.ID, v.UserID, in.Recording, prompts); {
	case err == nil:
		h.writeVideoPrompts(w, r, l.ID)
	case errors.Is(err, ErrNoRecording):
		httpx.WriteError(w, http.StatusConflict, "no_recording", "This lesson has no recording to put questions in yet.")
	case errors.Is(err, ErrNewerRecording):
		httpx.WriteError(w, http.StatusConflict, "newer_recording", "This lesson has a newer recording. Open it again to place your questions in that one.")
	case errors.Is(err, ErrPromptAnswered):
		httpx.WriteError(w, http.StatusConflict, "answered", "Learners have answered that question, so its words and its moment stay. Take it off and write a new one.")
	case errors.Is(err, ErrNotFound):
		badRequest(w, "One of those questions isn't in this video any more. Open the lesson again.")
	default:
		serverError(w, "set video questions", err)
	}
}
