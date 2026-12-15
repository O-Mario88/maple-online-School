package books_test

import (
	"context"
	"net/http"
	"testing"
)

const settlementsPath = "/api/v1/command/settlements/"

func TestSettlementsAuthorizationMatchResolveEscalateAndSync(t *testing.T) {
	w := world(t)
	school := w.School("Settlement Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const batchPending = "TEST-SET-PEND-01"
	const batchDiff = "TEST-SET-DIFF-02"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_settlement_config
			(id, expected_total, deposits_total, reconciled_total, unreconciled_total, provider_fees_total, refunds_total, batches_total, exceptions_total, auto_matched, matched_pct, recon_parts, bank_accounts)
		VALUES
			(1, 50000000, 40000000, 35000000, 15000000, 1000000, 500000, 2, 2, 100, 97.1, '[]'::jsonb, '["Stanbic – Main (UGX)"]'::jsonb)
		ON CONFLICT (id) DO NOTHING`)
	if err != nil {
		t.Fatalf("seed settlement config: %v", err)
	}
	_, err = w.Pool.Exec(ctx, `
		INSERT INTO maple_settlement_batches (batch_id, sort_order, provider, period, transactions, gross, fees, refunds, deposit, resolved, escalated)
		VALUES
			($1, 901, 'Airtel Money', 'Oct 28 – Oct 31', 41, 10000000, 150000, 50000, NULL, false, false),
			($2, 902, 'MTN MoMo', 'Oct 21 – Oct 27', 120, 20000000, 500000, 500000, 18000000, false, false)
		ON CONFLICT (batch_id) DO UPDATE SET deposit = EXCLUDED.deposit, resolved = false, escalated = false`,
		batchPending, batchDiff)
	if err != nil {
		t.Fatalf("seed settlement batches: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_settlement_batches WHERE batch_id IN ($1, $2)`, batchPending, batchDiff)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_settlement_activity WHERE entry LIKE '%TEST-SET-%'`)
	})

	if code, _ := w.Call(0, http.MethodGet, settlementsPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, settlementsPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, body := w.Call(admin, http.MethodGet, settlementsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d %v", code, body)
	}

	// Match pending batch exactly (expected = 10,000,000 - 150,000 - 50,000 = 9,800,000)
	code, body = w.Call(admin, http.MethodPost, settlementsPath+"batches/"+batchPending+"/match/", map[string]any{
		"deposit":      9800000,
		"bank_account": "Stanbic – Main (UGX)",
	})
	if code != http.StatusOK || body["status"] != "Reconciled" {
		t.Fatalf("match exact: want 200 Reconciled, got %d %v", code, body)
	}

	// Cannot escalate a reconciled batch with zero variance
	if code, _ := w.Call(admin, http.MethodPost, settlementsPath+"batches/"+batchPending+"/escalate/", nil); code != http.StatusBadRequest {
		t.Fatalf("escalate reconciled: want 400, got %d", code)
	}

	// Escalate batch with variance
	if code, body := w.Call(admin, http.MethodPost, settlementsPath+"batches/"+batchDiff+"/escalate/", nil); code != http.StatusOK {
		t.Fatalf("escalate diff batch: want 200, got %d %v", code, body)
	}

	// Resolve requires note
	if code, _ := w.Call(admin, http.MethodPost, settlementsPath+"batches/"+batchDiff+"/resolve/", map[string]any{"note": ""}); code != http.StatusBadRequest {
		t.Fatalf("resolve empty note: want 400, got %d", code)
	}
	code, body = w.Call(admin, http.MethodPost, settlementsPath+"batches/"+batchDiff+"/resolve/", map[string]any{"note": "MTN late fee deducted at source"})
	if code != http.StatusOK || body["journal_note"] == "" {
		t.Fatalf("resolve diff batch: want 200 with journal_note, got %d %v", code, body)
	}

	// Sync providers
	code, body = w.Call(admin, http.MethodPost, settlementsPath+"sync/", nil)
	if code != http.StatusOK {
		t.Fatalf("sync settlements: want 200, got %d %v", code, body)
	}
}
