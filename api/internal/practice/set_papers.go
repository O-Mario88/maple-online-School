package practice

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// closingEvery is how often papers whose time has passed are handed in.
	closingEvery = time.Minute
	// closingBatch is how many are handed in at a time, so one round never holds up the next for long.
	closingBatch = 500
)

// RunSetPapers hands in set papers as their time passes, until ctx ends.
func RunSetPapers(ctx context.Context, pool *pgxpool.Pool) {
	tick := time.NewTicker(closingEvery)
	defer tick.Stop()
	for {
		if _, err := CloseSetPapers(ctx, pool); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("hand in the set papers whose time is up", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// CloseSetPapers hands in, as it was kept, every set paper still being sat after its time, for the learners who never
// came back to it. One that can't be handed in is reported and doesn't hold up the others.
func CloseSetPapers(ctx context.Context, pool *pgxpool.Pool) (int, error) {
	rows, err := pool.Query(ctx, `SELECT user_id, paper_id FROM practice_attempts
		WHERE assessment_id IS NOT NULL AND NOT completed AND NOT set_aside AND ends_at + $1::interval < now() ORDER BY ends_at LIMIT $2`, mockGrace, closingBatch)
	if err != nil {
		return 0, fmt.Errorf("find the set papers whose time is up: %w", err)
	}
	type sat struct{ User, Paper int64 }
	late, err := pgx.CollectRows(rows, pgx.RowToStructByPos[sat])
	if err != nil {
		return 0, fmt.Errorf("find the set papers whose time is up: %w", err)
	}
	h, done := &Handler{pool: pool}, 0
	var problems []error
	for _, s := range late {
		paper, err := load(ctx, dbgen.New(pool), s.Paper, 0, true)
		if err == nil {
			err = h.closeOver(ctx, s.User, paper)
		}
		if err != nil {
			problems = append(problems, fmt.Errorf("paper %d: %w", s.Paper, err))
			continue
		}
		done++
	}
	return done, errors.Join(problems...)
}
