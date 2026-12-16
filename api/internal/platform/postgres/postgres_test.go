package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/url"
	"os"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// scratchURL makes an empty throwaway database for one test and drops it afterwards.
func scratchURL(t *testing.T, prefix string) string {
	t.Helper()
	admin := os.Getenv("MAPLE_TEST_DATABASE_URL")
	if admin == "" {
		t.Skip("MAPLE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	adminPool, err := Open(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	name := prefix + hex.EncodeToString(b)
	if _, err := adminPool.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		adminPool.Close()
		t.Skipf("can't create a scratch database: %v", err)
	}
	// Runs after the test's own pools have closed, so the drop can succeed.
	t.Cleanup(func() {
		if _, err := adminPool.Exec(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)"); err != nil {
			t.Errorf("drop scratch database: %v", err)
		}
		adminPool.Close()
	})
	u, err := url.Parse(admin)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	return u.String()
}

// Test packages (and API instances starting together) migrate the same database
// at the same moment; only one may build it, and every caller must succeed.
func TestMigrateIsSafeWhenSeveralCallersRunAtOnce(t *testing.T) {
	dsn := scratchURL(t, "maple_concurrent_")
	ctx := context.Background()
	const callers = 4
	pools := make([]*pgxpool.Pool, callers)
	for i := range pools {
		p, err := Open(ctx, dsn)
		if err != nil {
			t.Fatal(err)
		}
		defer p.Close()
		pools[i] = p
	}
	var wg sync.WaitGroup
	errs := make([]error, callers)
	for i, p := range pools {
		wg.Add(1)
		go func(i int, p *pgxpool.Pool) {
			defer wg.Done()
			errs[i] = Migrate(ctx, p)
		}(i, p)
	}
	wg.Wait()
	for i, err := range errs {
		if err != nil {
			t.Errorf("caller %d: %v", i, err)
		}
	}
}

// A brand-new database must come up complete from Go alone: the tables first
// made by Django, then every Go migration. Running it again changes nothing.
func TestMigrateBuildsAFreshDatabaseFromNothing(t *testing.T) {
	ctx := context.Background()
	pool, err := Open(ctx, scratchURL(t, "maple_baseline_"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	for run := 1; run <= 2; run++ {
		if err := Migrate(ctx, pool); err != nil {
			t.Fatalf("migrate run %d: %v", run, err)
		}
	}
	for _, table := range []string{"accounts_user", "classes_class", "curriculum_subject", "fin_invoices", "inbox_notifications", "msg_threads"} {
		var found bool
		if err := pool.QueryRow(ctx, "SELECT to_regclass('public.'||$1) IS NOT NULL", table).Scan(&found); err != nil || !found {
			t.Errorf("table %s missing (err %v)", table, err)
		}
	}
	var subjects int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM curriculum_subject").Scan(&subjects); err != nil || subjects < 40 {
		t.Errorf("the Uganda curriculum should be seeded on a fresh database: %d %v", subjects, err)
	}
	var id int64
	err = pool.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		whatsapp_opt_in, is_active, is_staff, date_joined, email_verified)
		VALUES ('!', false, 'fresh@test.test', 'Fresh', 'UG', 'student', false, true, false, now(), true) RETURNING id`).Scan(&id)
	if err != nil || id == 0 {
		t.Errorf("a fresh database takes new users: %v", err)
	}
}

// beforeCBC is the last migration every build has before the CBC programme's first (00051).
const beforeCBC = 49

// A dry run (docs/curriculum-cbc.md, 8a) starts a copy at an older migration, brings it up to date and
// takes it back: the version reads where it stands at each step, and rolling back undoes only what is newer.
func TestADatabaseMigratesToAVersionAndRollsBackToIt(t *testing.T) {
	ctx := context.Background()
	pool, err := Open(ctx, scratchURL(t, "maple_rollback_"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	if err := MigrateTo(ctx, pool, beforeCBC); err != nil {
		t.Fatalf("migrate to %d: %v", beforeCBC, err)
	}
	if v, err := MigrationVersion(ctx, pool); err != nil || v != beforeCBC {
		t.Fatalf("version after migrating to %d = %d, %v", beforeCBC, v, err)
	}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	latest, err := MigrationVersion(ctx, pool)
	if err != nil || latest <= beforeCBC {
		t.Fatalf("latest version = %d, %v", latest, err)
	}
	if err := RollbackTo(ctx, pool, beforeCBC); err != nil {
		t.Fatalf("roll back to %d: %v", beforeCBC, err)
	}
	if v, err := MigrationVersion(ctx, pool); err != nil || v != beforeCBC {
		t.Fatalf("version after rolling back = %d, %v", v, err)
	}
	var cbc bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('public.resource_alignments') IS NOT NULL").Scan(&cbc); err != nil || cbc {
		t.Errorf("a table made after the version should be gone after rolling back (present %v, %v)", cbc, err)
	}
}

// Behind PgBouncer in transaction mode the pool runs each query as an unnamed statement, keeping no named prepared
// statements on a server connection another client may get next (phase 30b).
func TestTransactionPoolingKeepsNoNamedStatements(t *testing.T) {
	url := os.Getenv("MAPLE_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("MAPLE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := Open(ctx, url, TransactionPooling())
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if mode := pool.Config().ConnConfig.DefaultQueryExecMode; mode != pgx.QueryExecModeDescribeExec {
		t.Errorf("the query mode: %v", mode)
	}
	var n int64
	if err := pool.QueryRow(ctx, `SELECT $1::bigint + 1`, int64(41)).Scan(&n); err != nil || n != 42 {
		t.Errorf("a query with a parameter: %d %v", n, err)
	}
	var kind string
	if err := pool.QueryRow(ctx, `SELECT jsonb_typeof($1::jsonb)`, map[string]any{"a": 1}).Scan(&kind); err != nil || kind != "object" {
		t.Errorf("a map sent as jsonb: %q %v", kind, err)
	}
	var named int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_prepared_statements`).Scan(&named); err != nil || named != 0 {
		t.Errorf("named statements left on the connection: %d %v", named, err)
	}
	plain, err := Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer plain.Close()
	if mode := plain.Config().ConnConfig.DefaultQueryExecMode; mode == pgx.QueryExecModeDescribeExec {
		t.Error("a direct pool uses the extended protocol")
	}
}
