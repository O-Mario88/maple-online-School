// Command ops-sweep scores every active learner's struggling-student risk (internal/ops, Module A) and
// tells teachers and school leaders about learners who rose to high or critical risk, and turns the risk of
// learners at watch or worse into recommendations for their teachers and parents. Run it nightly;
// the same day's data always gives the same scores, and nobody is told twice about the same rise.
//
// Usage: DATABASE_URL=postgres://… go run ./cmd/ops-sweep
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/ops"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

const sweepTimeout = 10 * time.Minute

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "ops-sweep:", err)
		os.Exit(1)
	}
}

func run() error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), sweepTimeout)
	defer cancel()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	sum, err := ops.NewPostgresStore(pool).Sweep(ctx, time.Now())
	if err != nil {
		return err
	}
	fmt.Printf("Scored %d learners; %d rose to high or critical risk and their teachers and leaders were told; %d new recommendations.\n",
		sum.Scored, sum.Raised, sum.Recommended)
	return nil
}
