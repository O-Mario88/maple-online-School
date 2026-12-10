package schoolbooks_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Expenses and other income (spec part H §39–40): an expense keeps its category, payee, department, campus, paying
// account and receipt; under the school's approval threshold it is posted by finance staff allowed to post, at or above
// it only once someone other than its writer has approved it (approval records the authorization; posting is apart), and it may be sent back with a reason; a monthly expense
// repeats. Other income (donations, grants, rentals, sales) is credited only to an income account, so loans, transfers
// and deposits never pass as income, and restricted funds are told apart.
func TestExpensesAndOtherIncome(t *testing.T) {
	s := setup(t)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = $1`, s.id)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_settings WHERE school_id = $1`, s.id)
	})
	for _, a := range []struct {
		code, kind string
		bank       bool
	}{{"5205", "expense", false}, {"1001", "asset", true}, {"4300", "income", false}, {"2100", "liability", false}} {
		if code, res := s.Call(s.head, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": "Acc " + a.code, "type": a.kind, "sub": "Main", "is_bank": a.bank}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	s.Call(s.head, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": 1_000_000})
	balance := func(code string) int64 {
		t.Helper()
		var b int64
		if err := s.Pool.QueryRow(ctx, `SELECT COALESCE(sum(e.debit_minor - e.credit_minor), 0) FROM fin_entries e JOIN fin_accounts a ON a.id = e.account_id
			WHERE a.school_id = $1 AND a.code = $2`, s.id, code).Scan(&b); err != nil {
			t.Fatal(err)
		}
		return b
	}
	expense := func(amount int64, extra map[string]any) map[string]any {
		t.Helper()
		in := map[string]any{"date": "2026-11-25", "account": "5205", "description": "Gas refill", "amount_minor": amount, "method": "cash",
			"paid_from": "1001", "payee": "Joseph Okello", "department": "Kitchen", "campus": "Main"}
		for k, v := range extra {
			in[k] = v
		}
		code, res := s.Call(s.registrar, http.MethodPost, s.path("expenses/"), in)
		if code != http.StatusCreated {
			t.Fatalf("record an expense: %d %v", code, res)
		}
		return res
	}

	small := expense(200_000, nil)
	if small["number"] != "E-0001" || small["status"] != "pending" || small["department"] != "Kitchen" || small["needs_approval"] != false {
		t.Errorf("an expense waits to be posted: %v", small)
	}
	sid := strconv.FormatInt(testkit.ID(small), 10)
	if code, res := s.Call(s.head, http.MethodPost, s.path("expenses/"+sid+"/post/"), nil); code != http.StatusOK || res["status"] != "posted" {
		t.Fatalf("post an expense under the threshold: %d %v", code, res)
	}
	if balance("5205") != 200_000 || balance("1001") != -200_000 {
		t.Errorf("posting books the expense against the paying account: %d %d", balance("5205"), balance("1001"))
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("expenses/"+sid+"/post/"), nil); code != http.StatusConflict {
		t.Errorf("posting twice: %d", code)
	}

	big := expense(1_500_000, map[string]any{"repeat": "monthly"})
	bid := strconv.FormatInt(testkit.ID(big), 10)
	if big["needs_approval"] != true {
		t.Errorf("an expense at the threshold needs approval: %v", big)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("expenses/"+bid+"/post/"), nil); code != http.StatusConflict {
		t.Errorf("posting it unapproved: %d", code)
	}
	if code, _ := s.Call(s.registrar, http.MethodPost, s.path("expenses/"+bid+"/approve/"), nil); code != http.StatusForbidden {
		t.Errorf("its writer approving it: %d", code)
	}
	if code, res := s.Call(s.head, http.MethodPost, s.path("expenses/"+bid+"/approve/"), nil); code != http.StatusOK || res["status"] != "approved" || res["approved_by"] == "" {
		t.Fatalf("approving it records the authorization without posting: %d %v", code, res)
	}
	if balance("5205") != 200_000 {
		t.Errorf("approval alone books nothing: %d", balance("5205"))
	}
	if code, res := s.Call(s.registrar, http.MethodPost, s.path("expenses/"+bid+"/post/"), nil); code != http.StatusOK || res["status"] != "posted" {
		t.Fatalf("posting the approved expense: %d %v", code, res)
	}
	if balance("5205") != 1_700_000 {
		t.Errorf("the approved expense is booked: %d", balance("5205"))
	}
	code, next := s.Call(s.registrar, http.MethodPost, s.path("expenses/"+bid+"/repeat/"), nil)
	if code != http.StatusCreated || next["date"] != "2026-12-25" || next["status"] != "pending" || next["amount_minor"] != float64(1_500_000) || next["number"] != "E-0003" {
		t.Errorf("a monthly expense repeats a month on: %d %v", code, next)
	}
	if code, _ := s.Call(s.registrar, http.MethodPost, s.path("expenses/"+sid+"/repeat/"), nil); code != http.StatusBadRequest {
		t.Errorf("a one-off expense doesn't repeat: %d", code)
	}

	sent := expense(1_200_000, nil)
	rid := strconv.FormatInt(testkit.ID(sent), 10)
	if code, res := s.Call(s.head, http.MethodPost, s.path("expenses/"+rid+"/reject/"), map[string]any{"reason": "No quotation attached"}); code != http.StatusOK || res["status"] != "rejected" || res["rejection"] != "No quotation attached" {
		t.Errorf("send it back with a reason: %d %v", code, res)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("expenses/"+rid+"/approve/"), nil); code != http.StatusConflict {
		t.Errorf("approving a sent-back expense: %d", code)
	}

	for name, bad := range map[string]map[string]any{
		"charged to an income account": {"account": "4300"},
		"paid from an expense account": {"paid_from": "5205"},
		"an unknown method":            {"method": "barter"},
	} {
		in := map[string]any{"date": "2026-11-25", "account": "5205", "amount_minor": 1000, "method": "cash", "paid_from": "1001", "payee": "X"}
		for k, v := range bad {
			in[k] = v
		}
		if code, _ := s.Call(s.registrar, http.MethodPost, s.path("expenses/"), in); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}

	receipts := s.path("expenses/" + sid + "/receipt/")
	png := []byte("\x89PNG\r\n\x1a\n" + strings.Repeat("\x00", 32))
	if code, body := upload(t, s, s.registrar, receipts, "gas.png", png); code != http.StatusCreated {
		t.Fatalf("attach the receipt: %d %s", code, body)
	}
	pair, err := s.Tokens.IssuePair(s.head)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodGet, receipts, nil)
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	rec := httptest.NewRecorder()
	s.Router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" || rec.Body.Len() != len(png) {
		t.Errorf("open the receipt: %d %s", rec.Code, rec.Header().Get("Content-Type"))
	}
	_, list := s.Call(s.head, http.MethodGet, s.path("expenses/"), nil)
	rows := list["results"].([]any)
	if len(rows) != 4 || rows[len(rows)-1].(map[string]any)["receipt"] != "gas.png" {
		t.Errorf("the expenses, newest first, with the receipt named: %v", list)
	}

	code, gift := s.Call(s.registrar, http.MethodPost, s.path("income/"), map[string]any{
		"date": "2026-11-20", "account": "4300", "source": "donation", "payer": "Rotary Club of Kampala", "description": "Library books fund",
		"amount_minor": 3_000_000, "into": "1001", "reference": "RC-12", "restricted": true,
	})
	if code != http.StatusCreated || gift["number"] != "I-0001" || gift["restricted"] != true {
		t.Fatalf("record a donation: %d %v", code, gift)
	}
	if balance("4300") != -3_000_000 || balance("1001") != -1_700_000+3_000_000 {
		t.Errorf("the donation is credited to income and banked: %d %d", balance("4300"), balance("1001"))
	}
	s.Call(s.registrar, http.MethodPost, s.path("income/"), map[string]any{"date": "2026-11-21", "account": "4300", "source": "facility_rental", "payer": "Church", "amount_minor": 500_000, "into": "1001"})
	for name, bad := range map[string]map[string]any{
		"a loan as income":         {"source": "loan"},
		"credited to a liability":  {"account": "2100"},
		"received into an expense": {"into": "5205"},
	} {
		in := map[string]any{"date": "2026-11-21", "account": "4300", "source": "grant", "payer": "X", "amount_minor": 1000, "into": "1001"}
		for k, v := range bad {
			in[k] = v
		}
		if code, _ := s.Call(s.registrar, http.MethodPost, s.path("income/"), in); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	_, inc := s.Call(s.head, http.MethodGet, s.path("income/"), nil)
	if inc["restricted_minor"] != float64(3_000_000) || inc["unrestricted_minor"] != float64(500_000) || len(inc["results"].([]any)) != 2 {
		t.Errorf("income told apart by restriction: %v", inc)
	}

	auditor := s.Person("teacher", "class_teacher", s.id)
	s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(auditor, 10)+"/"), map[string]any{"profiles": []any{"auditor"}})
	if code, _ := s.Call(auditor, http.MethodPost, s.path("expenses/"), map[string]any{"date": "2026-11-25", "account": "5205", "amount_minor": 1000, "method": "cash", "paid_from": "1001", "payee": "X"}); code != http.StatusForbidden {
		t.Errorf("an auditor doesn't record expenses: %d", code)
	}
	if code, _ := s.Call(auditor, http.MethodGet, s.path("expenses/"), nil); code != http.StatusOK {
		t.Errorf("an auditor reads them: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("income/"), nil); code != http.StatusForbidden {
		t.Errorf("another school doesn't: %d", code)
	}
}
