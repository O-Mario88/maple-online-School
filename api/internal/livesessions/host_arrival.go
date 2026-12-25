package livesessions

import (
	"context"
	"fmt"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
)

// Whether, and when, a class's teacher came to their live lesson (live_session_hosts): the evidence behind the
// school's Lessons page. Maple keeps the first time the teacher opens the room; Teams' report fills it for a teacher
// who went straight to the meeting.

// hostEarly is how long before the start opening the room counts as coming to the lesson: a teacher may set up long
// before it opens to learners.
const hostEarly = 2 * time.Hour

// hostCame is whether the class's teacher opening the room now is them coming to the lesson.
func hostCame(s Session, now time.Time) bool {
	if s.Status != "scheduled" || s.EndedAt != nil || s.ScheduledStart == nil {
		return false
	}
	end := s.ScheduledStart.Add(time.Duration(s.DurationMinutes) * time.Minute)
	return !now.Before(s.ScheduledStart.Add(-hostEarly)) && now.Before(end)
}

// RecordHost keeps when the class's teacher first opened the session's room.
func (s *PostgresStore) RecordHost(ctx context.Context, sessionID, teacherID int64) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO live_session_hosts (session_id, teacher_id, joined_at, source)
		VALUES ($1, $2, now(), 'maple') ON CONFLICT (session_id) DO NOTHING`, sessionID, teacherID); err != nil {
		return fmt.Errorf("record teacher %d coming to live class %d: %w", teacherID, sessionID, err)
	}
	return nil
}

// recordTeamsHost keeps that Teams saw the class's teacher in the meeting, and when they first came if it says; an
// earlier time Maple already has stays.
func recordTeamsHost(ctx context.Context, q execer, c TeamsClass, people []msteams.Attendee) error {
	emails := make([]string, len(people))
	joined := make([]*time.Time, len(people))
	for i, p := range people {
		emails[i] = p.Email
		if !p.Joined.IsZero() {
			at := p.Joined
			joined[i] = &at
		}
	}
	if _, err := q.Exec(ctx, `INSERT INTO live_session_hosts AS h (session_id, teacher_id, joined_at, source)
		SELECT $1, u.id, t.joined, 'teams'
		FROM unnest($3::text[], $4::timestamptz[]) AS t(email, joined)
		JOIN accounts_user u ON lower(u.email) = t.email
		JOIN classes_class k ON k.id = $2 AND k.teacher_id = u.id
		ORDER BY t.joined NULLS LAST LIMIT 1
		ON CONFLICT (session_id) DO UPDATE SET joined_at = EXCLUDED.joined_at, source = EXCLUDED.source
		WHERE h.joined_at IS NULL OR EXCLUDED.joined_at < h.joined_at`, c.SessionID, c.Class, emails, joined); err != nil {
		return fmt.Errorf("record the teacher teams saw: %w", err)
	}
	return nil
}

// forgetArrival drops an arrival that no longer fits the session's time: a lesson moved to another day is a new
// appointment, which its teacher hasn't come to yet.
func forgetArrival(ctx context.Context, q execer, sessionID int64) error {
	if _, err := q.Exec(ctx, `DELETE FROM live_session_hosts h USING live_sessions_livesession s
		WHERE s.id = $1 AND h.session_id = s.id AND s.status = 'scheduled' AND h.joined_at IS NOT NULL
		  AND (s.scheduled_start IS NULL OR h.joined_at < s.scheduled_start - $2::interval)`, sessionID, hostEarly); err != nil {
		return fmt.Errorf("forget an arrival at a moved live class: %w", err)
	}
	return nil
}
