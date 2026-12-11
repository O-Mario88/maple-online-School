package teacherearnings

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const commandPayoutsURL = "/api/v1/command/teacher-payouts/"

// rowFor finds one teacher's row in a list the endpoint returns for every teacher on Maple.
func rowFor(body map[string]any, key string, teacher int64) map[string]any {
	list, _ := body[key].([]any)
	for _, raw := range list {
		row, _ := raw.(map[string]any)
		if row["teacher"] == float64(teacher) {
			return row
		}
	}
	return nil
}

func TestMapleSeesWhatItOwesTeachersAndWhatTheyWithdrew(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()

	admin := w.Person("admin", "", 0)
	teacher := w.Person("teacher", "", 0)
	idle := w.Person("teacher", "", 0)
	t.Cleanup(func() {
		for _, table := range []string{"wallet_entries WHERE user_id", "teacher_payout_requests WHERE teacher_id", "command_payout_requests WHERE teacher_id", "teacher_payout_methods WHERE teacher_id", "teacher_earning_records WHERE teacher_id"} {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM `+table+` = ANY($1)`, []int64{teacher, idle})
		}
	})
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO teacher_earning_records (teacher_id, source_type, description, student_count, amount_minor, currency, status)
		VALUES ($1, 'byos_class', 'O-Level Mathematics (1-on-1)', 1, 600000, 'UGX', 'completed'),
		       ($1, 'marketplace_class', 'Exam Prep Bootcamp', 10, 400000, 'UGX', 'in_escrow')`, teacher); err != nil {
		t.Fatal(err)
	}
	bringForward(t, w, teacher, idle)
	code, m := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/methods/", map[string]any{
		"provider": "mtn", "label": "MTN MoMo", "account_detail": "+256 772 123 456", "is_primary": true})
	if code != http.StatusCreated {
		t.Fatalf("add method: %d %v", code, m)
	}
	if code, body := w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/withdraw/", map[string]any{
		"amount_minor": 250000, "method_id": m["id"],
	}); code != http.StatusCreated {
		t.Fatalf("withdraw: %d %v", code, body)
	}
	// Maple Command pays it.
	if _, err := w.Pool.Exec(ctx, `UPDATE command_payout_requests SET status = 'Disbursed' WHERE teacher_id = $1`, teacher); err != nil {
		t.Fatal(err)
	}

	code, body := w.Call(admin, http.MethodGet, commandPayoutsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("command payouts: %d %v", code, body)
	}
	if body["currency"] != "UGX" {
		t.Errorf("currency = %v, want UGX", body["currency"])
	}
	owed := rowFor(body, "teachers", teacher)
	if owed == nil {
		t.Fatalf("the teacher with earnings is missing: %v", body["teachers"])
	}
	for field, want := range map[string]float64{"earned_minor": 600000, "escrow_minor": 400000, "paid_out_minor": 250000, "owed_minor": 350000} {
		if owed[field] != want {
			t.Errorf("%s = %v, want %v", field, owed[field], want)
		}
	}
	if name, _ := owed["name"].(string); !strings.HasPrefix(name, "Test teacher") {
		t.Errorf("name = %v", owed["name"])
	}
	if rowFor(body, "teachers", idle) != nil {
		t.Error("a teacher with no earnings is listed")
	}

	paid := rowFor(body, "payouts", teacher)
	if paid == nil {
		t.Fatalf("the withdrawal is missing: %v", body["payouts"])
	}
	if paid["amount_minor"] != float64(250000) || paid["provider"] != "mtn" || paid["status"] != "completed" || paid["reference"] == "" {
		t.Errorf("payout = %v", paid)
	}
	if paid["destination"] != "•••• 3456" {
		t.Errorf("destination = %v, want only its last four digits", paid["destination"])
	}

	totals, _ := body["totals"].(map[string]any)
	owedTotal, _ := totals["owed_minor"].(float64)
	teachersOwed, _ := totals["teachers_owed"].(float64)
	if owedTotal < 350000 || teachersOwed < 1 {
		t.Errorf("totals leave out this teacher: %v", totals)
	}
	for _, field := range []string{"escrow_minor", "paid_out_minor"} {
		if n, ok := totals[field].(float64); !ok || n < 0 {
			t.Errorf("totals.%s = %v", field, totals[field])
		}
	}

	for who, id := range map[string]int64{"a teacher": teacher, "a parent": w.Person("parent", "", 0)} {
		if code, _ := w.Call(id, http.MethodGet, commandPayoutsURL, nil); code != http.StatusForbidden {
			t.Errorf("%s: want 403, got %d", who, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, commandPayoutsURL, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: want 401, got %d", code)
	}
}
