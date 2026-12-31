// Package squadsession is a study session a teacher planned for a squad: one question, answered in the squad's own room
// until a day everyone is told, with a Teams call besides where the teacher chose one (academic workflow audit of
// 24 December 2026, F-71). A learner who can't join the call answers the same question in the same place.
package squadsession

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// How a session runs, and what has become of it.
const (
	Call    = "call"
	Written = "written"

	Planned   = "planned"
	Closed    = "closed"
	Cancelled = "cancelled"
)

// Early is how long before a call its link opens.
const Early = 10 * time.Minute

// ReminderItem is the session's name among a learner's reminders.
func ReminderItem(id int64) string { return fmt.Sprintf("squad:%d", id) }

// Session is a planned session. Going are the learners in the squad today who asked to be reminded of it or were given
// its link, Answered those who wrote in it and Reminded those who will be reminded, each by account; Keys are Going as
// the squad's messages name them. StaleLink counts people who were given today's link and are no longer in the squad:
// Maple can't take a Teams link back.
type Session struct {
	ID             int64
	Title          string
	Question       string
	Agenda         string
	Starts         time.Time
	Ends           time.Time
	RespondBy      time.Time
	Way            string
	Status         string
	WrittenBecause string
	Summary        string
	Unresolved     string
	NextAction     string
	FacilitatorID  *int64
	FacilitatorKey string
	Activity       *int64
	ActivityTitle  string
	Message        *int64
	Going          []int64
	Keys           []string
	Answered       []int64
	Reminded       []int64
	StaleLink      int
}

// Open says that the squad may answer the session's question at now.
func (s Session) Open(now time.Time) bool {
	return s.Status == Planned && !now.Before(s.Starts) && now.Before(s.RespondBy)
}

// CallOpen says that the session's call may be joined at now.
func (s Session) CallOpen(now time.Time) bool {
	return s.Status == Planned && s.Way == Call && !now.Before(s.Starts.Add(-Early)) && now.Before(s.Ends)
}

// Ahead says that there is still something to come to or to answer at now.
func (s Session) Ahead(now time.Time) bool { return s.Status == Planned && now.Before(s.RespondBy) }

// When is the session's day and time as the squad's page writes it.
func (s Session) When() string {
	from, to := s.Starts.In(schoolday.Zone), s.Ends.In(schoolday.Zone)
	return from.Format("Mon, 2 Jan • 3:04 PM") + " – " + to.Format("3:04 PM")
}

// DB is a pool or a transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// Of reads the squad's planned sessions, those cancelled among them, the earliest first.
func Of(ctx context.Context, db DB, squad int64) ([]Session, error) {
	rows, err := db.Query(ctx, `
		SELECT e.id, e.title, e.question, e.agenda, e.starts_at, e.ends_at, e.respond_by, e.way, e.status, e.written_because,
		       e.summary, e.unresolved, e.next_action, e.facilitator_id,
		       COALESCE((SELECT m.member_key FROM study_squad_standing_members m WHERE m.squad_id = e.squad_id AND m.user_id = e.facilitator_id), ''),
		       e.activity_id, COALESCE((SELECT a.title FROM learning_activities a WHERE a.id = e.activity_id), ''), e.message_id,
		       COALESCE(going.ids, '{}'), COALESCE(going.keys, '{}'),
		       ARRAY(SELECT DISTINCT g.sender_user_id FROM study_squad_messages g
		              WHERE g.session_id = e.id AND NOT g.from_staff AND g.removed_at IS NULL AND g.sender_user_id IS NOT NULL ORDER BY 1),
		       ARRAY(SELECT r.user_id FROM learner_reminders r WHERE r.item = 'squad:' || e.id ORDER BY 1),
		       (SELECT count(*)::int FROM study_squad_session_links l WHERE l.session_id = e.id AND l.opened_at >= e.link_set_at
		           AND NOT EXISTS (SELECT 1 FROM study_squad_standing_members m WHERE m.squad_id = e.squad_id AND m.user_id = l.user_id))
		  FROM study_squad_sessions e
		  LEFT JOIN LATERAL (
		    SELECT array_agg(m.user_id ORDER BY m.sort_order, m.user_id) AS ids, array_agg(m.member_key ORDER BY m.sort_order, m.user_id) AS keys
		      FROM study_squad_standing_members m WHERE m.squad_id = e.squad_id
		       AND (EXISTS (SELECT 1 FROM learner_reminders r WHERE r.user_id = m.user_id AND r.item = 'squad:' || e.id)
		         OR EXISTS (SELECT 1 FROM study_squad_session_links l WHERE l.session_id = e.id AND l.user_id = m.user_id))) going ON true
		 WHERE e.squad_id = $1 AND e.starts_at IS NOT NULL ORDER BY e.starts_at, e.id`, squad)
	if err != nil {
		return nil, fmt.Errorf("read a squad's sessions: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Session])
	if err != nil {
		return nil, fmt.Errorf("read a squad's sessions: %w", err)
	}
	return out, nil
}
