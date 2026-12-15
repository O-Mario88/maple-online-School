package schoolbooks_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A school closes a financial period once it has ended and its drafts are posted; nothing can then be posted on a day
// inside it, by any module, until the head teacher reopens it with a reason. Every close and reopen is kept.
func TestFinancialPeriodsCloseAndLock(t *testing.T) {
	s := setup(t)
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_period_log WHERE period_id IN (SELECT id FROM fin_periods WHERE school_id = $1)`, s.id)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_periods WHERE school_id = $1`, s.id)
	})
	deputy := s.Person("teacher", "deputy", s.id)
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"5205", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	entry := func(date string) string {
		t.Helper()
		lines := []any{map[string]any{"account": "5205", "debit_minor": 1000, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 1000}}
		code, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": date, "description": "Rent", "lines": lines})
		if code != http.StatusCreated {
			t.Fatalf("draft on %s: %d %v", date, code, e)
		}
		return strconv.FormatInt(testkit.ID(e), 10)
	}
	post := func(id string) (int, map[string]any) {
		return s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/post/"), nil)
	}

	code, p := s.Call(s.bursar, http.MethodPost, s.path("periods/"), map[string]any{"name": "October 2026", "start": "2026-10-01", "end": "2026-10-31"})
	if code != http.StatusCreated || p["status"] != "open" || p["name"] != "October 2026" {
		t.Fatalf("the registrar sets up a period: %d %v", code, p)
	}
	id := strconv.FormatInt(testkit.ID(p), 10)
	for _, bad := range []map[string]any{
		{"name": "", "start": "2026-10-01", "end": "2026-10-31"},
		{"name": "Backwards", "start": "2026-10-31", "end": "2026-10-01"},
		{"name": "Bad day", "start": "2026-10-01", "end": "2026-10-32"},
	} {
		if code, _ := s.Call(s.bursar, http.MethodPost, s.path("periods/"), bad); code != http.StatusBadRequest {
			t.Errorf("a period that can't be kept %v: %d", bad, code)
		}
	}
	future := time.Now().AddDate(0, 1, 0).Format("2006-01-02")
	_, open := s.Call(s.bursar, http.MethodPost, s.path("periods/"), map[string]any{"name": "Running", "start": "2026-01-01", "end": future})
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("periods/"+strconv.FormatInt(testkit.ID(open), 10)+"/close/"), nil); code != http.StatusConflict {
		t.Errorf("a period that hasn't ended can't be closed: %d %v", code, res)
	}

	draft := entry("2026-10-20")
	code, got := s.Call(s.head, http.MethodGet, s.path("periods/"+id+"/"), nil)
	if code != http.StatusOK || got["drafts"] != float64(1) || got["ready"] != false {
		t.Fatalf("the closing checklist counts the draft dated inside: %d %v", code, got)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/close/"), nil); code != http.StatusConflict {
		t.Errorf("a period with drafts dated inside can't be closed: %d %v", code, res)
	}
	if code, res := post(draft); code != http.StatusOK {
		t.Fatalf("post the draft: %d %v", code, res)
	}
	for name, who := range map[string]int64{"the deputy": deputy, "the head teacher": s.head} {
		if code, _ := s.Call(who, http.MethodPost, s.path("periods/"+id+"/close/"), nil); code != http.StatusForbidden {
			t.Errorf("%s doesn't close a period: %d", name, code)
		}
	}
	code, p = s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/close/"), nil)
	if code != http.StatusOK || p["status"] != "closed" || p["closed_by"] == "" {
		t.Fatalf("the bursar closes it: %d %v", code, p)
	}

	late := entry("2026-10-25")
	if code, res := post(late); code != http.StatusConflict || res["code"] != "period_closed" {
		t.Errorf("nothing is posted on a day inside a closed period: %d %v", code, res)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+draft+"/reverse/"), map[string]any{"date": "2026-10-28", "reason": "Wrong account"}); code != http.StatusConflict || res["code"] != "period_closed" {
		t.Errorf("a reversal dated inside a closed period is refused: %d %v", code, res)
	}
	if code, res := post(entry("2026-11-02")); code != http.StatusOK {
		t.Errorf("a day after the period posts: %d %v", code, res)
	}
	if _, err := s.Pool.Exec(context.Background(), `INSERT INTO fin_journals (school_id, kind, reference, memo, created_at) VALUES ($1, 'adjustment', 'X', 'X', '2026-10-15 09:00+03')`, s.id); err == nil {
		t.Error("the database itself refuses a journal dated inside a closed period")
	}

	if code, _ := s.Call(s.head, http.MethodPost, s.path("periods/"+id+"/reopen/"), map[string]any{"reason": "Audit adjustment"}); code != http.StatusForbidden {
		t.Errorf("the head teacher doesn't reopen a period: %d", code)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/reopen/"), map[string]any{"reason": "Audit adjustment"}); code != http.StatusConflict {
		t.Errorf("the bursar reopens it only once it is authorized: %d %v", code, res)
	}
	pid, _ := strconv.ParseInt(id, 10, 64)
	if code, res := s.Call(s.head, http.MethodPost, s.path("authorizations/"), map[string]any{"object": "period", "id": pid, "note": "The auditor's adjustment for October"}); code != http.StatusCreated {
		t.Fatalf("the head teacher authorizes reopening: %d %v", code, res)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/reopen/"), map[string]any{"reason": "no"}); code != http.StatusBadRequest {
		t.Errorf("reopening needs a reason: %d", code)
	}
	code, p = s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/reopen/"), map[string]any{"reason": "Audit adjustment"})
	if code != http.StatusOK || p["status"] != "open" {
		t.Fatalf("the bursar reopens it: %d %v", code, p)
	}
	if code, res := post(late); code != http.StatusOK {
		t.Errorf("once reopened, the day posts again: %d %v", code, res)
	}
	_, got = s.Call(s.bursar, http.MethodGet, s.path("periods/"+id+"/"), nil)
	history, _ := got["history"].([]any)
	if len(history) != 2 || history[0].(map[string]any)["action"] != "reopened" || history[0].(map[string]any)["reason"] != "Audit adjustment" || history[1].(map[string]any)["action"] != "closed" {
		t.Errorf("every close and reopen is kept, newest first: %v", got)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/close/"), nil); code != http.StatusOK {
		t.Fatalf("close it again: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("periods/"+id+"/reopen/"), map[string]any{"reason": "Another adjustment"}); code != http.StatusConflict {
		t.Errorf("an authorization reopens a period once: %d", code)
	}
	_, list := s.Call(s.head, http.MethodGet, s.path("periods/"), nil)
	if rows, _ := list["results"].([]any); len(rows) != 2 {
		t.Errorf("the school's periods: %v", list)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("periods/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the periods: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("periods/"+id+"/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head doesn't see them: %d", code)
	}
}
