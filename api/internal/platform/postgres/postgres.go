// Package postgres opens the connection pool and applies migrations.
package postgres

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/O-Mario88/maple-online-School/api/db"
)

// Go keeps its own migration history so it never touches Django's.
const gooseTable = "go_schema_migrations"

// migrationsDir is where the migrations sit in db.Migrations.
const migrationsDir = "migrations"

// migrateLock is the advisory lock key that lets only one caller migrate at a
// time (API instances starting together, or test packages run in parallel).
const migrateLock = 7_461_013_201

// Option changes how Open sets up the pool.
type Option func(*pgxpool.Config)

// TransactionPooling is for a pool behind PgBouncer or PgCat in transaction mode (the multi-region spec, phase 30b):
// each query is described and run as an unnamed statement in one round of the extended protocol, so no named
// prepared statement is left on a server connection that another client gets next, while parameters keep the types
// the server describes (the simple protocol can't send a map as jsonb). Session state (advisory locks, SET without
// LOCAL) doesn't survive there either, so migrations take a direct connection of their own.
func TransactionPooling() Option {
	return func(c *pgxpool.Config) { c.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeDescribeExec }
}

// Open connects to Postgres and checks the connection.
func Open(ctx context.Context, url string, opts ...Option) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse postgres url: %w", err)
	}
	for _, opt := range opts {
		opt(cfg)
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("open postgres pool: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	return pool, nil
}

// Migrate brings the database up to date. An empty database first gets the
// tables Maple originally made with Django; then any pending Go migrations run.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	return withMigrations(ctx, pool, func(sqlDB *sql.DB) error {
		// Branches add migrations in parallel (00009 School Network, 00010 Career Compass), so an older
		// one may arrive after a newer one is applied; each creates its own tables, so order is safe.
		if err := goose.UpContext(ctx, sqlDB, migrationsDir, goose.WithAllowMissing()); err != nil {
			return fmt.Errorf("apply migrations: %w", err)
		}
		return nil
	})
}

// MigrateTo applies the pending migrations up to and including version, so a dry run or a test can
// start a database where a live one stands (docs/curriculum-cbc.md, 8a).
func MigrateTo(ctx context.Context, pool *pgxpool.Pool, version int64) error {
	return withMigrations(ctx, pool, func(sqlDB *sql.DB) error {
		if err := goose.UpToContext(ctx, sqlDB, migrationsDir, version, goose.WithAllowMissing()); err != nil {
			return fmt.Errorf("apply migrations to %d: %w", version, err)
		}
		return nil
	})
}

// RollbackTo undoes every applied migration newer than version, newest first. Only a dry run on a
// restored copy uses it (8a): the way back for a live database is its backup.
func RollbackTo(ctx context.Context, pool *pgxpool.Pool, version int64) error {
	return withMigrations(ctx, pool, func(sqlDB *sql.DB) error {
		if err := goose.DownToContext(ctx, sqlDB, migrationsDir, version); err != nil {
			return fmt.Errorf("roll back to %d: %w", version, err)
		}
		return nil
	})
}

// MigrationVersion is the newest Go migration applied, or 0 when none is.
func MigrationVersion(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	var version int64
	err := pool.QueryRow(ctx, `SELECT CASE WHEN to_regclass('public.`+gooseTable+`') IS NULL THEN 0
		ELSE (SELECT COALESCE(max(version_id), 0) FROM `+gooseTable+` WHERE is_applied) END`).Scan(&version)
	if err != nil {
		return 0, fmt.Errorf("read migration version: %w", err)
	}
	return version, nil
}

// withMigrations runs fn with goose set up on the pool, one caller at a time: the lock belongs to its
// connection, so it is held until fn returns. An empty database first gets the Django-era tables.
func withMigrations(ctx context.Context, pool *pgxpool.Pool, fn func(*sql.DB) error) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("acquire migration connection: %w", err)
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, "SELECT pg_advisory_lock($1)", migrateLock); err != nil {
		return fmt.Errorf("take migration lock: %w", err)
	}
	defer func() {
		_, _ = conn.Exec(context.Background(), "SELECT pg_advisory_unlock($1)", migrateLock)
	}()

	if err := applyLegacySchema(ctx, pool); err != nil {
		return err
	}
	sqlDB := stdlib.OpenDBFromPool(pool)
	defer sqlDB.Close()

	goose.SetBaseFS(db.Migrations)
	goose.SetTableName(gooseTable)
	if err := goose.SetDialect("postgres"); err != nil {
		return fmt.Errorf("set goose dialect: %w", err)
	}
	return fn(sqlDB)
}

// applyLegacySchema creates the Django-era tables on a database that has none.
// A database that already has them (made by Django, or by an earlier run) is
// left alone.
func applyLegacySchema(ctx context.Context, pool *pgxpool.Pool) error {
	var present bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('public.accounts_user') IS NOT NULL").Scan(&present); err != nil {
		return fmt.Errorf("check for existing schema: %w", err)
	}
	if present {
		return nil
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin legacy schema: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, db.LegacySchema); err != nil {
		return fmt.Errorf("create legacy schema: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit legacy schema: %w", err)
	}
	return nil
}
