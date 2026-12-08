package teacherearnings

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherEarningsPayoutsAndMethods(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r

	teacher := w.Person("teacher", "", 0)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM wallet_entries WHERE user_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_requests WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_methods WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacher)
	})

	// Seed 1 completed BYOS earning (600,000) and 1 in-escrow Marketplace earning (400,000).
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO teacher_earning_records (teacher_id, source_type, description, student_count, amount_minor, currency, status)
		VALUES
		  ($1, 'byos_class', 'O-Level Mathematics (1-on-1)', 1, 600000, 'UGX', 'completed'),
		  ($1, 'marketplace_class', 'Exam Prep Bootcamp', 10, 400000, 'UGX', 'in_escrow')
	`, teacher); err != nil {
		t.Fatal(err)
	}

	// Add a saved payout method.
	code, m := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/methods/", map[string]any{
		"provider":       "mtn",
		"label":          "MTN MoMo",
		"account_detail": "+256 772 123 456",
		"is_primary":     true,
	})
	if code != http.StatusCreated {
		t.Fatalf("add method: %d %v", code, m)
	}
	methodID := int64(m["id"].(float64))

	// Fetch dashboard summary.
	code, dash := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?range=30d", nil)
	if code != http.StatusOK {
		t.Fatalf("get earnings: %d %v", code, dash)
	}
	sum := dash["summary"].(map[string]any)
	if sum["unlocked_minor"] != float64(600000) || sum["escrow_minor"] != float64(400000) {
		t.Fatalf("unexpected balances: %v", sum)
	}

	// Over-withdrawal is rejected.
	if code, _ := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/withdraw/", map[string]any{
		"amount_minor": 700000, "provider": "mtn", "destination": "+256 772 123 456", "method_id": methodID,
	}); code != http.StatusBadRequest {
		t.Errorf("over-withdraw: want 400, got %d", code)
	}

	// Valid withdrawal deducts unlocked balance and logs payout.
	code, pay := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/withdraw/", map[string]any{
		"amount_minor": 250000, "provider": "mtn", "destination": "+256 772 123 456", "method_id": methodID,
	})
	if code != http.StatusCreated || pay["amount_minor"] != float64(250000) {
		t.Fatalf("withdraw: %d %v", code, pay)
	}

	_, after := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?range=30d", nil)
	afterSum := after["summary"].(map[string]any)
	if afterSum["unlocked_minor"] != float64(350000) || afterSum["withdrawn_minor"] != float64(250000) {
		t.Errorf("balances after withdraw: %v", afterSum)
	}

	// Delete saved method.
	if code, _ := w.Call(teacher, http.MethodDelete, "/api/v1/teacher/earnings/methods/"+strconv.FormatInt(methodID, 10)+"/", nil); code != http.StatusNoContent {
		t.Errorf("delete method: want 204, got %d", code)
	}
}
