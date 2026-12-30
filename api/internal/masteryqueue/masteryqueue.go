// Package masteryqueue asks for a learner's Skill Tree to be worked out again after work Maple marks itself.
package masteryqueue

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"
)

// EvidenceChanged is the event that says a learner's own records changed. Nothing is taken from it: the engine reads the
// records as they stand.
const EvidenceChanged = "evidence_changed"

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Changed queues the learner, in the transaction that keeps their work. One event stands for all they did since the
// last calculation.
func Changed(ctx context.Context, db execer, learner int64) error {
	if _, err := db.Exec(ctx, `
		INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id)
		VALUES ('evidence-' || $1::bigint, $2, $1, '')
		ON CONFLICT (event_id) DO UPDATE SET revision = analytics_processing_events.revision + 1,
			status = 'pending', attempts = 0, last_error = '', occurred_at = now(), next_attempt_at = now()`, learner, EvidenceChanged); err != nil {
		return fmt.Errorf("queue the learner's mastery: %w", err)
	}
	return nil
}
