package teacherearnings

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A teacher's term earnings goal and payout preferences are kept (Edwin, 17 Dec 2026), and Auto-Withdraw asks Maple
// to pay out what is available each Friday, once.
func TestEarningsGoalAndPayoutPreferencesAreKept(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.Mount(r)
	w.Router = r
	ctx := context.Background()
	teacher := w.Person("teacher", "", 0)
	idle := w.Person("teacher", "", 0)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM teacher_payout_requests WHERE teacher_id = ANY($1)`,
			`DELETE FROM command_payout_requests WHERE teacher_id = ANY($1)`,
			`DELETE FROM teacher_payout_methods WHERE teacher_id = ANY($1)`,
			`DELETE FROM teacher_earning_records WHERE teacher_id = ANY($1)`,
		} {
			_, _ = w.Pool.Exec(ctx, q, []int64{teacher, idle})
		}
	})

	settings := func(user int64) map[string]any {
		t.Helper()
		code, dash := w.Call(user, http.MethodGet, "/api/v1/teacher/earnings/", nil)
		if code != http.StatusOK {
			t.Fatalf("get earnings: %d %v", code, dash)
		}
		return dash["settings"].(map[string]any)
	}
	if s := settings(teacher); s["term_target_minor"] != nil || s["auto_withdraw"] != false || s["payout_alerts"] != true || s["escrow_alerts"] != true {
		t.Fatalf("defaults: %v", s)
	}
	put := func(body map[string]any) (int, map[string]any) {
		return w.Call(teacher, http.MethodPut, "/api/v1/teacher/earnings/settings/", body)
	}
	if code, out := put(map[string]any{"term_target_minor": 5_000_000, "auto_withdraw": true}); code != http.StatusOK {
		t.Fatalf("save: %d %v", code, out)
	}
	if s := settings(teacher); s["term_target_minor"] != float64(5_000_000) || s["auto_withdraw"] != true || s["payout_alerts"] != true {
		t.Fatalf("saved: %v", s)
	}
	if code, _ := put(map[string]any{"term_target_minor": -5}); code != http.StatusBadRequest {
		t.Errorf("a negative goal: want 400, got %d", code)
	}
	if code, _ := put(map[string]any{"escrow_alerts": false}); code != http.StatusOK {
		t.Fatalf("switch off escrow alerts: %d", code)
	}
	if s := settings(teacher); s["escrow_alerts"] != false || s["term_target_minor"] != float64(5_000_000) {
		t.Fatalf("one switch changed only itself: %v", s)
	}

	// 600,000 available to the teacher's primary MTN number; the idle teacher has money too but no Auto-Withdraw.
	for _, who := range []int64{teacher, idle} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, student_count, amount_minor, currency, status)
			VALUES ($1, 'byos_class', 'O-Level Mathematics', 1, 600000, 'UGX', 'completed')`, who); err != nil {
			t.Fatal(err)
		}
		if code, m := w.Call(who, http.MethodPost, "/api/v1/teacher/earnings/methods/", map[string]any{
			"provider": "mtn", "label": "MTN MoMo", "account_detail": "+256 772 123 456", "is_primary": true}); code != http.StatusCreated {
			t.Fatalf("add method: %d %v", code, m)
		}
	}
	bringForward(t, w, teacher, idle)
	requests := func(who int64) (n int, total int64) {
		t.Helper()
		if err := w.Pool.QueryRow(ctx, `SELECT count(*), coalesce(sum(amount_minor), 0) FROM teacher_payout_requests WHERE teacher_id = $1`, who).Scan(&n, &total); err != nil {
			t.Fatal(err)
		}
		return n, total
	}
	kampala := time.FixedZone("EAT", 3*60*60)
	thursday := time.Date(2026, 12, 17, 10, 0, 0, 0, kampala)
	friday := thursday.Add(24 * time.Hour)
	if err := h.AutoWithdraw(ctx, thursday); err != nil {
		t.Fatal(err)
	}
	if n, _ := requests(teacher); n != 0 {
		t.Fatalf("Auto-Withdraw ran on a Thursday: %d requests", n)
	}
	for range 2 {
		if err := h.AutoWithdraw(ctx, friday); err != nil {
			t.Fatal(err)
		}
	}
	if n, total := requests(teacher); n != 1 || total != 600000 {
		t.Fatalf("Friday: want one request for 600,000, got %d for %d", n, total)
	}
	if n, _ := requests(idle); n != 0 {
		t.Fatalf("a teacher without Auto-Withdraw got %d requests", n)
	}
	if w.Notes(teacher, "teacher_payout") != 1 {
		t.Errorf("the teacher should hear their Friday withdrawal was requested")
	}
}
