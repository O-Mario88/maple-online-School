package schoolbooks_test

import (
	"context"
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

// A school's finance rights follow its school roles until it sets up a finance team. From then on only the
// permission profiles given to its staff grant rights; the head teacher keeps sight of the books and of who may do
// what, but posts only with a profile that allows it. A school may change what each profile allows.
func TestFinancePermissionProfiles(t *testing.T) {
	s := setup(t)
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = $1`, s.id)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM fin_profile_rights WHERE school_id = $1`, s.id)
	})
	bursar := s.teacher
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"5205", "expense"}} {
		if code, res := s.Call(s.head, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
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

	_, me := s.Call(s.registrar, http.MethodGet, s.path("access/me/"), nil)
	if me["team"] != false || !slices.Contains(rightsOf(me), "post") || slices.Contains(rightsOf(me), "policies") {
		t.Errorf("before a team is set up the registrar keeps the books but doesn't manage access: %v", me)
	}
	if _, id := draft(s.registrar); post(s.registrar, id) != http.StatusOK {
		t.Error("before a team is set up the registrar posts")
	}
	if code, _ := s.Call(s.registrar, http.MethodGet, s.path("access/"), nil); code != http.StatusForbidden {
		t.Errorf("only those who manage access see the team: %d", code)
	}
	code, team := s.Call(s.head, http.MethodGet, s.path("access/"), nil)
	if code != http.StatusOK || len(team["profiles"].([]any)) != 7 {
		t.Fatalf("the head teacher sees the seven profiles: %d %v", code, team)
	}

	for _, bad := range []map[string]any{{"profiles": []any{"wizard"}}, {"profiles": "bursar"}} {
		if code, _ := s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(bursar, 10)+"/"), bad); code != http.StatusBadRequest {
			t.Errorf("an unknown profile %v: %d", bad, code)
		}
	}
	if code, _ := s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(s.outsider, 10)+"/"), map[string]any{"profiles": []any{"bursar"}}); code != http.StatusBadRequest {
		t.Errorf("only the school's own staff are given a profile: %d", code)
	}
	if code, res := s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(bursar, 10)+"/"), map[string]any{"profiles": []any{"bursar"}}); code != http.StatusOK {
		t.Fatalf("the head teacher makes a teacher the bursar: %d %v", code, res)
	}

	_, me = s.Call(bursar, http.MethodGet, s.path("access/me/"), nil)
	if me["team"] != true || !slices.Contains(rightsOf(me), "create") || slices.Contains(rightsOf(me), "post") {
		t.Errorf("the bursar creates but doesn't post: %v", me)
	}
	code, id := draft(bursar)
	if code != http.StatusCreated {
		t.Fatalf("the bursar writes an entry: %d", code)
	}
	if got := post(bursar, id); got != http.StatusForbidden {
		t.Errorf("the bursar can't post it: %d", got)
	}
	if code, _ := s.Call(s.registrar, http.MethodGet, s.path("entries/"), nil); code != http.StatusForbidden {
		t.Errorf("once a team is set up the registrar without a profile doesn't see the books: %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path("entries/"), nil); code != http.StatusOK {
		t.Errorf("the head teacher still sees the books: %d", code)
	}
	if got := post(s.head, id); got != http.StatusForbidden {
		t.Errorf("the head teacher doesn't post without a profile that allows it: %d", got)
	}
	if code, _ := s.Call(bursar, http.MethodPut, s.path("access/profiles/bursar/"), map[string]any{"rights": []any{"view", "post"}}); code != http.StatusForbidden {
		t.Errorf("the bursar can't change what profiles allow: %d", code)
	}

	if code, _ := s.Call(s.head, http.MethodPut, s.path("access/profiles/bursar/"), map[string]any{"rights": []any{"view", "fly"}}); code != http.StatusBadRequest {
		t.Errorf("an unknown right: %d", code)
	}
	code, p := s.Call(s.head, http.MethodPut, s.path("access/profiles/bursar/"), map[string]any{"rights": []any{"view", "create", "edit", "post"}})
	if code != http.StatusOK || p["custom"] != true {
		t.Fatalf("the school lets its bursar post: %d %v", code, p)
	}
	if got := post(bursar, id); got != http.StatusOK {
		t.Errorf("now the bursar posts: %d", got)
	}

	auditor := s.Person("teacher", "class_teacher", s.id)
	s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(auditor, 10)+"/"), map[string]any{"profiles": []any{"auditor"}})
	if code, _ := s.Call(auditor, http.MethodGet, s.path("entries/"), nil); code != http.StatusOK {
		t.Errorf("the auditor reads the journals: %d", code)
	}
	if code, _ := draft(auditor); code != http.StatusForbidden {
		t.Errorf("the auditor writes nothing: %d", code)
	}
	code, team = s.Call(s.head, http.MethodGet, s.path("access/"), nil)
	if code != http.StatusOK || len(team["staff"].([]any)) != 2 {
		t.Errorf("the team lists the bursar and the auditor: %d %v", code, team)
	}
	if code, _ := s.Call(s.head, http.MethodPut, s.path("access/staff/"+strconv.FormatInt(auditor, 10)+"/"), map[string]any{"profiles": []any{}}); code != http.StatusOK {
		t.Errorf("a profile is taken away: %d", code)
	}
	if code, _ := s.Call(auditor, http.MethodGet, s.path("entries/"), nil); code != http.StatusForbidden {
		t.Errorf("without a profile the former auditor sees nothing: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("access/me/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head has no rights here: %d", code)
	}
}
