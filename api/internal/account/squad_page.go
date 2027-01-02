package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
	"github.com/O-Mario88/maple-online-School/api/internal/squadweek"
)

// The controls the squad's page only drew (audit of 24 December 2026, F-60 to F-62): a reaction to a message, and which
// of the squad's notices the learner wants.

// squadEmoji are the reactions the page offers. The table's check names the same ones.
var squadEmoji = []string{"👍", "❤️"}

func (h *Handler) mountSquadPage(r chi.Router) {
	r.Put(pathLearnerSquads+"{slug}/messages/{message}/reactions/", h.reactToSquadMessage)
	r.Put(pathLearnerSquads+"{slug}/notices/", h.setSquadNotices)
}

// messageReactions are how many reacted to a message with each emoji, and the reader's own.
type messageReactions struct {
	Counts map[string]int `json:"reactions"`
	Mine   []string       `json:"reacted"`
}

// squadReactions reads the reactions to these messages, those drawn with the sample's messages among them.
func (h *Handler) squadReactions(ctx context.Context, learner int64, messages []int64) (map[int64]messageReactions, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT g.id, g.reactions_json, COALESCE((SELECT jsonb_object_agg(e.emoji, e.n) FROM (SELECT emoji, count(*) AS n FROM study_squad_reactions x
		         WHERE x.message_id = g.id GROUP BY emoji) e), '{}'),
		       ARRAY(SELECT x.emoji FROM study_squad_reactions x WHERE x.message_id = g.id AND x.user_id = $2 ORDER BY 1)
		  FROM study_squad_messages g WHERE g.id = ANY($1)`, messages, learner)
	if err != nil {
		return nil, fmt.Errorf("read the reactions: %w", err)
	}
	out := make(map[int64]messageReactions, len(messages))
	var id int64
	var drawn, given []byte
	var mine []string
	if _, err := pgx.ForEachRow(rows, []any{&id, &drawn, &given, &mine}, func() error {
		m := messageReactions{Counts: map[string]int{}, Mine: slices.Clone(mine)}
		for _, raw := range [][]byte{drawn, given} {
			counts := map[string]int{}
			if err := json.Unmarshal(raw, &counts); err != nil {
				return fmt.Errorf("message %d: %w", id, err)
			}
			for emoji, n := range counts {
				m.Counts[emoji] += n
			}
		}
		out[id] = m
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the reactions: %w", err)
	}
	return out, nil
}

// reactToSquadMessage gives a reaction to a message the learner may read, or takes it back. Asking twice changes nothing.
func (h *Handler) reactToSquadMessage(w http.ResponseWriter, r *http.Request) {
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	var in struct {
		Emoji string `json:"emoji"`
		On    bool   `json:"on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !slices.Contains(squadEmoji, in.Emoji) {
		refuseMessage(w, badMessage("invalid", "Choose one of the reactions shown."))
		return
	}
	message, err := strconv.ParseInt(chi.URLParam(r, "message"), 10, 64)
	if err != nil {
		refuseMessage(w, squadchat.ErrGone)
		return
	}
	room, err := h.openRoom(ctx, chi.URLParam(r, "slug"), user.ID)
	if err != nil {
		refuseMessage(w, err)
		return
	}
	var found int64
	err = h.pool.QueryRow(ctx, `SELECT g.id FROM study_squad_messages g
		WHERE g.id = $1 AND g.squad_id = $2 AND g.activity_id IS NULL AND g.removed_at IS NULL AND g.held_at IS NULL AND `+squadchat.OpenToLearners, message, room.id).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		refuseMessage(w, squadchat.ErrGone)
		return
	}
	if err == nil && in.On {
		_, err = h.pool.Exec(ctx, `INSERT INTO study_squad_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, message, user.ID, in.Emoji)
	} else if err == nil {
		_, err = h.pool.Exec(ctx, `DELETE FROM study_squad_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`, message, user.ID, in.Emoji)
	}
	if err != nil {
		serverError(w, fmt.Errorf("react to a message: %w", err))
		return
	}
	now, err := h.squadReactions(ctx, user.ID, []int64{message})
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, now[message])
}

// squadNotices are which of a squad's notices a learner wants.
type squadNotices struct {
	Chat     bool `json:"chat"`
	Sessions bool `json:"sessions"`
	Goal     bool `json:"goal"`
}

// setSquadNotices changes the switches the learner sends and leaves the others.
func (h *Handler) setSquadNotices(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Chat     *bool `json:"chat"`
		Sessions *bool `json:"sessions"`
		Goal     *bool `json:"goal"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuseMessage(w, badMessage("invalid", "Say which notices you want."))
		return
	}
	user := identity.UserFrom(r.Context()).ID
	room, err := h.squadRoomOf(r.Context(), chi.URLParam(r, "slug"), user)
	if err != nil {
		refuseMessage(w, err)
		return
	}
	var out squadNotices
	if err := h.pool.QueryRow(r.Context(), `
		UPDATE study_squad_members SET tell_chat = COALESCE($3, tell_chat), tell_sessions = COALESCE($4, tell_sessions), tell_goal = COALESCE($5, tell_goal)
		 WHERE squad_id = $1 AND user_id = $2 RETURNING tell_chat, tell_sessions, tell_goal`, room.id, user, in.Chat, in.Sessions, in.Goal).
		Scan(&out.Chat, &out.Sessions, &out.Goal); err != nil {
		serverError(w, fmt.Errorf("keep the squad's notices: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// squadExtras is what the page needs besides the squad's stored figures: how many it holds, whether it takes files, the
// class's subject workspace, the learner's switches, and whether they may leave: one who chose to be in it may, and may come
// back by themselves until their invitation's last day.
func (h *Handler) squadExtras(ctx context.Context, squad, learner int64) (map[string]any, error) {
	var most int
	var files bool
	var class *int64
	var tell squadNotices
	var mayLeave bool
	var back string
	if err := h.pool.QueryRow(ctx, `SELECT s.max_members, s.allow_files, s.class_id, m.tell_chat, m.tell_sessions, m.tell_goal, m.optional,
		COALESCE((SELECT to_char(max(i.respond_by), 'YYYY-MM-DD') FROM study_squad_invitations i WHERE i.squad_id = s.id AND i.learner_id = m.user_id
		           AND i.status = 'accepted' AND i.respond_by >= (now() AT TIME ZONE 'Africa/Kampala')::date), '')
		  FROM study_squads s JOIN study_squad_members m ON m.squad_id = s.id AND m.user_id = $2 WHERE s.id = $1`, squad, learner).
		Scan(&most, &files, &class, &tell.Chat, &tell.Sessions, &tell.Goal, &mayLeave, &back); err != nil {
		return nil, fmt.Errorf("read a squad's rules: %w", err)
	}
	subject := ""
	if class != nil {
		subject = fmt.Sprintf("class-%d", *class)
	}
	from, err := h.squadsClass(ctx, squad)
	if err != nil {
		return nil, err
	}
	return map[string]any{"max": most, "files": files, "subject_key": subject, "notices": tell, "can_leave": mayLeave, "rejoin_by": back, "from_class": from}, nil
}

// squadsClass is the live class the squad was made from, whose lesson is its main discussion: nil for a squad made another
// way. Its lesson is there to open once a recording of it is posted.
func (h *Handler) squadsClass(ctx context.Context, squad int64) (map[string]any, error) {
	var title, question string
	var at time.Time
	var lesson *int64
	err := h.pool.QueryRow(ctx, `
		SELECT l.title, COALESCE(x.scheduled_start, x.ended_at, l.scheduled_at),
		       COALESCE((SELECT q.question FROM live_class_questions q WHERE q.session_id = x.id AND q.opened_at IS NOT NULL ORDER BY q.opened_at, q.id LIMIT 1), ''),
		       (SELECT l.id WHERE l.access_mode <> 'draft' AND EXISTS (SELECT 1 FROM lessons_lessonrecording r WHERE r.lesson_id = l.id))
		  FROM study_squads s JOIN live_sessions_livesession x ON x.id = s.session_id JOIN lessons_lesson l ON l.id = x.lesson_id
		 WHERE s.id = $1`, squad).Scan(&title, &at, &question, &lesson)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the class a squad came from: %w", err)
	}
	return map[string]any{"title": title, "at": at, "question": question, "lesson_id": lesson}, nil
}

// squadProjects are the group projects given to the squad in which the learner has a part, as rows of its tasks. The
// project's own page says when it is handed in, so these are not ticked by hand.
func (h *Handler) squadProjects(ctx context.Context, squad, learner int64) ([]map[string]any, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT a.id, a.title, a.due_at, t.status IN ('final_submitted', 'completed'), s.class_id
		  FROM study_squad_projects k JOIN study_squads s ON s.id = k.squad_id AND s.class_id IS NOT NULL
		  JOIN learning_activities a ON a.id = k.activity_id JOIN project_teams t ON t.id = k.team_id
		  JOIN project_team_members m ON m.team_id = t.id AND m.learner_id = $2
		 WHERE k.squad_id = $1 ORDER BY a.due_at NULLS LAST, a.id`, squad, learner)
	if err != nil {
		return nil, fmt.Errorf("read the squad's group work: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (map[string]any, error) {
		var activity, class int64
		var title string
		var due *time.Time
		var done bool
		if err := row.Scan(&activity, &title, &due, &done, &class); err != nil {
			return nil, fmt.Errorf("read the squad's group work: %w", err)
		}
		by := ""
		if due != nil {
			by = due.In(schoolday.Zone).Format("Mon, 2 Jan")
		}
		return map[string]any{"id": fmt.Sprintf("project-%d", activity), "title": title, "who": "Group work", "due": by, "done": done,
			"link": fmt.Sprintf("/learn/subjects/class-%d?tab=projects&project=%d", class, activity)}, nil
	})
}

// worked is the squad's week from its learners' records, in the page's shape. The board ranks the learners by the
// practice questions they got right (Edwin, 25 Dec 2026), never by time online or messages. onBoard holds the reader and
// everyone else who may be shown, by member key: a learner's own switch and their guardian's say decide that.
func worked(week squadweek.Week, learner int64, onBoard map[string]int64) map[string]any {
	scores := make(map[string]map[string]int, len(onBoard))
	for key, account := range onBoard {
		solved := week.Solved[account]
		scores[key] = map[string]int{"week": solved.Week, "month": solved.Month}
	}
	return map[string]any{
		"goal":     map[string]any{"label": week.Label(), "done": week.Total(), "target": week.Target, "daysLeft": week.DaysLeft, "mine": week.Solved[learner].Week},
		"streak":   map[string]any{"days": week.StreakDays, "week": week.Days},
		"activity": map[string]any{"questions": week.Total(), "sessions": week.Sessions, "resources": week.Resources, "messages": week.Messages},
		"scores":   scores,
	}
}
