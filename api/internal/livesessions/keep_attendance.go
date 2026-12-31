package livesessions

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// lateAfter is how long after the start a learner may join and still be on time, as on the teacher's register.
	lateAfter = 5 * time.Minute
	// keepBatch caps how many classes are read at once.
	keepBatch = 50
)

// KeepAttendance writes down who came to each live class that has ended, for everything in Maple that reads attendance,
// and says how many classes it finished. A mark already made stays. A learner whose parent
// said they couldn't come that day is excused. A class nobody was seen at is left unmarked: Maple
// can't tell it from one held elsewhere. A Teams class waits for its report, or until Maple stops asking for it.
func (s *PostgresStore) KeepAttendance(ctx context.Context, now time.Time) (int, error) {
	done := 0
	var after int64
	var failed []error
	for {
		ids, err := s.classesToKeep(ctx, now, after)
		if err != nil {
			return done, errors.Join(append(failed, err)...)
		}
		if len(ids) == 0 {
			return done, errors.Join(failed...)
		}
		for _, id := range ids {
			after = id
			// One class that can't be kept mustn't hold up the rest; it is tried again next pass.
			if err := s.keepClass(ctx, id, now); err != nil {
				failed = append(failed, err)
				continue
			}
			done++
		}
	}
}

func (s *PostgresStore) classesToKeep(ctx context.Context, now time.Time, after int64) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `SELECT s.id FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id
		CROSS JOIN LATERAL (SELECT COALESCE(s.ended_at, s.scheduled_start + make_interval(mins => s.duration_minutes)) AS at) e
		WHERE s.attendance_kept_at IS NULL AND s.id > $1 AND s.status <> 'cancelled' AND s.scheduled_start IS NOT NULL
		  AND l.parent_class_id IS NOT NULL AND e.at <= $2
		  AND (s.provider <> 'microsoft_teams' OR s.provider_event_id IS NULL OR s.attendance_synced_at IS NOT NULL OR e.at < $3)
		ORDER BY s.id LIMIT $4`, after, now, now.Add(-teamsReportWait-time.Hour), keepBatch)
	if err != nil {
		return nil, fmt.Errorf("classes whose attendance is due: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("read the classes whose attendance is due: %w", err)
	}
	return ids, nil
}

func (s *PostgresStore) keepClass(ctx context.Context, session int64, now time.Time) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var lesson int64
		// The same lock as a teacher's mark takes, so the two never write a learner twice.
		if err := tx.QueryRow(ctx, `SELECT lesson_id FROM live_sessions_livesession WHERE id = $1`, session).Scan(&lesson); err != nil {
			return fmt.Errorf("find live class %d: %w", session, err)
		}
		if err := s.q.WithTx(tx).LockLessonAttendance(ctx, lesson); err != nil {
			return fmt.Errorf("lock live class %d's attendance: %w", session, err)
		}
		if _, err := tx.Exec(ctx, `
			WITH s AS (
			  SELECT x.id, x.lesson_id, x.provider, x.scheduled_start AS starts, l.parent_class_id AS class,
			         COALESCE(x.ended_at, x.scheduled_start + make_interval(mins => x.duration_minutes)) AS ends
			  FROM live_sessions_livesession x JOIN lessons_lesson l ON l.id = x.lesson_id WHERE x.id = $1
			), people AS (
			  SELECT e.student_id FROM classes_classenrollment e, s
			  WHERE e.enrolled_class_id = s.class AND e.status = 'active' AND e.enrolled_at <= s.starts
			  UNION SELECT r.student_id FROM live_class_register r WHERE r.session_id = $1 AND r.joined_at IS NOT NULL
			)
			INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id, worked_out)
			SELECT CASE WHEN r.joined_at IS NULL AND EXISTS (SELECT 1 FROM family_absence_excuses f WHERE f.child_user_id = p.student_id
			                AND f.excuse_date = (s.starts AT TIME ZONE 'Africa/Kampala')::date) THEN 'excused'
			            WHEN r.joined_at IS NULL THEN 'absent' WHEN r.joined_at > s.starts + $2::interval THEN 'late' ELSE 'present' END,
			       CASE WHEN r.joined_at IS NULL THEN 0
			            ELSE GREATEST(0, round(extract(epoch FROM LEAST(COALESCE(r.left_at, s.ends), s.ends) - GREATEST(r.joined_at, s.starts)) / 60))::int END,
			       s.ends, s.lesson_id, p.student_id, true
			FROM people p CROSS JOIN s LEFT JOIN live_class_register r ON r.session_id = s.id AND r.student_id = p.student_id
			WHERE NOT EXISTS (SELECT 1 FROM lessons_lessonattendance a WHERE a.lesson_id = s.lesson_id AND a.student_id = p.student_id)
			  AND (EXISTS (SELECT 1 FROM live_class_register j WHERE j.session_id = s.id AND j.joined_at IS NOT NULL)
			    OR (s.provider = 'microsoft_teams' AND EXISTS (SELECT 1 FROM lessons_lessonattendance a
			          WHERE a.lesson_id = s.lesson_id AND a.status IN ('present', 'late'))))`, session, lateAfter); err != nil {
			return fmt.Errorf("keep live class %d's attendance: %w", session, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE live_sessions_livesession SET attendance_kept_at = $2 WHERE id = $1`, session, now); err != nil {
			return fmt.Errorf("mark live class %d's attendance kept: %w", session, err)
		}
		return nil
	})
}

// keepAttendance is one pass of KeepAttendance, logged.
func (h *Handler) keepAttendance(ctx context.Context, now time.Time) {
	n, err := h.store.KeepAttendance(ctx, now)
	if err != nil {
		slog.ErrorContext(ctx, "keep live classes' attendance", "err", err)
	}
	if n > 0 {
		slog.InfoContext(ctx, "live classes' attendance kept", "classes", n)
	}
}
