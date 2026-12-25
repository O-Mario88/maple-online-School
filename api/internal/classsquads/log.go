package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// logDays is how far back the log goes, a school term and its holiday, and logShown how many events are sent.
const (
	logDays  = 120
	logShown = 1000
)

// event is one thing that happened in a squad, for its own log: who looks after the squad reads it, with the reason.
type event struct {
	kind     string
	learner  int64
	from, to string
	reason   string
	caseID   int64
}

func (e event) write(ctx context.Context, tx pgx.Tx, squad, staff int64) error {
	if _, err := tx.Exec(ctx, `INSERT INTO study_squad_events (squad_id, actor_id, kind, learner_id, from_chat, to_chat, reason, case_id)
		VALUES ($1, $2, $3, NULLIF($4::bigint, 0), NULLIF($5, ''), NULLIF($6, ''), $7, NULLIF($8::bigint, 0))`,
		squad, staff, e.kind, e.learner, e.from, e.to, e.reason, e.caseID); err != nil {
		return fmt.Errorf("write the squad's log: %w", err)
	}
	return nil
}

// LogEvent is one line of the log. Learner is whether a learner did it; From and To are the chat's state around a
// change to it, "" otherwise.
type LogEvent struct {
	ID        int64     `json:"id"`
	Squad     int64     `json:"squad_id"`
	SquadName string    `json:"squad"`
	Class     int64     `json:"class_id"`
	Ended     bool      `json:"squad_ended"`
	At        time.Time `json:"at"`
	Kind      string    `json:"kind"`
	By        string    `json:"by"`
	Photo     string    `json:"photo"`
	Learner   bool      `json:"by_learner"`
	From      string    `json:"from_chat"`
	To        string    `json:"to_chat"`
	Reason    string    `json:"reason"`
	Case      *int64    `json:"case_id"`
}

// log is what happened in the squads the caller looks after, the latest first, with those that have ended.
func (h *Handler) log(w http.ResponseWriter, r *http.Request) {
	events, err := h.store.log(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "read the squads' log", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (s *store) log(ctx context.Context, staff int64) ([]LogEvent, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT e.id, e.squad_id, q.name, q.class, q.ended, e.at, e.kind, COALESCE(NULLIF(u.full_name, ''), 'Maple'), COALESCE($5 || NULLIF(u.photo_key, ''), ''), COALESCE(u.role = 'student', false),
		       COALESCE(e.from_chat, ''), COALESCE(e.to_chat, ''), e.reason, e.case_id
		  FROM (SELECT s.id, s.name, c.id AS class, s.ended_at IS NOT NULL AS ended`+lookedAfterEver+`) q
		  JOIN study_squad_events e ON e.squad_id = q.id
		  LEFT JOIN accounts_user u ON u.id = e.actor_id
		  LEFT JOIN study_squad_cases k ON k.id = e.case_id
		 WHERE e.at > now() - make_interval(days => $3) AND `+notOwn+`
		 ORDER BY e.at DESC, e.id DESC LIMIT $4`, staff, roles.Leaders, logDays, logShown, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read the log: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (LogEvent, error) {
		var e LogEvent
		return e, r.Scan(&e.ID, &e.Squad, &e.SquadName, &e.Class, &e.Ended, &e.At, &e.Kind, &e.By, &e.Photo, &e.Learner, &e.From, &e.To, &e.Reason, &e.Case)
	})
	if err != nil {
		return nil, fmt.Errorf("read the log: %w", err)
	}
	return out, nil
}
