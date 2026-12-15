package books_test

import (
	"context"
	"net/http"
	"testing"
)

const revenuePath = "/api/v1/command/revenue/"

func TestRevenueAuthorizationAndBatchReconciliation(t *testing.T) {
	w := world(t)
	school := w.School("Revenue Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const balID = "TEST-REV-BAL-001"
	const offID = "TEST-REV-OFF-002"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_revenue_batches
			(batch_no, batch_id, provider, settlement_date, txns, gross, fees, escrow, maple, status)
		VALUES
			(9001, $1, 'Paystack', 'Oct 25, 2026', 100, 10000000, 300000, 7200000, 2500000, 'Settling'),
			(9002, $2, 'Stripe', 'Oct 24, 2026', 90, 10000000, 300000, 4750000, 2500000, 'Settling')
		ON CONFLICT (batch_id) DO UPDATE SET status = 'Settling'`, balID, offID)
	if err != nil {
		t.Fatalf("insert test revenue batches: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_revenue_batches WHERE batch_id IN ($1, $2)`, balID, offID)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, revenuePath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, revenuePath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, revenuePath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}
	if _, ok := initial["batches"].([]any); !ok {
		t.Fatalf("expected batches array, got %v", initial)
	}

	// 2. Reconcile balanced batch -> Settled
	code, resBal := w.Call(admin, http.MethodPost, revenuePath+"batches/"+balID+"/reconcile/", nil)
	if code != http.StatusOK {
		t.Fatalf("reconcile balanced batch: want 200, got %d (%v)", code, resBal)
	}
	if resBal["balanced"] != true {
		t.Fatalf("expected balanced=true, got %v", resBal)
	}
	b1 := resBal["batch"].(map[string]any)
	if b1["status"] != "Settled" {
		t.Fatalf("expected Settled status, got %v", b1["status"])
	}

	// 3. Reconcile unbalanced batch -> Mismatch with exact diff
	code, resOff := w.Call(admin, http.MethodPost, revenuePath+"batches/"+offID+"/reconcile/", nil)
	if code != http.StatusOK {
		t.Fatalf("reconcile unbalanced batch: want 200, got %d (%v)", code, resOff)
	}
	if resOff["balanced"] != false || resOff["diff"] != float64(2450000) {
		t.Fatalf("expected balanced=false diff=2450000, got %v", resOff)
	}
	b2 := resOff["batch"].(map[string]any)
	if b2["status"] != "Mismatch" {
		t.Fatalf("expected Mismatch status, got %v", b2["status"])
	}

	// 4. Unknown batch -> 404
	if code, _ := w.Call(admin, http.MethodPost, revenuePath+"batches/DOES-NOT-EXIST/reconcile/", nil); code != http.StatusNotFound {
		t.Fatalf("unknown batch reconcile: want 404, got %d", code)
	}
}
