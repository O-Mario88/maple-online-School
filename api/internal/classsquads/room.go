package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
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
		Text      string `json:"text"`
		ReplyTo   *int64 `json:"reply_to"`
		ClientKey string `json:"client_key"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Type a message first.")
		return
	}
	me := callerOf(r)
	var sent squadchat.Written
	if err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var err error
		sent, err = squadchat.Write(r.Context(), tx, squadchat.Draft{Squad: sq.id, Sender: me, Key: squadchat.StaffKey + strconv.FormatInt(me, 10),
			Staff: true, Text: in.Text, ReplyTo: in.ReplyTo, ClientKey: in.ClientKey})
		return err
	}); err != nil {
		h.done(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]int64{"id": sent.ID})
}

func messageFilePath(squad, message int64) string {
	return fmt.Sprintf("%s%d/messages/%d/file/", pathList, squad, message)
}

// messageFile opens the working sent with a message, held ones too, for the people who look after the squad.
func (h *Handler) messageFile(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	message, ok := pathID(r, "message")
	if !ok {
		notFound(w)
		return
	}
	f, err := squadchat.FileOf(r.Context(), h.store.pool, sq.id, message, squadchat.PageOf(r), squadchat.Reader{Moderator: true})
	if err != nil {
		h.done(w, err)
		return
	}
	workfiles.Serve(w, f.Name, f.ContentType, f.Data)
}

// answered is the teacher saying that a question is answered, or opening it again.
func (h *Handler) answered(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.guided(w, r)
	if !ok {
		return
	}
	message, ok := pathID(r, "message")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Answered bool `json:"answered"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether the question is answered.")
		return
	}
	h.done(w, pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		return squadchat.SetAnswered(r.Context(), tx, sq.id, message, 0, callerOf(r), in.Answered)
	}))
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
	h.done(w, h.store.mark(r.Context(), sq, message, callerOf(r), set, value))
}

// mark changes one thing about a message of the squad's own room. What the teacher says of its reasoning reaches the
// learners it concerns, once; a verified answer also answers the question it was given to.
func (s *store) mark(ctx context.Context, sq squadRef, message, teacher int64, set string, value any) error {
	const readable = ` WHERE squad_id = $1 AND id = $2 AND activity_id IS NULL AND removed_at IS NULL AND held_at IS NULL`
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		type state struct {
			verified   bool
			correction string
			question   *int64
		}
		var was, now state
		err := tx.QueryRow(ctx, `SELECT verified_at IS NOT NULL, correction FROM study_squad_messages`+readable+` FOR UPDATE`, sq.id, message).
			Scan(&was.verified, &was.correction)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("read the message: %w", err)
		}
		if err := tx.QueryRow(ctx, `UPDATE study_squad_messages SET `+set+readable+`
			RETURNING verified_at IS NOT NULL, correction, (SELECT q.id FROM study_squad_messages q WHERE q.id = study_squad_messages.parent_id AND q.kind = 'question' AND q.answered_at IS NULL)`,
			sq.id, message, value).Scan(&now.verified, &now.correction, &now.question); err != nil {
			return fmt.Errorf("mark the message: %w", err)
		}
		switch {
		case now.verified && !was.verified:
			if now.question != nil {
				if err := squadchat.SetAnswered(ctx, tx, sq.id, *now.question, 0, teacher, true); err != nil && !errors.Is(err, squadchat.ErrGone) {
					return err
				}
			}
			return squadchat.TellThread(ctx, tx, message, "Your teacher checked an answer in your squad", "It is marked as a correct explanation. Open your squad to read it.")
		case now.correction != "" && now.correction != was.correction:
			return squadchat.TellThread(ctx, tx, message, "Your teacher corrected something in your squad", "Open your squad to read the correction before you go on.")
		}
		return nil
	})
}
