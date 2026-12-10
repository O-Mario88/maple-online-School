package schoolbooks_test

import (
	"net/http"
	"slices"
	"strconv"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func rightsOf(res map[string]any) []string {
	out := []string{}
	for _, r := range res["rights"].([]any) {
		out = append(out, r.(string))
	}
	return out
}

// Maple's strict finance policy: the Director and Head Teacher read the books but never change them; the Bursar is
// the only operating position; the registrar, deputies and teachers have no finance access at all. Nobody changes
// their own finance positions, the disabled templates grant nothing, and an oversight position can't also be the
// Bursar.
func TestTheStrictFinancePolicy(t *testing.T) {
	s := setup(t)
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"5205", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	draft := func(user int64) (int, string) {
		lines := []any{map[string]any{"account": "5205", "debit_minor": 1000, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 1000}}
		code, e := s.Call(user, http.MethodPost, s.path("entries/"), map[string]any{"date": "2026-11-20", "description": "Rent", "lines": lines})
		return code, strconv.FormatInt(testkit.ID(e), 10)
	}
	post := func(user int64, id string) int {
		code, _ := s.Call(user, http.MethodPost, s.path("entries/"+id+"/post/"), nil)
		return code
	}
	user := func(id int64) string { return s.path("access/staff/" + strconv.FormatInt(id, 10) + "/") }

	for name, who := range map[string]int64{"the registrar": s.registrar, "a teacher": s.teacher} {
		_, me := s.Call(who, http.MethodGet, s.path("access/me/"), nil)
		if len(rightsOf(me)) != 0 {
			t.Errorf("%s has no finance rights: %v", name, me)
		}
		if code, _ := s.Call(who, http.MethodGet, s.path("entries/"), nil); code != http.StatusForbidden {
			t.Errorf("%s doesn't see the books: %d", name, code)
		}
		if code, _ := s.Call(who, http.MethodGet, s.path("reports/trial-balance/?format=csv"), nil); code != http.StatusForbidden {
			t.Errorf("%s doesn't export them: %d", name, code)
		}
	}
	deputy := s.Person("teacher", "deputy", s.id)
	if code, _ := s.Call(deputy, http.MethodGet, s.path("accounts/"), nil); code != http.StatusForbidden {
		t.Errorf("the deputy doesn't see the books: %d", code)
	}

	_, me := s.Call(s.head, http.MethodGet, s.path("access/me/"), nil)
	if got := rightsOf(me); !slices.Equal(got, []string{"view", "approve", "export", "policies"}) {
		t.Errorf("the head teacher reads, authorizes, exports and decides who keeps the books: %v", got)
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path("entries/"), nil); code != http.StatusOK {
		t.Errorf("the head teacher reads the books: %d", code)
	}
	if code, _ := draft(s.head); code != http.StatusForbidden {
		t.Errorf("the head teacher writes nothing: %d", code)
	}
	code, id := draft(s.bursar)
	if code != http.StatusCreated {
		t.Fatalf("the bursar writes an entry: %d", code)
	}
	if got := post(s.head, id); got != http.StatusForbidden {
		t.Errorf("the head teacher doesn't post: %d", got)
	}
	if got := post(s.bursar, id); got != http.StatusOK {
		t.Errorf("the bursar posts: %d", got)
	}

	code, team := s.Call(s.head, http.MethodGet, s.path("access/"), nil)
	if code != http.StatusOK || len(team["profiles"].([]any)) != 4 || len(team["staff"].([]any)) != 1 {
		t.Fatalf("four finance positions and one bursar: %d %v", code, team)
	}
	if code, _ := s.Call(s.bursar, http.MethodGet, s.path("access/"), nil); code != http.StatusForbidden {
		t.Errorf("the bursar doesn't manage finance positions: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodPut, user(s.teacher), map[string]any{"profiles": []any{"bursar"}}); code != http.StatusForbidden {
		t.Errorf("the bursar can't make anyone else bursar: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPut, user(s.head), map[string]any{"profiles": []any{"director"}}); code != http.StatusForbidden {
		t.Errorf("the head teacher can't change their own positions: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPut, user(s.teacher), map[string]any{"profiles": []any{"accounts_clerk"}}); code != http.StatusBadRequest {
		t.Errorf("a disabled template isn't given: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPut, user(s.outsider), map[string]any{"profiles": []any{"bursar"}}); code != http.StatusBadRequest {
		t.Errorf("only the school's own staff: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPut, user(s.teacher), map[string]any{"profiles": []any{"director", "bursar"}}); code != http.StatusConflict {
		t.Errorf("the director can't also be the bursar: %d", code)
	}

	director := s.Person("teacher", "class_teacher", s.id)
	if code, res := s.Call(s.head, http.MethodPut, user(director), map[string]any{"profiles": []any{"director"}}); code != http.StatusOK {
		t.Fatalf("the head teacher records the school's director: %d %v", code, res)
	}
	if code, _ := s.Call(director, http.MethodGet, s.path("reports/trial-balance/?format=csv"), nil); code != http.StatusOK {
		t.Errorf("the director reads and exports the reports: %d", code)
	}
	if code, _ := draft(director); code != http.StatusForbidden {
		t.Errorf("the director writes nothing: %d", code)
	}
	if code, _ := s.Call(director, http.MethodPut, s.path("settings/"), map[string]any{"approval_threshold_minor": 1000}); code != http.StatusOK {
		t.Errorf("the director sets the approval threshold: %d", code)
	}

	if code, _ := s.Call(s.head, http.MethodPut, user(s.bursar), map[string]any{"profiles": []any{}}); code != http.StatusOK {
		t.Errorf("the bursar's position is taken away: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodGet, s.path("entries/"), nil); code != http.StatusForbidden {
		t.Errorf("the former bursar loses access at once: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("access/me/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head has no rights here: %d", code)
	}
	_, denied := s.Call(s.head, http.MethodGet, s.path("audit/?action=access_denied"), nil)
	if rows := denied["results"].([]any); len(rows) < 5 {
		t.Errorf("refused attempts are kept on the audit trail: %v", denied)
	}
}
