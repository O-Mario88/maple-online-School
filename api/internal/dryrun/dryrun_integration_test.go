package dryrun_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/dryrun"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

// beforeCBC is the last migration every build has before the CBC programme's first, 00051 (00050 is
// another branch's), so it is where a live database stood before the programme.
const beforeCBC = 49

// firstCBC is the CBC programme's first migration.
const firstCBC = 51

// copyAt makes a throwaway database named as a restored copy (…_dryrun), brought to version, and drops it
// afterwards.
func copyAt(t *testing.T, version int64) *pgxpool.Pool {
	t.Helper()
	admin := os.Getenv("MAPLE_TEST_DATABASE_URL")
	if admin == "" {
		t.Skip("MAPLE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	adminPool, err := postgres.Open(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	name := "maple_" + hex.EncodeToString(b) + "_dryrun"
	if _, err := adminPool.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		adminPool.Close()
		t.Skipf("can't create a scratch database: %v", err)
	}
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
	pool, err := postgres.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := postgres.MigrateTo(ctx, pool, version); err != nil {
		t.Fatal(err)
	}
	return pool
}

// seedKept gives the copy what a live database holds before the CBC migrations: a learner with a class,
// a published book on that class and a bookmark in it.
func seedKept(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	ctx := context.Background()
	var user, class, track int64
	err := pool.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		whatsapp_opt_in, is_active, is_staff, date_joined, email_verified)
		VALUES ('!', false, 'dryrun@test.test', 'Dry Run', 'UG', 'student', false, true, false, now(), true) RETURNING id`).Scan(&user)
	if err != nil {
		t.Fatal(err)
	}
	err = pool.QueryRow(ctx, `SELECT cl.id, l.track_id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel l ON l.id = cl.level_id WHERE cl.name = 'S1'`).Scan(&class, &track)
	if err != nil {
		t.Fatalf("the seeded curriculum should have S1: %v", err)
	}
	var item string
	err = pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type,
		school_level, visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type,
		vimeo_video_id, vimeo_upload_status, language, version, is_featured, created_at, updated_at, uploaded_by_id,
		class_level_id)
		VALUES (gen_random_uuid(), 'Fractions', '', 'textbook', 'teacher', '', 'global', 'published', 'approved', '', '',
		'', '', '', 'en', 1, false, now(), now(), $1, $2) RETURNING id::text`, user, class).Scan(&item)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`,
		`INSERT INTO library_bookmarks (user_id, item_id, page) VALUES ($1, $2::uuid, 12)`,
	} {
		args := []any{user, track, class}
		if strings.Contains(q, "bookmarks") {
			args = []any{user, item}
		}
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
}

func resultFor(t *testing.T, rep dryrun.Report, table string) dryrun.TableResult {
	t.Helper()
	for _, r := range rep.Tables {
		if r.Table == table {
			return r
		}
	}
	t.Fatalf("no result for %s", table)
	return dryrun.TableResult{}
}

// §65 and §80: the CBC migrations, applied to a copy that holds a learner, a book and a bookmark, keep every
// one of them, classify the book as unverified, and roll back to where the copy started with nothing lost.
func TestTheCBCMigrationsKeepEveryRecordAndRollBack(t *testing.T) {
	ctx := context.Background()
	pool := copyAt(t, beforeCBC)
	seedKept(t, pool)

	rep, err := dryrun.Run(ctx, pool, dryrun.Postgres(pool), dryrun.Options{Rollback: true})
	if err != nil {
		t.Fatal(err)
	}
	if rep.From != beforeCBC || rep.To <= beforeCBC || !slices.Contains(rep.Applied, firstCBC) {
		t.Fatalf("from %d to %d, applied %v", rep.From, rep.To, rep.Applied)
	}
	if len(rep.Failures) != 0 {
		t.Fatalf("failures: %v", rep.Failures)
	}
	if !rep.RolledBack {
		t.Error("the copy should have been rolled back")
	}
	for _, table := range []string{"accounts_user", "account_setups", "resources_contentitem", "library_bookmarks"} {
		r := resultFor(t, rep, table)
		if r.State != dryrun.StateKept || r.Before < 1 || r.Lost != 0 || r.LostAfterRollback != 0 || r.ChangedAfterRollback != 0 {
			t.Errorf("%s: %+v", table, r)
		}
	}
	if r := resultFor(t, rep, "competency_evidence"); r.State != dryrun.StateNew {
		t.Errorf("competency_evidence is made by the CBC migrations: %+v", r)
	}
	unverified := 0
	for _, l := range rep.Levels {
		unverified += l.Counts["unverified"]
	}
	if unverified != 1 {
		t.Errorf("the book should be the one unverified resource: %+v", rep.Levels)
	}
	if v, err := postgres.MigrationVersion(ctx, pool); err != nil || v != beforeCBC {
		t.Errorf("the copy should stand at %d again: %d %v", beforeCBC, v, err)
	}
	if text := dryrun.Render(rep); !strings.Contains(text, "No kept record was lost") {
		t.Errorf("the report should say nothing was lost:\n%s", text)
	}
}

// A migration that deleted or changed a kept record is caught, named and fails the dry run.
func TestALostOrChangedRecordFailsTheDryRun(t *testing.T) {
	ctx := context.Background()
	pool := copyAt(t, beforeCBC)
	seedKept(t, pool)
	real := dryrun.Postgres(pool)
	careless := dryrun.Migrator{
		Version: real.Version,
		Up: func(ctx context.Context) error {
			_, err := pool.Exec(ctx, `DELETE FROM library_bookmarks; UPDATE accounts_user SET full_name = 'Renamed'`)
			return err
		},
		DownTo: real.DownTo,
	}

	rep, err := dryrun.Run(ctx, pool, careless, dryrun.Options{Rollback: true})
	if err != nil {
		t.Fatal(err)
	}
	if r := resultFor(t, rep, "library_bookmarks"); r.Lost != 1 || len(r.Samples) != 1 {
		t.Errorf("the deleted bookmark should be lost and named: %+v", r)
	}
	if r := resultFor(t, rep, "accounts_user"); r.Changed != 1 {
		t.Errorf("the renamed learner should be changed: %+v", r)
	}
	if len(rep.Failures) == 0 || !strings.Contains(dryrun.Render(rep), "FAIL") {
		t.Errorf("a lost record should fail the dry run: %v", rep.Failures)
	}
}

// The dry run runs only on a restored copy, never on a database that is not named as one.
func TestTheDryRunRefusesADatabaseThatIsNotACopy(t *testing.T) {
	admin := os.Getenv("MAPLE_TEST_DATABASE_URL")
	if admin == "" {
		t.Skip("MAPLE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := dryrun.Run(ctx, pool, dryrun.Postgres(pool), dryrun.Options{Rollback: true}); !errors.Is(err, dryrun.ErrNotACopy) {
		t.Fatalf("err = %v, want ErrNotACopy", err)
	}
}

// A copy that already has the migrations (a staging database) is first taken back to where a live database
// stands, so the dry run still proves each migration forward and back.
func TestADryRunCanStartBehindTheCopy(t *testing.T) {
	ctx := context.Background()
	pool := copyAt(t, 1<<40)
	latest, err := postgres.MigrationVersion(ctx, pool)
	if err != nil || latest <= beforeCBC {
		t.Fatalf("the copy should be up to date: %d %v", latest, err)
	}

	rep, err := dryrun.Run(ctx, pool, dryrun.Postgres(pool), dryrun.Options{Rollback: true, StartAt: beforeCBC})
	if err != nil {
		t.Fatal(err)
	}
	if rep.From != beforeCBC || rep.To != latest || !slices.Contains(rep.Applied, firstCBC) || len(rep.Failures) != 0 {
		t.Fatalf("from %d to %d, applied %v, failures %v", rep.From, rep.To, rep.Applied, rep.Failures)
	}
}
