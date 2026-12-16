// Command migration-dryrun takes a restored copy of the database through the build's migrations and back,
// and writes the report §65 of the CBC specification asks for before a live migration
// (docs/curriculum-cbc.md, 8a). It refuses any database whose name does not end in _dryrun, and exits 1
// when a kept record was lost or the copy did not come back as it started.
//
// Usage: DATABASE_URL=postgres://…/maple_copy_dryrun go run ./cmd/migration-dryrun [-out report.md] [-keep] [-start 50]
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"time"

	"github.com/pressly/goose/v3"

	"github.com/O-Mario88/maple-online-School/api/internal/dryrun"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

const runTimeout = 30 * time.Minute

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "migration-dryrun:", err)
		os.Exit(1)
	}
}

func run() error {
	out := flag.String("out", "", "write the report here instead of to standard output")
	keep := flag.Bool("keep", false, "leave the copy migrated instead of rolling it back")
	start := flag.Int64("start", 0, "first take a copy that already has the migrations back to this version")
	flag.Parse()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), runTimeout)
	defer cancel()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	// Each migration would log a line; the report lists them.
	goose.SetLogger(log.New(io.Discard, "", 0))

	rep, err := dryrun.Run(ctx, pool, dryrun.Postgres(pool), dryrun.Options{Rollback: !*keep, StartAt: *start})
	if err != nil {
		return err
	}
	if err := write(*out, dryrun.Render(rep)); err != nil {
		return err
	}
	if len(rep.Failures) > 0 {
		return fmt.Errorf("%d problems; see the report", len(rep.Failures))
	}
	return nil
}

func write(path, report string) error {
	if path == "" {
		_, err := fmt.Print(report)
		return err
	}
	if err := os.WriteFile(path, []byte(report), 0o600); err != nil {
		return fmt.Errorf("write the report: %w", err)
	}
	return nil
}
