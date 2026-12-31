// Command practice-import writes Maple's own practice papers (internal/practice/content) into the practice paper
// tables: questions Maple wrote, multiple choice or written with a marking guide, based on other boards' papers and
// labelled as Maple practice. Importing again replaces each paper's questions with its file's. Run it against a
// development database:
//
//	cd api && set -a && . ../.local/api.env && set +a && go run ./cmd/practice-import
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
	"github.com/O-Mario88/maple-online-School/api/internal/practice"
)

func main() {
	if err := run(context.Background()); err != nil {
		slog.Error("practice-import", "err", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	papers, err := practice.Content()
	if err != nil {
		return err
	}
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return err
	}
	for _, p := range papers {
		var id int64
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var err error
			id, err = practice.Import(ctx, tx, p)
			return err
		})
		if err != nil {
			return err
		}
		fmt.Printf("practice paper %d: %s %s %d %s, %d questions\n", id, p.Board, p.SubjectName, p.Year, p.Paper, len(p.Questions))
	}
	return nil
}
