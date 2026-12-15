package books_test

import (
	"context"
	"net/http"
	"testing"
)

const taxPath = "/api/v1/command/tax/"

func TestTaxAuthorizationEfrisResendAndFiling(t *testing.T) {
	w := world(t)
	school := w.School("Tax Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const testTxn = "TEST-TXN-20261022-901"
	const testFiling = "test-vat-filing-901"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_tax_transactions
			(txn_no, ref_id, txn_date, invoice_no, customer, kind, txn_type, taxable, tax_type, method, notes, efris_status)
		VALUES
			(9001, $1, '2026-10-22', 'INV-TEST-901', 'Test Academy', 'Institution', 'Withholding', 7500000, 'WHT', 'Bank Transfer', 'Test note', 'Failed')
		ON CONFLICT (ref_id) DO UPDATE SET efris_status = 'Failed', efris_receipt = NULL`, testTxn)
	if err != nil {
		t.Fatalf("insert test tax txn: %v", err)
	}
	_, err = w.Pool.Exec(ctx, `
		INSERT INTO maple_tax_filings (filing_id, title, due_date, done, filed_on, sort_order)
		VALUES ($1, 'Test VAT Return', '2026-11-15', FALSE, '', 901)
		ON CONFLICT (filing_id) DO UPDATE SET done = FALSE, filed_on = ''`, testFiling)
	if err != nil {
		t.Fatalf("insert test tax filing: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_tax_transactions WHERE ref_id = $1`, testTxn)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_tax_filings WHERE filing_id = $1`, testFiling)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_tax_audit WHERE entry LIKE '%TEST-TXN-20261022-901%' OR entry LIKE '%Test VAT Return%' OR entry LIKE '%eFRIS sync completed (%'`)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, taxPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, taxPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, taxPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}
	if _, ok := initial["tax_txns"].([]any); !ok {
		t.Fatalf("expected tax_txns array, got %v", initial)
	}

	// 2. Resend failed txn to eFRIS -> Submitted + receipt; second attempt -> 409
	code, resent := w.Call(admin, http.MethodPost, taxPath+"transactions/"+testTxn+"/efris/", nil)
	if code != http.StatusOK {
		t.Fatalf("resend efris: want 200, got %d (%v)", code, resent)
	}
	txnObj := resent["txn"].(map[string]any)
	if txnObj["efris"] != "Submitted" || txnObj["efris_receipt"] == "" {
		t.Fatalf("unexpected resent txn: %v", txnObj)
	}
	if code, _ := w.Call(admin, http.MethodPost, taxPath+"transactions/"+testTxn+"/efris/", nil); code != http.StatusConflict {
		t.Fatalf("duplicate resend efris: want 409, got %d", code)
	}

	// 3. File tax return -> done=true; second attempt -> 409
	code, filed := w.Call(admin, http.MethodPost, taxPath+"filings/"+testFiling+"/file/", nil)
	if code != http.StatusOK {
		t.Fatalf("file return: want 200, got %d (%v)", code, filed)
	}
	filingObj := filed["filing"].(map[string]any)
	if filingObj["done"] != true || filingObj["filed_on"] == "" {
		t.Fatalf("unexpected filed return: %v", filingObj)
	}
	if code, _ := w.Call(admin, http.MethodPost, taxPath+"filings/"+testFiling+"/file/", nil); code != http.StatusConflict {
		t.Fatalf("duplicate file return: want 409, got %d", code)
	}

	// 4. Sync eFRIS -> 200
	code, synced := w.Call(admin, http.MethodPost, taxPath+"efris/sync/", nil)
	if code != http.StatusOK {
		t.Fatalf("sync efris: want 200, got %d (%v)", code, synced)
	}
}
