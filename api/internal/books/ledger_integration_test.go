package books_test

import (
	"context"
	"net/http"
	"testing"
)

const accountingPath = "/api/v1/command/accounting/"

func TestGeneralLedgerAuthorizationAndDoubleEntryWorkflow(t *testing.T) {
	w := world(t)
	school := w.School("GL Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	// Seed minimal accounts, one open period, one closed period, and one bank item if absent.
	for i, a := range []struct{ code, name, kind, sub string }{
		{"1100", "Bank – Stanbic (UGX)", "Asset", "Cash & Bank"},
		{"2100", "Accounts Payable", "Liability", "Payables"},
		{"4900", "Other Income (Interest)", "Income", "Other Income"},
		{"6500", "Admin & Operations", "Expense", "Operating"},
		{"6800", "Bank Charges", "Expense", "Operating"},
	} {
		if _, err := w.Pool.Exec(ctx, `
			INSERT INTO maple_gl_accounts (code, name, account_type, sub_type, status, position)
			VALUES ($1, $2, $3, $4, 'Active', $5)
			ON CONFLICT (code) DO NOTHING`, a.code, a.name, a.kind, a.sub, i); err != nil {
			t.Fatalf("seed gl account %s: %v", a.code, err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_gl_periods (name, starts_on, ends_on, status, requested_by, closed_by, position)
		VALUES
			('Test Closed 2098', DATE '2098-01-01', DATE '2098-01-31', 'Closed', 'Grace Nankya', 'Denis Okello', 990),
			('Test Open 2099',   DATE '2099-01-01', DATE '2099-01-31', 'Open',   '',             '',             991)
		ON CONFLICT (name) DO UPDATE SET status = EXCLUDED.status, requested_by = EXCLUDED.requested_by, closed_by = EXCLUDED.closed_by`); err != nil {
		t.Fatalf("seed gl periods: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_gl_entries WHERE created_by_user_id = $1`, admin)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_gl_periods WHERE name IN ('Test Closed 2098', 'Test Open 2099')`)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, accountingPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, accountingPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, accountingPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}

	// 2. Closed period refused, same debit/credit refused
	if code, _ := w.Call(admin, http.MethodPost, accountingPath+"journals/", map[string]any{
		"date":           "2098-01-15",
		"narration":      "Should fail in closed period",
		"debit_account":  "6500",
		"credit_account": "2100",
		"amount_ugx":     1_200_000,
		"post":           true,
	}); code != http.StatusBadRequest {
		t.Fatalf("closed period post: want 400, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, accountingPath+"journals/", map[string]any{
		"date":           "2099-01-15",
		"narration":      "Same account",
		"debit_account":  "6500",
		"credit_account": "6500",
		"amount_ugx":     1_200_000,
		"post":           false,
	}); code != http.StatusBadRequest {
		t.Fatalf("same debit/credit: want 400, got %d", code)
	}

	// 3. Create Draft journal -> Post it -> Reverse it (immutable original + reversing entry)
	code, draftResp := w.Call(admin, http.MethodPost, accountingPath+"journals/", map[string]any{
		"date":           "2099-01-15",
		"narration":      "Accrue audit fees",
		"debit_account":  "6500",
		"credit_account": "2100",
		"amount_ugx":     1_200_000,
		"post":           false,
	})
	if code != http.StatusCreated {
		t.Fatalf("create draft journal: want 201, got %d (%v)", code, draftResp)
	}
	jNo := draftResp["entry"].(map[string]any)["id"].(string)
	if draftResp["entry"].(map[string]any)["status"] != "Draft" {
		t.Fatalf("expected Draft status, got %v", draftResp["entry"])
	}

	code, postResp := w.Call(admin, http.MethodPost, accountingPath+"journals/"+jNo+"/post/", nil)
	if code != http.StatusOK {
		t.Fatalf("post draft journal: want 200, got %d (%v)", code, postResp)
	}
	if postResp["entry"].(map[string]any)["status"] != "Posted" {
		t.Fatalf("expected Posted status")
	}

	// Reverse without reason refused (400), with reason creates reversing journal (201), double reverse refused (409)
	if code, _ := w.Call(admin, http.MethodPost, accountingPath+"journals/"+jNo+"/reverse/", map[string]any{"reason": "  "}); code != http.StatusBadRequest {
		t.Fatalf("reverse without reason: want 400, got %d", code)
	}
	code, revResp := w.Call(admin, http.MethodPost, accountingPath+"journals/"+jNo+"/reverse/", map[string]any{
		"reason": "Posted to wrong cost account",
		"date":   "2099-01-16",
	})
	if code != http.StatusCreated {
		t.Fatalf("reverse journal: want 201, got %d (%v)", code, revResp)
	}
	if revResp["reversal"].(map[string]any)["reverses"] != jNo {
		t.Fatalf("expected reversal.reverses=%s, got %v", jNo, revResp["reversal"])
	}
	if code, _ := w.Call(admin, http.MethodPost, accountingPath+"journals/"+jNo+"/reverse/", map[string]any{"reason": "Again", "date": "2099-01-16"}); code != http.StatusConflict {
		t.Fatalf("double reverse: want 409, got %d", code)
	}

	// 4. Period close workflow: request close -> same person approval refused (400)
	code, reqClose := w.Call(admin, http.MethodPost, accountingPath+"periods/Test%20Open%202099/request-close/", map[string]any{
		"acting_as": "Grace Nankya",
	})
	if code != http.StatusOK {
		t.Fatalf("request close: want 200, got %d (%v)", code, reqClose)
	}
	if reqClose["period"].(map[string]any)["status"] != "Closing" {
		t.Fatalf("expected Closing status, got %v", reqClose["period"])
	}
	if code, _ := w.Call(admin, http.MethodPost, accountingPath+"periods/Test%20Open%202099/approve-close/", map[string]any{
		"acting_as": "Grace Nankya", // same person who requested -> must refuse
	}); code != http.StatusBadRequest {
		t.Fatalf("same-person close approval: want 400, got %d", code)
	}
}
