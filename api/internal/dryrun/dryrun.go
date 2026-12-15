// Package dryrun proves, on a restored copy of the database, that the build's migrations keep every record
// Maple must keep and can be rolled back (docs/curriculum-cbc.md, 8a; the specification's §63–65 and §80).
// It records each kept record by its key, applies the migrations, checks each one is still there and
// unchanged, counts the resources by review status (§64) with the ambiguous ones listed, rolls the copy back
// to where it started and checks again. It only reads what it records; its own working tables live in the
// copy's maple_dryrun schema.
package dryrun

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

// copySuffix marks a database as a restored copy, the only kind the dry run touches.
const copySuffix = "_dryrun"

// ErrNotACopy refuses a database whose name does not end in _dryrun.
var ErrNotACopy = errors.New("the dry run runs only on a restored copy whose name ends in " + copySuffix)

// Migrator applies and undoes the migrations; Postgres gives the build's own.
type Migrator struct {
	Version func(ctx context.Context) (int64, error)
	Up      func(ctx context.Context) error
	DownTo  func(ctx context.Context, version int64) error
}

// Postgres is the build's migrations on pool.
func Postgres(pool *pgxpool.Pool) Migrator {
	return Migrator{
		Version: func(ctx context.Context) (int64, error) { return postgres.MigrationVersion(ctx, pool) },
		Up:      func(ctx context.Context) error { return postgres.Migrate(ctx, pool) },
		DownTo:  func(ctx context.Context, v int64) error { return postgres.RollbackTo(ctx, pool, v) },
	}
}

// Options says whether to roll the copy back after migrating it, and where to start.
type Options struct {
	Rollback bool
	// StartAt, when set below the copy's version, first takes the copy back to it: a staging copy that
	// already has the migrations is brought to where the live database stands, so each is proved.
	StartAt int64
}

// Report is what the dry run found, for Render.
type Report struct {
	Database   string
	Started    time.Time
	From, To   int64
	Applied    []int64 // migrations the run applied, oldest first
	UpTook     time.Duration
	DownTook   time.Duration
	RolledBack bool
	Tables     []TableResult
	Levels     []LevelStatus
	Unlabelled int // past papers whose label is still unclassified (§24)
	Ambiguous  []Ambiguous
	AmbiguousN int // every ambiguous resource, when the list is cut short
	Failures   []string
}

// Run takes the copy through the dry run. It returns an error only when the run cannot start or record
// what it needs; what the migrations did, failures included, is in the report.
func Run(ctx context.Context, pool *pgxpool.Pool, m Migrator, opts Options) (Report, error) {
	rep := Report{Started: time.Now()}
	if err := pool.QueryRow(ctx, "SELECT current_database()").Scan(&rep.Database); err != nil {
		return rep, fmt.Errorf("read database name: %w", err)
	}
	if !strings.HasSuffix(rep.Database, copySuffix) {
		return rep, ErrNotACopy
	}
	from, err := startAt(ctx, m, opts.StartAt)
	if err != nil {
		return rep, err
	}
	rep.From = from
	states, err := record(ctx, pool, &rep)
	if err != nil {
		return rep, err
	}
	if err := migrate(ctx, pool, m, &rep); err != nil {
		rep.Failures = append(rep.Failures, err.Error())
		return rep, nil
	}
	if err := check(ctx, pool, states, &rep, afterMigrating); err != nil {
		return rep, err
	}
	if err := classify(ctx, pool, &rep); err != nil {
		return rep, err
	}
	if opts.Rollback && rep.To > rep.From {
		if err := rollback(ctx, pool, m, states, &rep); err != nil {
			return rep, err
		}
	}
	return rep, nil
}

// startAt is the version the dry run starts from: the copy's own, or StartAt after taking it back there.
func startAt(ctx context.Context, m Migrator, start int64) (int64, error) {
	from, err := m.Version(ctx)
	if err != nil || start <= 0 || start >= from {
		return from, err
	}
	if err := m.DownTo(ctx, start); err != nil {
		return 0, fmt.Errorf("take the copy back to %d: %w", start, err)
	}
	return m.Version(ctx)
}

// migrate applies the migrations and notes which ran and how long they took.
func migrate(ctx context.Context, pool *pgxpool.Pool, m Migrator, rep *Report) error {
	started := time.Now()
	if err := m.Up(ctx); err != nil {
		return fmt.Errorf("the migrations failed: %w", err)
	}
	rep.UpTook = time.Since(started)
	to, err := m.Version(ctx)
	if err != nil {
		return err
	}
	rep.To = to
	applied, err := appliedAfter(ctx, pool, rep.From)
	if err != nil {
		return err
	}
	rep.Applied = applied
	return nil
}

// rollback takes the copy back to where it started and checks the kept records again.
func rollback(ctx context.Context, pool *pgxpool.Pool, m Migrator, states []tableState, rep *Report) error {
	started := time.Now()
	if err := m.DownTo(ctx, rep.From); err != nil {
		rep.Failures = append(rep.Failures, fmt.Sprintf("rolling back to %d failed: %v", rep.From, err))
		return nil
	}
	rep.DownTook = time.Since(started)
	back, err := m.Version(ctx)
	if err != nil {
		return err
	}
	if back != rep.From {
		rep.Failures = append(rep.Failures, fmt.Sprintf("after rolling back the copy stands at %d, not %d", back, rep.From))
	}
	rep.RolledBack = true
	return check(ctx, pool, states, rep, afterRollingBack)
}

// appliedAfter is every applied migration newer than version, oldest first.
func appliedAfter(ctx context.Context, pool *pgxpool.Pool, version int64) ([]int64, error) {
	rows, err := pool.Query(ctx, `SELECT version_id FROM go_schema_migrations WHERE is_applied AND version_id > $1
		GROUP BY version_id ORDER BY version_id`, version)
	if err != nil {
		return nil, fmt.Errorf("read applied migrations: %w", err)
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var v int64
		if err := rows.Scan(&v); err != nil {
			return nil, fmt.Errorf("read applied migration: %w", err)
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
