package books_test

import (
	"context"
	"net/http"
	"testing"
	"time"
)

const receivablesPath = "/api/v1/command/receivables/"

func TestReceivablesAuthorizationAndCollections(t *testing.T) {
	w := world(t)
	school := w.School("AR Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)
	student := w.Person("student", "student", school)

	ctx := context.Background()
	contractNum := "CON-2026-9911"
	var recID int64
	err := w.Pool.QueryRow(ctx, `
		INSERT INTO maple_receivables (contract_number, institution, plan, contract_value_ugx, invoiced_ugx, paid_ugx, oldest_due, contact_email, position)
		VALUES ($1, 'Test Ridge Academy', 'Enterprise Plus', 300000000, 120000000, 20000000, '2026-07-15', 'bursar@testridge.ug', 999)
		RETURNING id`, contractNum).Scan(&recID)
	if err != nil {
		t.Fatalf("seed receivable: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_payments WHERE recorded_by = $1`, admin)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_ar_activity WHERE receivable_id = $1 OR by_user_id = $2`, recID, admin)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_ar_commitments WHERE receivable_id = $1`, recID)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_receivables WHERE id = $1`, recID)
	})

	// 1. Authorization boundaries (401 unauthenticated, 403 non-admin, 200 admin)
	if code, _ := w.Call(0, http.MethodGet, receivablesPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, receivablesPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	if code, _ := w.Call(student, http.MethodGet, receivablesPath, nil); code != http.StatusForbidden {
		t.Fatalf("student GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, receivablesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}
	rows, _ := initial["receivables"].([]any)
	found := false
	for _, r := range rows {
		if m, ok := r.(map[string]any); ok && m["id"] == contractNum {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("seeded receivable %s missing from GET", contractNum)
	}

	// 2. Promise to pay: past date & overpayment refused; valid promise saved
	if code, _ := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/commitments/", map[string]any{
		"amount_ugx": 40_000_000,
		"due":        "2020-01-01",
	}); code != http.StatusBadRequest {
		t.Fatalf("past promise date: want 400, got %d", code)
	}
	futureDue := time.Now().AddDate(0, 0, 14).Format("2006-01-02")
	code, pledged := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/commitments/", map[string]any{
		"amount_ugx": 40_000_000,
		"due":        futureDue,
	})
	if code != http.StatusCreated {
		t.Fatalf("save promise: want 201, got %d (%v)", code, pledged)
	}

	// 3. Reminder & follow-up log
	code, rem := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/reminders/", map[string]any{
		"channel": "Email + SMS",
	})
	if code != http.StatusOK {
		t.Fatalf("send reminder: want 200, got %d (%v)", code, rem)
	}
	code, fu := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/followups/", nil)
	if code != http.StatusOK {
		t.Fatalf("log followup: want 200, got %d (%v)", code, fu)
	}

	// 4. Collection payment: overpayment refused; valid payment updates paid_ugx & marks promise kept
	if code, _ := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/payments/", map[string]any{
		"amount_ugx": 150_000_000, // exceeds 100M balance
		"method":     "Bank Transfer",
	}); code != http.StatusBadRequest {
		t.Fatalf("overpayment: want 400, got %d", code)
	}
	code, paid := w.Call(admin, http.MethodPost, receivablesPath+contractNum+"/payments/", map[string]any{
		"amount_ugx": 45_000_000,
		"method":     "Bank Transfer",
	})
	if code != http.StatusCreated {
		t.Fatalf("record collection: want 201, got %d (%v)", code, paid)
	}
	recMap := paid["receivable"].(map[string]any)
	if int64(recMap["paid"].(float64)) != 65_000_000 {
		t.Fatalf("expected paid=65000000, got %v", recMap["paid"])
	}

	// Verify promise was marked kept
	var kept bool
	if err := w.Pool.QueryRow(ctx, `SELECT kept FROM maple_ar_commitments WHERE receivable_id = $1 LIMIT 1`, recID).Scan(&kept); err != nil {
		t.Fatalf("check commitment kept: %v", err)
	}
	if !kept {
		t.Fatalf("expected matching promise (40M <= 45M payment) to be marked kept")
	}
}
