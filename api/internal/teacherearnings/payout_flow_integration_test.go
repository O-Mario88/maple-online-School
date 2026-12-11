package teacherearnings

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A teacher's withdrawal is a request for Maple to pay them: it goes to Maple Command's payout approvals, is paid
// to a payout method the teacher saved, and reads as paid only once the transfer has gone through (audit P4).
func TestAWithdrawalWaitsForMapleToPayIt(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	teacher, other := w.Person("teacher", "", 0), w.Person("teacher", "", 0)
	t.Cleanup(func() {
		for _, id := range []int64{teacher, other} {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM wallet_entries WHERE user_id = $1`, id)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_requests WHERE teacher_id = $1`, id)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM command_payout_requests WHERE teacher_id = $1`, id)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_methods WHERE teacher_id = $1`, id)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, id)
		}
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status)
		VALUES ($1, 'byos_class', 'Physics', 1000000, 'completed')`, teacher); err != nil {
		t.Fatal(err)
	}
	bringForward(t, w, teacher)
	method := func(who int64) float64 {
		code, m := w.Call(who, http.MethodPost, "/api/v1/teacher/earnings/methods/", map[string]any{
			"provider": "airtel", "label": "Airtel Money", "account_detail": "+256 701 000 111", "is_primary": true})
		if code != http.StatusCreated {
			t.Fatalf("add method: %d %v", code, m)
		}
		return m["id"].(float64)
	}
	mine, theirs := method(teacher), method(other)
	withdraw := func(body map[string]any) (int, map[string]any) {
		return w.Call(teacher, http.MethodPost, "/api/v1/teacher/earnings/withdraw/", body)
	}
	summary := func() map[string]any {
		_, d := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?range=30d", nil)
		return d["summary"].(map[string]any)
	}

	if code, out := withdraw(map[string]any{"amount_minor": 100000, "provider": "mtn", "destination": "+256 772 999 999"}); code != http.StatusBadRequest {
		t.Errorf("a withdrawal to a number typed in, not a saved payout method: %d %v", code, out)
	}
	if code, out := withdraw(map[string]any{"amount_minor": 100000, "method_id": theirs}); code != http.StatusBadRequest {
		t.Errorf("a withdrawal to someone else's payout method: %d %v", code, out)
	}

	code, pay := withdraw(map[string]any{"amount_minor": 600000, "method_id": mine, "provider": "mtn", "destination": "+256 772 999 999"})
	if code != http.StatusCreated || pay["status"] != "requested" || pay["provider"] != "airtel" || pay["destination"] != "+256 701 000 111" {
		t.Fatalf("withdraw: %d %v", code, pay)
	}
	var cmdStatus, cmdMethod, cmdDest string
	var cmdAmount int64
	if err := w.Pool.QueryRow(ctx, `SELECT c.status, c.method, c.destination, c.amount_ugx FROM command_payout_requests c
		JOIN teacher_payout_requests p ON p.command_request_id = c.id WHERE p.teacher_id = $1`, teacher).Scan(&cmdStatus, &cmdMethod, &cmdDest, &cmdAmount); err != nil {
		t.Fatalf("the request waits in Maple Command's approvals: %v", err)
	}
	if cmdStatus != "Pending" || cmdMethod != "Mobile Money" || cmdDest != "+256 701 000 111" || cmdAmount != 600000 {
		t.Errorf("command request: %s %s %s %d", cmdStatus, cmdMethod, cmdDest, cmdAmount)
	}
	var wallet int
	_ = w.Pool.QueryRow(ctx, `SELECT count(*) FROM wallet_entries WHERE user_id = $1`, teacher).Scan(&wallet)
	if wallet != 0 {
		t.Errorf("no money has moved yet, so the wallet records nothing: %d entries", wallet)
	}
	if s := summary(); s["unlocked_minor"] != float64(400000) || s["withdrawn_minor"] != float64(0) || s["requested_minor"] != float64(600000) {
		t.Errorf("a waiting request is set aside but not paid: %v", s)
	}
	if code, out := withdraw(map[string]any{"amount_minor": 500000, "method_id": mine}); code != http.StatusBadRequest {
		t.Errorf("withdrawing what a waiting request set aside: %d %v", code, out)
	}

	// Maple rejects it: the money can be withdrawn again.
	if _, err := w.Pool.Exec(ctx, `UPDATE command_payout_requests SET status = 'Rejected' WHERE teacher_id = $1`, teacher); err != nil {
		t.Fatal(err)
	}
	if s := summary(); s["unlocked_minor"] != float64(1000000) || s["requested_minor"] != float64(0) {
		t.Errorf("after rejection: %v", s)
	}

	// A second request goes into a run and is paid.
	if code, out := withdraw(map[string]any{"amount_minor": 300000, "method_id": mine}); code != http.StatusCreated {
		t.Fatalf("second withdraw: %d %v", code, out)
	}
	status := func() string {
		var s string
		_ = w.Pool.QueryRow(ctx, `SELECT p.status FROM teacher_payout_requests p WHERE p.teacher_id = $1 ORDER BY p.id DESC LIMIT 1`, teacher).Scan(&s)
		return s
	}
	for _, step := range []struct{ command, teacher string }{{"Approved", "requested"}, {"Scheduled", "processing"}, {"Disbursed", "completed"}} {
		if _, err := w.Pool.Exec(ctx, `UPDATE command_payout_requests SET status = $2 WHERE teacher_id = $1 AND status <> 'Rejected'`, teacher, step.command); err != nil {
			t.Fatal(err)
		}
		if got := status(); got != step.teacher {
			t.Errorf("Maple Command %s: the teacher's request reads %q, want %q", step.command, got, step.teacher)
		}
	}
	if s := summary(); s["withdrawn_minor"] != float64(300000) || s["unlocked_minor"] != float64(700000) || s["requested_minor"] != float64(0) {
		t.Errorf("after the transfer: %v", s)
	}
	_ = w.Pool.QueryRow(ctx, `SELECT count(*) FROM wallet_entries WHERE user_id = $1 AND kind = 'payout' AND amount_minor = -300000`, teacher).Scan(&wallet)
	if wallet != 1 {
		t.Errorf("the paid transfer is recorded once in the wallet: %d", wallet)
	}
}
