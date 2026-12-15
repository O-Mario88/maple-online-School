package teacherearnings

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// bringForward carries what test teachers' records say they are owed into Maple's ledger (2120), as the API does
// when it starts, and removes their ledger lines when the test ends.
func bringForward(t *testing.T, w *testkit.World, teachers ...int64) {
	t.Helper()
	ctx := context.Background()
	for _, teacher := range teachers {
		if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, err := ledger.BringTeacherForward(ctx, tx, teacher, time.Now())
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			for _, teacher := range teachers {
				key := fmt.Sprintf("brought-forward:teacher:%d", teacher)
				_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`, key)
				_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE idempotency_key = $1`, key)
			}
			return nil
		})
	})
}

// A teacher can withdraw only what Maple's ledger holds for them in 2120: an earning that never reached the ledger
// can't be paid out.
func TestATeacherWithdrawsOnlyWhatTheLedgerHoldsForThem(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_requests WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM command_payout_requests WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_methods WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacher)
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status)
		VALUES ($1, 'byos_class', 'Physics', 300000, 'completed')`, teacher); err != nil {
		t.Fatal(err)
	}
	bringForward(t, w, teacher)
	// An earning recorded outside the ledger after it was brought forward.
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status)
		VALUES ($1, 'byos_class', 'Recorded outside the ledger', 200000, 'completed')`, teacher); err != nil {
		t.Fatal(err)
	}
	_, m := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/methods/", map[string]any{
		"provider": "mtn", "label": "MTN MoMo", "account_detail": "+256 772 123 456", "is_primary": true})
	withdraw := func(amount int64) (int, map[string]any) {
		return w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/withdraw/", map[string]any{"amount_minor": amount, "method_id": m["id"]})
	}
	_, dash := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?range=30d", nil)
	if got := dash["summary"].(map[string]any)["unlocked_minor"]; got != float64(300000) {
		t.Errorf("what can be withdrawn is what 2120 holds: %v", got)
	}
	if code, out := withdraw(400000); code != http.StatusBadRequest {
		t.Errorf("withdrawing beyond 2120: %d %v", code, out)
	}
	if code, out := withdraw(250000); code != http.StatusCreated && code != http.StatusOK {
		t.Fatalf("withdrawing within 2120: %d %v", code, out)
	}
	if code, out := withdraw(100000); code != http.StatusBadRequest {
		t.Errorf("a waiting withdrawal keeps its share of 2120: %d %v", code, out)
	}
}
