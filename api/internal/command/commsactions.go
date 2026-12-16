package command

// What an admin does in Maple Command's inbox: start a conversation, write in one, react to a message or take the
// reaction back, read it, archive it or bring it back, mute it for themself, and make a task or book a meeting from
// it. Each change is made in one transaction under the signed-in admin's name.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type commsThreadRow = dbgen.CommsThreadForUpdateRow

// threadChange is one change to a conversation, made by the admin named at a moment; it answers what to send back.
type threadChange func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, me string, now time.Time) (any, error)

func badComms(w http.ResponseWriter, detail string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", detail)
}

func (h *Handler) startThread(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Text string `json:"text"`
	}
	if httpx.DecodeJSON(r, &body) != nil {
		badComms(w, "Write who the conversation is with, a colon, then the message.")
		return
	}
	name, text, no := newConversation(body.Text)
	if no != nil {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	var ref string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		actor, err := auditActor(r.Context(), q, r)
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		t, err := q.StartCommsThread(r.Context(), dbgen.StartCommsThreadParams{Name: name, At: stamp(now), CreatedBy: actor.FullName})
		if err != nil {
			return fmt.Errorf("start the conversation: %w", err)
		}
		ref = t.Ref
		return postMessage(r.Context(), q, t.ID, actor.FullName, text, now)
	})
	if err != nil {
		fail(w, "conversation", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"ref": ref})
}

// postMessage adds a message to a conversation, which it becomes the preview of.
func postMessage(ctx context.Context, q *dbgen.Queries, thread int64, by, body string, now time.Time) error {
	if _, err := q.AddCommsMessage(ctx, dbgen.AddCommsMessageParams{ThreadID: thread, At: stamp(now), ByName: by, Body: body, Mentions: CommsMentions(body)}); err != nil {
		return fmt.Errorf("the message: %w", err)
	}
	if err := q.TouchCommsThread(ctx, dbgen.TouchCommsThreadParams{ID: thread, Preview: commsPreview(by, body), LastAt: stamp(now)}); err != nil {
		return fmt.Errorf("the conversation's preview: %w", err)
	}
	return nil
}

func (h *Handler) writeMessage(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Body string `json:"body"`
	}
	if httpx.DecodeJSON(r, &in) != nil {
		badComms(w, "Write a message of up to 4,000 characters.")
		return
	}
	body, no := commsBody(in.Body)
	if no != nil {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, me string, now time.Time) (any, error) {
		return map[string]string{"ref": t.Ref}, postMessage(ctx, q, t.ID, me, body, now)
	})
}

func (h *Handler) reactToMessage(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Message int64  `json:"message"`
		Emoji   string `json:"emoji"`
	}
	if httpx.DecodeJSON(r, &in) != nil || !commsReaction(in.Emoji) {
		badComms(w, "React with 👍 or ❤️.")
		return
	}
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, me string, _ time.Time) (any, error) {
		found, err := q.CommsMessageInThread(ctx, dbgen.CommsMessageInThreadParams{ID: in.Message, ThreadID: t.ID})
		if err != nil {
			return nil, fmt.Errorf("the message: %w", err)
		}
		if !found {
			return nil, refused{http.StatusNotFound, "not_found", "That message isn't in this conversation."}
		}
		taken, err := q.TakeBackCommsReaction(ctx, dbgen.TakeBackCommsReactionParams{MessageID: in.Message, Emoji: in.Emoji, Who: me})
		if err != nil {
			return nil, fmt.Errorf("take the reaction back: %w", err)
		}
		if taken > 0 {
			return map[string]bool{"reacted": false}, nil
		}
		if err := q.AddCommsReaction(ctx, dbgen.AddCommsReactionParams{MessageID: in.Message, Emoji: in.Emoji, Who: me}); err != nil {
			return nil, fmt.Errorf("the reaction: %w", err)
		}
		return map[string]bool{"reacted": true}, nil
	})
}

func (h *Handler) readThread(w http.ResponseWriter, r *http.Request) {
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, _ string, _ time.Time) (any, error) {
		return map[string]string{"ref": t.Ref}, q.ReadCommsThread(ctx, t.ID)
	})
}

func (h *Handler) archiveThread(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Archived *bool `json:"archived"`
	}
	if httpx.DecodeJSON(r, &in) != nil || in.Archived == nil {
		badComms(w, "Say whether to archive the conversation or bring it back.")
		return
	}
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, _ string, _ time.Time) (any, error) {
		return map[string]bool{"archived": *in.Archived}, q.ArchiveCommsThread(ctx, dbgen.ArchiveCommsThreadParams{ID: t.ID, Archived: *in.Archived})
	})
}

func (h *Handler) muteThread(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Muted *bool `json:"muted"`
	}
	if httpx.DecodeJSON(r, &in) != nil || in.Muted == nil {
		badComms(w, "Say whether to mute the conversation or turn its notifications back on.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, _ string, _ time.Time) (any, error) {
		answer := map[string]bool{"muted": *in.Muted}
		if *in.Muted {
			return answer, q.MuteCommsThread(ctx, dbgen.MuteCommsThreadParams{ThreadID: t.ID, UserID: user})
		}
		return answer, q.UnmuteCommsThread(ctx, dbgen.UnmuteCommsThreadParams{ThreadID: t.ID, UserID: user})
	})
}

func (h *Handler) threadTask(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Body string `json:"body"`
	}
	if httpx.DecodeJSON(r, &in) != nil {
		badComms(w, "Write the task in up to 500 characters.")
		return
	}
	body, no := commsTask(in.Body)
	if no != nil {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, me string, now time.Time) (any, error) {
		return map[string]string{"ref": t.Ref}, q.AddCommsTask(ctx, dbgen.AddCommsTaskParams{ThreadID: t.ID, Body: body, ByName: me, At: stamp(now)})
	})
}

func (h *Handler) threadMeeting(w http.ResponseWriter, r *http.Request) {
	h.changeThread(w, r, func(ctx context.Context, q *dbgen.Queries, t commsThreadRow, me string, now time.Time) (any, error) {
		starts := nextMeeting(now)
		err := q.AddCommsMeeting(ctx, dbgen.AddCommsMeetingParams{ThreadID: t.ID, StartsAt: stamp(starts), Minutes: meetingMinutes, ByName: me, At: stamp(now)})
		return map[string]any{"starts_at": starts.UTC(), "minutes": meetingMinutes}, err
	})
}

// changeThread makes one change to the conversation named in the path, in a transaction, under the admin's name.
func (h *Handler) changeThread(w http.ResponseWriter, r *http.Request, change threadChange) {
	ref := chi.URLParam(r, "ref")
	var answer any
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		t, err := q.CommsThreadForUpdate(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "That conversation isn't in the inbox."}
		}
		if err != nil {
			return fmt.Errorf("conversation %s: %w", ref, err)
		}
		actor, err := auditActor(r.Context(), q, r)
		if err != nil {
			return err
		}
		answer, err = change(r.Context(), q, t, actor.FullName, time.Now().UTC())
		return err
	})
	if err != nil {
		fail(w, "conversation", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}
