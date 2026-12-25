package livesessions

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
)

const (
	// teamsReportDelay gives Teams a little time after a class ends to write its attendance report.
	teamsReportDelay = 10 * time.Minute
	// teamsReportWait is how long Maple keeps asking for a report before it stops.
	teamsReportWait = 24 * time.Hour
	// teamsSyncBatch caps how many classes one pass reads.
	teamsSyncBatch = 50
)

// TeamsClass is a Teams class whose register Maple fills from the meeting's attendance.
type TeamsClass struct {
	SessionID, Lesson, Class int64
	MeetingID                string
	Ended                    time.Time
}

// SyncTeamsAttendance fills the registers of Teams classes that have ended from their attendance reports
// (docs/live-classes-teams.md, TM3) and says how many classes it finished. A class whose report isn't there yet is
// asked again next time, for up to a day. It does nothing while Teams isn't connected.
func (h *Handler) SyncTeamsAttendance(ctx context.Context, now time.Time) (int, error) {
	if h.teams == nil || !h.teams.Enabled() {
		return 0, nil
	}
	classes, err := h.store.TeamsToSync(ctx, now)
	if err != nil {
		return 0, err
	}
	done := 0
	for _, c := range classes {
		people, err := h.teams.Attendance(ctx, c.MeetingID)
		if err != nil {
			// One meeting Microsoft won't read mustn't hold up the rest; it is tried again next pass.
			slog.ErrorContext(ctx, "teams attendance", "session", c.SessionID, "err", err)
			continue
		}
		switch {
		case len(people) > 0:
			err = h.store.RecordTeamsAttendance(ctx, c, people)
		case now.Sub(c.Ended) > teamsReportWait:
			err = h.store.GiveUpTeamsAttendance(ctx, c.SessionID)
		default:
			continue
		}
		if err != nil {
			return done, err
		}
		done++
	}
	return done, nil
}

// RunAfterClass does what is due once live classes have ended, every so often until ctx ends: it fills Teams classes'
// registers, keeps who came to each class and saves Teams' recordings.
func (h *Handler) RunAfterClass(ctx context.Context, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if n, err := h.SyncTeamsAttendance(ctx, time.Now()); err != nil {
				slog.ErrorContext(ctx, "teams attendance sync", "err", err)
			} else if n > 0 {
				slog.InfoContext(ctx, "teams registers filled", "classes", n)
			}
			h.keepAttendance(ctx, time.Now())
			if n, err := h.SyncTeamsRecordings(ctx, time.Now()); err != nil {
				slog.ErrorContext(ctx, "teams recordings sync", "err", err)
			} else if n > 0 {
				slog.InfoContext(ctx, "teams recordings saved", "classes", n)
			}
		}
	}
}

func (s *PostgresStore) TeamsToSync(ctx context.Context, now time.Time) ([]TeamsClass, error) {
	rows, err := s.pool.Query(ctx, `SELECT ls.id, ls.lesson_id, l.parent_class_id, ls.provider_event_id,
		  ls.scheduled_start + make_interval(mins => ls.duration_minutes)
		FROM live_sessions_livesession ls JOIN lessons_lesson l ON l.id = ls.lesson_id
		WHERE ls.provider = 'microsoft_teams' AND ls.provider_event_id IS NOT NULL AND ls.attendance_synced_at IS NULL
		  AND ls.status <> 'cancelled' AND l.parent_class_id IS NOT NULL
		  AND ls.scheduled_start + make_interval(mins => ls.duration_minutes) < $1
		ORDER BY ls.scheduled_start LIMIT $2`, now.Add(-teamsReportDelay), teamsSyncBatch)
	if err != nil {
		return nil, fmt.Errorf("teams classes to sync: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (TeamsClass, error) {
		var c TeamsClass
		err := r.Scan(&c.SessionID, &c.Lesson, &c.Class, &c.MeetingID, &c.Ended)
		return c, err
	})
}

// RecordTeamsAttendance marks the class's active learners who were in the meeting present, with their minutes. A
// learner the teacher has already marked keeps that mark; learners Teams didn't see are left for the teacher. It also
// keeps that the class's teacher came.
func (s *PostgresStore) RecordTeamsAttendance(ctx context.Context, c TeamsClass, people []msteams.Attendee) error {
	emails := make([]string, len(people))
	minutes := make([]int32, len(people))
	for i, p := range people {
		emails[i], minutes[i] = p.Email, int32((p.Seconds+30)/60)
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			SELECT 'present', t.minutes, now(), $1, u.id
			FROM unnest($3::text[], $4::int[]) AS t(email, minutes)
			JOIN accounts_user u ON lower(u.email) = t.email
			JOIN classes_classenrollment e ON e.student_id = u.id AND e.enrolled_class_id = $2 AND e.status = 'active'
			WHERE NOT EXISTS (SELECT 1 FROM lessons_lessonattendance a WHERE a.lesson_id = $1 AND a.student_id = u.id)`,
			c.Lesson, c.Class, emails, minutes); err != nil {
			return fmt.Errorf("record teams attendance: %w", err)
		}
		if err := recordTeamsHost(ctx, tx, c, people); err != nil {
			return err
		}
		return markSynced(ctx, tx, c.SessionID)
	})
}

func (s *PostgresStore) GiveUpTeamsAttendance(ctx context.Context, sessionID int64) error {
	return markSynced(ctx, s.pool, sessionID)
}

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func markSynced(ctx context.Context, q execer, sessionID int64) error {
	if _, err := q.Exec(ctx, `UPDATE live_sessions_livesession SET attendance_synced_at = now() WHERE id = $1`, sessionID); err != nil {
		return fmt.Errorf("mark teams attendance synced: %w", err)
	}
	return nil
}
