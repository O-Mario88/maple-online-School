package books_test

import (
	"context"
	"net/http"
	"testing"
)

const reportsPath = "/api/v1/command/reports/"

func TestFinancialReportsAuthorizationAndGeneration(t *testing.T) {
	w := world(t)
	school := w.School("Reports Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_financial_reports WHERE by_user_id = $1`, admin)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, reportsPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, reportsPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, reportsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}
	if _, ok := initial["ledger"].(map[string]any); !ok {
		t.Fatalf("expected ledger payload inside reports response, got %v", initial)
	}

	// 2. Invalid kind or format rejected (400)
	if code, _ := w.Call(admin, http.MethodPost, reportsPath, map[string]any{
		"kind":   "Unknown Statement",
		"period": "Jan 1 – Oct 31, 2026 (YTD)",
		"format": "PDF (signed)",
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid kind: want 400, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, reportsPath, map[string]any{
		"kind":   "Profit & Loss",
		"period": "Jan 1 – Oct 31, 2026 (YTD)",
		"format": "DOCX",
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid format: want 400, got %d", code)
	}

	// 3. Generate Profit & Loss and Balance Sheet -> checksum is deterministic against the same ledger
	code, gen1 := w.Call(admin, http.MethodPost, reportsPath, map[string]any{
		"kind":   "Profit & Loss",
		"period": "Jan 1 – Oct 31, 2026 (YTD)",
		"format": "PDF (signed)",
	})
	if code != http.StatusCreated {
		t.Fatalf("generate P&L: want 201, got %d (%v)", code, gen1)
	}
	r1 := gen1["report"].(map[string]any)
	code, gen2 := w.Call(admin, http.MethodPost, reportsPath, map[string]any{
		"kind":   "Balance Sheet",
		"period": "Jan 1 – Oct 31, 2026 (YTD)",
		"format": "Excel (XLSX)",
	})
	if code != http.StatusCreated {
		t.Fatalf("generate Balance Sheet: want 201, got %d (%v)", code, gen2)
	}
	r2 := gen2["report"].(map[string]any)
	if r1["checksum"] == "" || r1["checksum"] != r2["checksum"] {
		t.Fatalf("expected identical non-empty ledger checksum, got %v vs %v", r1["checksum"], r2["checksum"])
	}
	if r1["id"] == r2["id"] {
		t.Fatalf("expected distinct report numbers, got %v", r1["id"])
	}
}
