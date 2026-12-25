package studyrecs

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// requiredMinutes is the required study the learner u still has under way, in minutes.
const requiredMinutes = `COALESCE((SELECT SUM(r.effort_minutes) FROM study_recommendation_recipients rr
		               JOIN study_recommendations r ON r.id = rr.recommendation_id
		               WHERE rr.learner_id = u.id AND r.status = 'active' AND r.required
		                 AND rr.state IN ('assigned', 'started', 'blocked')), 0)::int`

// Workload is the required study each of these learners still has under way, in minutes. The caller has checked that
// they may read it.
func Workload(ctx context.Context, pool *pgxpool.Pool, learners []int64) (map[int64]int, error) {
	rows, err := pool.Query(ctx, `SELECT u.id, `+requiredMinutes+` FROM accounts_user u WHERE u.id = ANY($1)`, learners)
	if err != nil {
		return nil, fmt.Errorf("read learners' workload: %w", err)
	}
	out := make(map[int64]int, len(learners))
	var learner int64
	var minutes int
	if _, err := pgx.ForEachRow(rows, []any{&learner, &minutes}, func() error {
		out[learner] = minutes
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read learners' workload: %w", err)
	}
	return out, nil
}
