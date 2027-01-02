package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// memberRoles are what a learner may look after in a squad; "" takes the role away.
var memberRoles = []string{"", "Coordinator", "Researcher", "Analyst", "Presenter", "Reviewer"}

// muteDays are how long a learner may be stopped writing; 0 lets them write again.
var muteDays = []int{0, 1, 3, 7}

func pathID(r *http.Request, param string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, param), 10, 64)
	return id, err == nil && id > 0
}

func callerOf(r *http.Request) int64 { return identity.UserFrom(r.Context()).ID }

// whyGiven is the reason for something that needs one.
func whyGiven(raw string) (string, error) {
	why := strings.TrimSpace(raw)
	if why == "" || utf8.RuneCountInString(why) > maxReason {
		return "", invalid("Say why, in a few words (up to 300 characters).")
	}
	return why, nil
}

// moderate makes the caller the squad's moderator: the class's teacher, or the co-moderator they named.
func (h *Handler) moderate(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	staff := callerOf(r)
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var changed bool
		err := tx.QueryRow(r.Context(), `
			UPDATE study_squads s SET moderator_id = $2 FROM classes_class c, study_squads was
			 WHERE s.id = $1 AND c.id = s.class_id AND was.id = s.id AND (c.teacher_id = $2 OR s.co_moderator_id = $2)
			RETURNING was.moderator_id IS DISTINCT FROM $2`, sq.id, staff).Scan(&changed)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("set the moderator: %w", err)
		}
		if !changed {
			return nil
		}
		if err := (event{kind: "settings_changed"}).write(r.Context(), tx, sq.id, staff); err != nil {
			return err
		}
		return record(r.Context(), tx, sq, staff, "Became a study squad's moderator", sq.title+" · "+sq.name)
	})
	h.answer(w, r, sq, err)
}

// answer sends the squad as it now is, or why the change was refused.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, sq squadRef, err error) {
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	var out Detail
	if err == nil {
		out, err = h.store.detail(r.Context(), sq, callerOf(r))
	}
	h.made(w, http.StatusOK, out, err)
}

// chatChange is what each new state of a chat is called in the squad's log and in the school's.
var chatChange = map[string]struct{ kind, action string }{
	squadchat.Open:   {"chat_opened", "Opened a study squad's chat"},
	squadchat.Paused: {"chat_paused", "Paused a study squad's chat"},
	squadchat.Closed: {"chat_closed", "Closed a study squad's chat"},
}

// setChat opens, pauses or closes a squad's chat. Whoever looks after the squad may pause or close it, and says why;
// only the class's teacher opens it, and only once everything the set-up asks is done.
func (h *Handler) setChat(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	var in struct {
		Chat   string `json:"chat"`
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || chatChange[in.Chat].kind == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Open, pause or close the chat.")
		return
	}
	h.answer(w, r, sq, h.store.setChat(r.Context(), sq, callerOf(r), in.Chat, in.Reason))
}

func (s *store) setChat(ctx context.Context, sq squadRef, staff int64, to, reason string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return s.changeChat(ctx, tx, sq, staff, to, reason) })
}

// changeChat is setChat inside the caller's transaction.
func (s *store) changeChat(ctx context.Context, tx pgx.Tx, sq squadRef, staff int64, to, reason string) error {
	var chat squadchat.State
	var teacher int64
	var learners int
	if err := tx.QueryRow(ctx, `SELECT `+squadchat.Columns+`, c.teacher_id,
			       (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id)
			  FROM study_squads s JOIN classes_class c ON c.id = s.class_id
			 WHERE s.id = $1 AND s.ended_at IS NULL FOR UPDATE OF s`, sq.id).Scan(append(chat.Dest(), &teacher, &learners)...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		return fmt.Errorf("read the squad's chat: %w", err)
	}
	why := ""
	if to == squadchat.Open {
		if staff != teacher {
			return errNotFound
		}
		if missing := s.setup(chat, learners).missing(); missing != "" {
			return refused{http.StatusConflict, "setup_incomplete", missing}
		}
	} else {
		var err error
		if why, err = whyGiven(reason); err != nil {
			return err
		}
	}
	if chat.Chat == to {
		return nil
	}
	if chat.Chat == squadchat.Closed && to == squadchat.Paused {
		return conflict("The chat is closed. Only an open chat can be paused.")
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squads SET chat = $2 WHERE id = $1`, sq.id, to); err != nil {
		return fmt.Errorf("change the squad's chat: %w", err)
	}
	if err := (event{kind: chatChange[to].kind, from: chat.Chat, to: to, reason: why}).write(ctx, tx, sq.id, staff); err != nil {
		return err
	}
	return record(ctx, tx, sq, staff, chatChange[to].action, sq.title+" · "+sq.name)
}

// mute stops one learner writing for some days, or lets them write again; whoever looks after the squad may.
func (h *Handler) mute(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	learner, ok := pathID(r, "learner")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Days int `json:"days"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !slices.Contains(muteDays, in.Days) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Mute a learner for 1, 3 or 7 days, or 0 to let them write again.")
		return
	}
	e, action, last := event{kind: "member_unmuted", learner: learner}, "Let a learner write in a study squad again", (*time.Time)(nil)
	if in.Days > 0 {
		day := time.Now().In(eastAfrica).AddDate(0, 0, in.Days)
		e.kind, action, last = "member_muted", "Muted a learner in a study squad", &day
	}
	err := h.store.change(r.Context(), sq, callerOf(r), action, "learner", learner, e, `
		UPDATE study_squad_members SET muted_until = $3::date
		 WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL AND muted_until IS DISTINCT FROM $3::date RETURNING user_id`,
		memberThere, sq.id, learner, last)
	h.answer(w, r, sq, err)
}

