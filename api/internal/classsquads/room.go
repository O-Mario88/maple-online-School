package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// guides are the two people who write in a squad's own room and guide it: the class's teacher and the co-moderator
// they named. The school's leaders read and moderate it, and do not write in it.
const guides = `(c.teacher_id = $2 OR (s.co_moderator_id = $2 AND EXISTS (
	SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = $2 AND m.institution_id = c.institution_id AND m.status = 'active')))`

// guided is the squad in the path when the caller guides it; otherwise it answers Not found.
func (h *Handler) guided(w http.ResponseWriter, r *http.Request) (squadRef, bool) {
	sq, ok := h.squad(w, r)
	if !ok {
		return squadRef{}, false
	}
	var may bool
	if err := h.store.pool.QueryRow(r.Context(), `SELECT COALESCE(`+guides+`, false) FROM study_squads s JOIN classes_class c ON c.id = s.class_id WHERE s.id = $1`,
		sq.id, callerOf(r)).Scan(&may); err != nil {
		fail(w, "check who guides a class squad", err)
		return squadRef{}, false
	}
	if !may {
		notFound(w)
		return squadRef{}, false
	}
	return sq, true
}

// post is staff writing in the squad's own room, held to the same rule as a learner: no contact details, no links.
func (h *Handler) post(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.guided(w, r)
	if !ok {
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Type a message first.")
		return
	}
	text := strings.TrimSpace(in.Text)
	if why := safety.Check(text); why != "" {
		httpx.WriteError(w, http.StatusBadRequest, "held_back", why)
		return
	}
	var id int64
	if err := h.store.pool.QueryRow(r.Context(), `INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, body, from_staff)
		VALUES ($1, $2, $3 || $2::bigint, $4, true) RETURNING id`, sq.id, callerOf(r), squadchat.StaffKey, text).Scan(&id); err != nil {
		fail(w, "write in a class squad", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]int64{"id": id})
}

// pin, verify and correct are the teacher's marks on a message of the squad's own room that learners can read.
func (h *Handler) pin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Pinned bool `json:"pinned"`
	}
	h.mark(w, r, &in, func() (string, any, string) {
		return `pinned_at = CASE WHEN $3::bool THEN COALESCE(pinned_at, now()) END`, in.Pinned, ""
	})
}

func (h *Handler) verify(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Verified bool `json:"verified"`
	}
	// A message is a verified explanation or a corrected one, never both.
	h.mark(w, r, &in, func() (string, any, string) {
		return `verified_at = CASE WHEN $3::bool THEN COALESCE(verified_at, now()) END, correction = CASE WHEN $3::bool THEN '' ELSE correction END`, in.Verified, ""
	})
}

// correct writes the teacher's correction under a message; no words take it away.
func (h *Handler) correct(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Text string `json:"text"`
	}
	h.mark(w, r, &in, func() (string, any, string) {
		text := strings.TrimSpace(in.Text)
		why := ""
		if text != "" {
			why = safety.Check(text)
		}
		return `correction = $3::text, verified_at = CASE WHEN $3::text = '' THEN verified_at END`, text, why
	})
}

// mark sets one thing on a message the squad can read. what gives the change, its value, and why it is refused.
func (h *Handler) mark(w http.ResponseWriter, r *http.Request, in any, what func() (set string, value any, refusal string)) {
	sq, ok := h.guided(w, r)
	if !ok {
		return
	}
	message, ok := pathID(r, "message")
	if !ok {
		notFound(w)
		return
	}
	if err := httpx.DecodeJSON(r, in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what to change about the message.")
		return
	}
	set, value, why := what()
	if why != "" {
		httpx.WriteError(w, http.StatusBadRequest, "held_back", why)
		return
	}
	h.done(w, h.store.mark(r.Context(), sq, message, set, value))
}

func (s *store) mark(ctx context.Context, sq squadRef, message int64, set string, value any) error {
	var id int64
	err := s.pool.QueryRow(ctx, `UPDATE study_squad_messages SET `+set+`
		WHERE squad_id = $1 AND id = $2 AND activity_id IS NULL AND removed_at IS NULL AND held_at IS NULL RETURNING id`, sq.id, message, value).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return fmt.Errorf("mark the message: %w", err)
	}
	return nil
}
