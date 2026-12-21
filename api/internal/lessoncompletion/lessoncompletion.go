// Package lessoncompletion decides when a live lesson is complete: by its recording, never by its teacher (Edwin,
// 21 Dec 2026).
package lessoncompletion

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// Enough is how long a lesson's recordings must run, together, for it to be complete.
const Enough = 30 * time.Minute

// Querier is a pool or a transaction.
type Querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Refresh makes the lesson's live session complete when the recordings Maple measured run long enough, and scheduled
// again when they no longer do. Call it whenever a measured recording is posted or taken away. The same file posted
// twice counts once, and a cancelled session stays cancelled.
func Refresh(ctx context.Context, q Querier, lesson int64) error {
	if _, err := q.Exec(ctx, `UPDATE live_sessions_livesession s
		SET status = CASE WHEN r.enough THEN 'completed' ELSE 'scheduled' END
		FROM (SELECT COALESCE(sum(f.seconds), 0) >= $2 AS enough
		      FROM (SELECT max(duration) AS seconds FROM lessons_lessonrecording
		            WHERE lesson_id = $1 AND measured GROUP BY url) f) r
		WHERE s.lesson_id = $1 AND s.status IN ('scheduled', 'completed')
		  AND s.status <> CASE WHEN r.enough THEN 'completed' ELSE 'scheduled' END`, lesson, int(Enough.Seconds())); err != nil {
		return fmt.Errorf("whether lesson %d is complete: %w", lesson, err)
	}
	return nil
}
