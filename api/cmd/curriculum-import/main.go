// Command curriculum-import writes the syllabuses Maple ships into the curriculum tables (docs/curriculum-primary.md
// §4): topics, subtopics, learning outcomes, the framework elements each topic develops, each topic's Activity of
// Integration and each subject's Project Work. A platform admin runs it after a release that changes a syllabus:
//
//	cd api && set -a && . ../.local/api.env && set +a && go run ./cmd/curriculum-import -set ug-primary -dry-run
//
// Kenya's KICD strands and sub-strands (internal/curriculum/kicd) import the same way with -set ke-cbe.
//
// -dry-run reports what would change and writes nothing. Each file is written in its own transaction, so a file
// that fails changes nothing. Nothing is ever deleted: a topic or outcome no longer in a file is reported and kept,
// and an activity learners have started is kept as it is.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/kicd"
	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

// errDryRun rolls a dry run's transaction back.
var errDryRun = errors.New("dry run")

func main() {
	set := flag.String("set", "ug-primary", "the syllabus set to import (internal/curriculum/syllabus/data/<set>)")
	only := flag.String("only", "", "import only files whose path contains this, e.g. p7/mathematics")
	dryRun := flag.Bool("dry-run", false, "report what would change without writing")
	flag.Parse()
	if err := run(context.Background(), *set, *only, *dryRun); err != nil {
		slog.Error("curriculum-import", "err", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, set, only string, dryRun bool) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	if set == kicdSet {
		return runKICD(ctx, url, only, dryRun)
	}
	names, err := syllabus.Files(set)
	if err != nil {
		return err
	}
	files := make(map[string]syllabus.File, len(names))
	var chosen []string
	for _, name := range names {
		if only != "" && !strings.Contains(name, only) {
			continue
		}
		f, err := syllabus.Load(name)
		if err != nil {
			return err
		}
		files[name] = f
		chosen = append(chosen, name)
	}
	if len(chosen) == 0 {
		return fmt.Errorf("no syllabus files in set %q match %q", set, only)
	}
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return err
	}
	for _, name := range chosen {
		var report syllabus.Report
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var err error
			report, err = syllabus.Import(ctx, tx, name, files[name])
			if err == nil && dryRun {
				return errDryRun
			}
			return err
		})
		if err != nil && !errors.Is(err, errDryRun) {
			return err
		}
		prefix := ""
		if dryRun {
			prefix = "(dry run) "
		}
		fmt.Println(prefix + report.String())
	}
	return nil
}

// kicdSet is Kenya's KICD strands, imported by internal/curriculum/kicd.
const kicdSet = "ke-cbe"

func runKICD(ctx context.Context, url, only string, dryRun bool) error {
	names, err := kicd.Files(kicdSet)
	if err != nil {
		return err
	}
	files := map[string]kicd.File{}
	var chosen []string
	for _, name := range names {
		if only != "" && !strings.Contains(name, only) {
			continue
		}
		f, err := kicd.Load(name)
		if err != nil {
			return err
		}
		files[name] = f
		chosen = append(chosen, name)
	}
	if len(chosen) == 0 {
		return fmt.Errorf("no strand files in set %q match %q", kicdSet, only)
	}
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return err
	}
	prefix := ""
	if dryRun {
		prefix = "(dry run) "
	}
	for _, name := range chosen {
		var report kicd.Report
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var err error
			report, err = kicd.Import(ctx, tx, name, files[name])
			if err == nil && dryRun {
				return errDryRun
			}
			return err
		})
		if err != nil && !errors.Is(err, errDryRun) {
			return err
		}
		fmt.Println(prefix + report.String())
	}
	return nil
}
