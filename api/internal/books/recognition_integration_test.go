package books_test

import (
	"context"
	"net/http"
	"testing"
)

const recognitionPath = "/api/v1/command/revenue-recognition/"

func TestRecognitionAuthorizationAndLifecycle(t *testing.T) {
	w := world(t)
	school := w.School("Recognition Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	subCode := "SUB-2026-9921"
	mktCode := "MKT-2026-9922"
	var subID, mktID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO maple_recognition_items (code, customer, customer_ref, revenue_type, total_ugx, cash_ugx, method, start_on, periods, delivered, position)
		VALUES ($1, 'Test Horizon Academy', 'SCH-9921', 'Subscription', 120000000, 120000000, 'straight', '2026-06-01', 12, false, 990)
		RETURNING id`, subCode).Scan(&subID); err != nil {
		t.Fatalf("seed sub item: %v", err)
	}
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO maple_recognition_items (code, customer, customer_ref, revenue_type, total_ugx, cash_ugx, method, start_on, periods, delivered, position)
		VALUES ($1, 'Tutor: Grace N.', 'TUT-9922', 'Marketplace Commission', 1500000, 1500000, 'delivery', '2026-10-12', 1, false, 991)
		RETURNING id`, mktCode).Scan(&mktID); err != nil {
		t.Fatalf("seed mkt item: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_recognition_events WHERE item_id IN ($1, $2) OR by_user_id = $3`, subID, mktID, admin)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_recognition_items WHERE id IN ($1, $2)`, subID, mktID)
		_, _ = w.Pool.Exec(ctx, `
			INSERT INTO maple_recognition_rules (id, subscriptions, courses, commissions)
			VALUES (1, 'Straight-line over contract', 'Over access period', 'At service delivery')
			ON CONFLICT (id) DO UPDATE SET subscriptions = EXCLUDED.subscriptions, courses = EXCLUDED.courses, commissions = EXCLUDED.commissions`)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, recognitionPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, recognitionPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, recognitionPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}

	// 2. Deliver marketplace commission item (non-delivery item refused with 400)
	if code, _ := w.Call(admin, http.MethodPost, recognitionPath+subCode+"/deliver/", nil); code != http.StatusBadRequest {
		t.Fatalf("deliver non-delivery item: want 400, got %d", code)
	}
	code, delivered := w.Call(admin, http.MethodPost, recognitionPath+mktCode+"/deliver/", nil)
	if code != http.StatusOK {
		t.Fatalf("deliver mkt item: want 200, got %d (%v)", code, delivered)
	}
	if delivered["item"].(map[string]any)["delivered"] != true {
		t.Fatalf("expected delivered=true, got %v", delivered["item"])
	}

	// 3. Cancel subscription item (missing reason refused with 400; valid reason persists & second cancel returns 409)
	if code, _ := w.Call(admin, http.MethodPost, recognitionPath+subCode+"/cancel/", map[string]any{"reason": "   "}); code != http.StatusBadRequest {
		t.Fatalf("cancel without reason: want 400, got %d", code)
	}
	code, cancelled := w.Call(admin, http.MethodPost, recognitionPath+subCode+"/cancel/", map[string]any{"reason": "School closed second campus"})
	if code != http.StatusOK {
		t.Fatalf("cancel item: want 200, got %d (%v)", code, cancelled)
	}
	if cancelled["item"].(map[string]any)["cancelled"] == "" {
		t.Fatalf("expected cancelled date set")
	}
	if code, _ := w.Call(admin, http.MethodPost, recognitionPath+subCode+"/cancel/", map[string]any{"reason": "Duplicate"}); code != http.StatusConflict {
		t.Fatalf("double cancel: want 409, got %d", code)
	}

	// 4. Update recognition rules (invalid rule refused with 400; valid rules persisted)
	if code, _ := w.Call(admin, http.MethodPut, recognitionPath+"rules/", map[string]any{
		"subscriptions": "Invalid rule",
		"courses":       "Over access period",
		"commissions":   "At service delivery",
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid rule: want 400, got %d", code)
	}
	code, rulesResp := w.Call(admin, http.MethodPut, recognitionPath+"rules/", map[string]any{
		"subscriptions": "Straight-line over contract",
		"courses":       "Straight-line over contract",
		"commissions":   "At service delivery",
	})
	if code != http.StatusOK {
		t.Fatalf("update rules: want 200, got %d (%v)", code, rulesResp)
	}
	if int(rulesResp["changed"].(float64)) != 1 {
		t.Fatalf("expected changed=1, got %v", rulesResp["changed"])
	}
}
