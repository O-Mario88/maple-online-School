package ledger

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// LiveWeights is each teacher's live pool weight for a month (Edwin's ledger spec, section 4: approved live sessions
// times verified B2C attendees). Every paying learner who joined one of the teacher's live classes that month counts
// once for that class: a session the teacher's class runs, unless it was cancelled, or an open class they host.
func LiveWeights(ctx context.Context, tx pgx.Tx, month time.Time) (map[int64]int64, error) {
	from := monthOf(month)
	rows, err := tx.Query(ctx, `
		SELECT teacher, count(*)::bigint FROM (
		    SELECT c.teacher_id AS teacher
		      FROM b2c_live_attendance a
		      JOIN live_sessions_livesession s ON s.id = a.class_id AND s.status <> 'cancelled'
		      JOIN lessons_lesson l ON l.id = s.lesson_id
		      JOIN classes_class c ON c.id = l.parent_class_id
		     WHERE a.kind = 'session' AND (a.joined_at AT TIME ZONE 'Africa/Kampala')::date >= $1::date AND (a.joined_at AT TIME ZONE 'Africa/Kampala')::date < $2::date
		    UNION ALL
		    SELECT o.host_id
		      FROM b2c_live_attendance a
		      JOIN open_classes o ON o.id = a.class_id
		     WHERE a.kind = 'open' AND (a.joined_at AT TIME ZONE 'Africa/Kampala')::date >= $1::date AND (a.joined_at AT TIME ZONE 'Africa/Kampala')::date < $2::date
		) t WHERE teacher IS NOT NULL GROUP BY teacher`, from, from.AddDate(0, 1, 0))
	if err != nil {
		return nil, fmt.Errorf("read the live weights: %w", err)
	}
	defer rows.Close()
	out := map[int64]int64{}
	for rows.Next() {
		var teacher, n int64
		if err := rows.Scan(&teacher, &n); err != nil {
			return nil, fmt.Errorf("read a live weight: %w", err)
		}
		out[teacher] = n
	}
	return out, rows.Err()
}