const memberThere = `SELECT EXISTS (SELECT 1 FROM study_squad_members WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL)`

// setRole is the class's teacher saying what a learner looks after in the squad.
func (h *Handler) setRole(w http.ResponseWriter, r *http.Request) {
	learner, _ := pathID(r, "learner")
	var in struct {
		Role string `json:"role"`
	}
	h.run(w, r, &in, "Choose a role.", func(ctx context.Context, tx pgx.Tx, sq squadRef, _ taught, _ int64) error {
		if !slices.Contains(memberRoles, in.Role) {
			return invalid("Choose Coordinator, Researcher, Analyst, Presenter, Reviewer or no role.")
		}
		var before string
		err := tx.QueryRow(ctx, `SELECT role FROM study_squad_members WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL FOR UPDATE`, sq.id, learner).Scan(&before)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("read a learner's role: %w", err)
		}
		if before == in.Role {
			return nil
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_members SET role = $3 WHERE squad_id = $1 AND user_id = $2`, sq.id, learner, in.Role); err != nil {
			return fmt.Errorf("set a learner's role: %w", err)
		}
		return tellRole(ctx, tx, sq, learner, in.Role)
	})
}

// move is the class's teacher moving a learner from this squad to another of the same class.
func (h *Handler) move(w http.ResponseWriter, r *http.Request) {
	learner, _ := pathID(r, "learner")
	var in struct {
		To int64 `json:"to"`
	}
	h.run(w, r, &in, "Choose the squad to move the learner to.", func(ctx context.Context, tx pgx.Tx, sq squadRef, c taught, teacher int64) error {
		to, there, err := teachersSquad(ctx, tx, in.To, teacher)
		if errors.Is(err, errNotFound) || (err == nil && (there.class != c.class || to.id == sq.id)) {
			return invalid("Choose another squad of the same class.")
		}
		if err != nil {
			return err
		}
		reason := "Moved to " + to.name
		done, err := tx.Exec(ctx, `UPDATE study_squad_members SET removed_at = now(), removed_by = $3, removed_reason = $4
			WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL`, sq.id, learner, teacher, reason)
		if err != nil {
			return fmt.Errorf("take the learner out: %w", err)
		}
		if done.RowsAffected() == 0 {
			return errNotFound
		}
		if err := (event{kind: "member_removed", learner: learner, reason: reason}).write(ctx, tx, sq.id, teacher); err != nil {
			return err
		}
		if err := record(ctx, tx, sq, teacher, "Moved a learner between study squads", fmt.Sprintf("%s · learner %d", c.title, learner)); err != nil {
			return err
		}
		_, err = joinSquad(ctx, tx, to, teacher, []int64{learner})
		return err
	})
}

// end closes a squad for good, with the reason: its learners no longer see it, and its record is kept.
func (h *Handler) end(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	h.run(w, r, &in, "Say why the squad ends.", func(ctx context.Context, tx pgx.Tx, sq squadRef, c taught, teacher int64) error {
		why, err := whyGiven(in.Reason)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squads SET ended_at = now(), ended_by = $2, chat = 'closed' WHERE id = $1`, sq.id, teacher); err != nil {
			return fmt.Errorf("end the squad: %w", err)
		}
		if err := (event{kind: "squad_ended", reason: why}).write(ctx, tx, sq.id, teacher); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Ended a study squad", c.title+" · "+sq.name)
	})
}
