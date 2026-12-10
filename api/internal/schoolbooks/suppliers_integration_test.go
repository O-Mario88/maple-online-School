package schoolbooks_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Accounts Payable (spec part G §37): suppliers with their contacts and payment terms, bills raised against them
// without the same supplier invoice twice, part and full payments that clear the payable without a second expense,
// each supplier's statement, and the payables ageing.
func TestSuppliersBillsAndPayables(t *testing.T) {
	s := setup(t)
	ctx := context.Background()
	for _, a := range []struct{ code, kind string }{{"5205", "expense"}, {"2001", "liability"}, {"1001", "asset"}, {"1002", "asset"}} {
		if code, res := s.Call(s.head, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main", "is_bank": a.code == "1002"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	for code, role := range map[string]string{"2001": "payable", "1001": "bank"} {
		if _, err := s.Pool.Exec(ctx, `UPDATE fin_accounts SET role = $3 WHERE school_id = $1 AND code = $2`, s.id, code, role); err != nil {
			t.Fatal(err)
		}
	}

	supplier := map[string]any{"name": "Kampala Foods Ltd", "contact": "Sarah Nakato", "phone": "+256 700 111222", "email": "accounts@kfoods.example", "address": "Plot 4, Nakawa", "terms_days": 30}
	code, sup := s.Call(s.registrar, http.MethodPost, s.path("suppliers/"), supplier)
	if code != http.StatusCreated || sup["terms_days"] != float64(30) || sup["balance_minor"] != float64(0) {
		t.Fatalf("register a supplier: %d %v", code, sup)
	}
	sid := testkit.ID(sup)
	if code, _ := s.Call(s.registrar, http.MethodPost, s.path("suppliers/"), map[string]any{"name": "kampala foods ltd"}); code != http.StatusConflict {
		t.Errorf("the same supplier twice: %d", code)
	}
	if code, res := s.Call(s.registrar, http.MethodPatch, s.path("suppliers/"+strconv.FormatInt(sid, 10)+"/"), map[string]any{"name": "Kampala Foods Ltd", "terms_days": 14, "phone": "+256 700 999000"}); code != http.StatusOK || res["terms_days"] != float64(14) || res["contact"] != "Sarah Nakato" {
		t.Errorf("change a supplier's terms: %d %v", code, res)
	}

	billDate := time.Now().AddDate(0, 0, -50)
	code, b := s.Call(s.registrar, http.MethodPost, s.path("bills/"), map[string]any{
		"supplier": sid, "supplier_invoice": "INV-778", "description": "Maize and beans", "account": "5205", "amount_minor": 900_000, "date": billDate.Format("2006-01-02"),
	})
	if code != http.StatusCreated || b["vendor"] != "Kampala Foods Ltd" || b["due"] != billDate.AddDate(0, 0, 14).Format("2006-01-02") || b["balance_minor"] != float64(900_000) {
		t.Fatalf("a supplier's bill takes its name and falls due on its terms: %d %v", code, b)
	}
	if code, res := s.Call(s.registrar, http.MethodPost, s.path("bills/"), map[string]any{
		"supplier": sid, "supplier_invoice": "inv-778", "account": "5205", "amount_minor": 900_000, "date": billDate.Format("2006-01-02"),
	}); code != http.StatusConflict {
		t.Errorf("the same supplier invoice twice: %d %v", code, res)
	}
	id := strconv.FormatInt(testkit.ID(b), 10)
	s.Call(s.head, http.MethodPost, s.path("bills/"+id+"/approve/"), nil)

	code, part := s.Call(s.head, http.MethodPost, s.path("bills/"+id+"/pay/"), map[string]any{"amount_minor": 400_000, "account": "1002"})
	if code != http.StatusOK || part["status"] != "part_paid" || part["paid_minor"] != float64(400_000) || part["balance_minor"] != float64(500_000) {
		t.Fatalf("a part payment: %d %v", code, part)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("bills/"+id+"/pay/"), map[string]any{"amount_minor": 600_000}); code != http.StatusBadRequest {
		t.Errorf("paying more than the bill still owes: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("bills/"+id+"/pay/"), map[string]any{"amount_minor": 100, "account": "5205"}); code != http.StatusBadRequest {
		t.Errorf("paying from an expense account: %d", code)
	}

	code, aging := s.Call(s.head, http.MethodGet, s.path("payables/aging/"), nil)
	if code != http.StatusOK {
		t.Fatalf("ageing: %d %v", code, aging)
	}
	rows := aging["results"].([]any)
	if len(rows) != 1 {
		t.Fatalf("one supplier owed: %v", aging)
	}
	row := rows[0].(map[string]any)
	if row["supplier"] != "Kampala Foods Ltd" || row["days_31_60"] != float64(500_000) || row["total_minor"] != float64(500_000) || aging["total_minor"] != float64(500_000) {
		t.Errorf("the balance 36 days overdue sits in 31-60: %v", row)
	}

	code, paid := s.Call(s.head, http.MethodPost, s.path("bills/"+id+"/pay/"), nil)
	if code != http.StatusOK || paid["status"] != "paid" || paid["balance_minor"] != float64(0) {
		t.Fatalf("paying the rest: %d %v", code, paid)
	}
	var expense, payable, bank1, bank2 int64
	if err := s.Pool.QueryRow(ctx, `SELECT
		COALESCE(sum(e.debit_minor - e.credit_minor) FILTER (WHERE a.code = '5205'), 0),
		COALESCE(sum(e.credit_minor - e.debit_minor) FILTER (WHERE a.code = '2001'), 0),
		COALESCE(sum(e.debit_minor - e.credit_minor) FILTER (WHERE a.code = '1001'), 0),
		COALESCE(sum(e.debit_minor - e.credit_minor) FILTER (WHERE a.code = '1002'), 0)
		FROM fin_entries e JOIN fin_accounts a ON a.id = e.account_id WHERE a.school_id = $1`, s.id).Scan(&expense, &payable, &bank1, &bank2); err != nil {
		t.Fatal(err)
	}
	if expense != 900_000 || payable != 0 || bank1 != -500_000 || bank2 != -400_000 {
		t.Errorf("the expense is booked once and both payments clear the payable: expense %d payable %d banks %d %d", expense, payable, bank1, bank2)
	}

	code, st := s.Call(s.registrar, http.MethodGet, s.path("suppliers/"+strconv.FormatInt(sid, 10)+"/statement/"), nil)
	if code != http.StatusOK {
		t.Fatalf("statement: %d %v", code, st)
	}
	lines := st["lines"].([]any)
	if len(lines) != 3 || st["balance_minor"] != float64(0) {
		t.Fatalf("a bill and two payments: %v", st)
	}
	first, last := lines[0].(map[string]any), lines[2].(map[string]any)
	if first["kind"] != "bill" || first["reference"] != "INV-778" || first["balance_minor"] != float64(900_000) || last["kind"] != "payment" || last["balance_minor"] != float64(0) {
		t.Errorf("the statement runs bill then payments: %v", lines)
	}
	_, list := s.Call(s.registrar, http.MethodGet, s.path("suppliers/"), nil)
	if got := list["results"].([]any); len(got) != 1 || got[0].(map[string]any)["bills"] != float64(1) || got[0].(map[string]any)["phone"] != "+256 700 999000" {
		t.Errorf("the supplier list: %v", list)
	}

	cashier := s.Person("teacher", "class_teacher", s.id)
	s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(cashier, 10)+"/"), map[string]any{"profiles": []any{"auditor"}})
	if code, _ := s.Call(cashier, http.MethodPost, s.path("suppliers/"), map[string]any{"name": "Stationers"}); code != http.StatusForbidden {
		t.Errorf("an auditor doesn't add suppliers: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("suppliers/"), nil); code != http.StatusForbidden {
		t.Errorf("another school doesn't see them: %d", code)
	}
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = $1`, s.id)
	})
}
