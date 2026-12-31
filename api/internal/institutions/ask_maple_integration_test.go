package institutions

import (
	"context"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A founder's school is saved even when one of the Maple administrators to be told is removed at that very moment.
func TestTheRequestToCheckASchoolSkipsAnAdministratorRemovedMeanwhile(t *testing.T) {
	w := testkit.New(t)
	if w.Pool.Config().MaxConns < 2 {
		t.Skip("one connection removes the administrator while another tells the rest, so this needs two")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	stays, leaves := w.Person("admin", "", 0), w.Person("admin", "", 0)

	removal, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = removal.Rollback(context.Background()) }()
	if _, err := removal.Exec(ctx, `DELETE FROM accounts_user WHERE id = $1`, leaves); err != nil {
		t.Fatal(err)
	}

	const title = "Test: a school to check while an administrator leaves"
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM inbox_notifications WHERE title = $1`, title)
	})
	told := make(chan error, 1)
	go func() {
		told <- dbgen.New(w.Pool).AskMapleToCheckSchool(ctx, dbgen.AskMapleToCheckSchoolParams{Title: title, Body: "Body", Link: "/command/growth"})
	}()
	waitUntilBlocked(ctx, t, w)
	if err := removal.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-told; err != nil {
		t.Fatalf("the others are told: %v", err)
	}
	if n := w.Notes(stays, "school_to_check"); n != 1 {
		t.Errorf("the administrator who stays has %d notices, want 1", n)
	}
}

// waitUntilBlocked returns once the notice is waiting for the removal to finish.
func waitUntilBlocked(ctx context.Context, t *testing.T, w *testkit.World) {
	t.Helper()
	for {
		var waiting bool
		if err := w.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
			AND wait_event_type = 'Lock' AND query LIKE '%AskMapleToCheckSchool%' AND pid <> pg_backend_pid())`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
}
