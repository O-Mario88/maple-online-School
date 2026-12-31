package classsquads

import (
	"net/http"
	"testing"
	"time"
)

// Acceptance audit A43: a teacher reads every squad's planned sessions in one place, with who has answered each.
func TestATeacherReadsThePlannedSessionsOfTheirSquads(t *testing.T) {
	r := newRoom(t)
	planned := func(who int64) []any {
		t.Helper()
		code, out := r.w.Call(who, http.MethodGet, pathPlanned, nil)
		if code != http.StatusOK {
			t.Fatalf("read the planned sessions = %d %v", code, out)
		}
		return out["sessions"].([]any)
	}
	if n := len(planned(r.teacher)); n != 0 {
		t.Fatalf("before any is planned = %d", n)
	}
	later := r.plan(r.session(time.Now().Add(72*time.Hour), ""))
	soon := r.session(time.Now().Add(48*time.Hour), "")
	soon["title"] = "The nearer one"
	if code, out := r.post(r.teacher, soon, "sessions/"); code != http.StatusOK {
		t.Fatalf("plan the nearer one = %d %v", code, out)
	}
	list := planned(r.teacher)
	if len(list) != 2 {
		t.Fatalf("two are planned, %d are listed", len(list))
	}
	first := list[0].(map[string]any)
	if first["title"] != "The nearer one" || int64(first["squad_id"].(float64)) != r.made {
		t.Errorf("the first is %v of squad %v", first["title"], first["squad_id"])
	}

	// A learner's answer to the session's question is theirs in it; a message that answers nothing is not.
	write := func(learner int64, body map[string]any) {
		t.Helper()
		if code, out := r.w.Call(learner, http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/messages/", body); code != http.StatusCreated {
			t.Fatalf("write in the squad = %d %v", code, out)
		}
	}
	question := ""
	for _, x := range r.sessionsOf(r.amina, "sessions") {
		if s := x.(map[string]any); s["title"] == "The nearer one" {
			question = s["message"].(string)
		}
	}
	write(r.amina, map[string]any{"body": "Maize, because its transport is cheaper.", "reply_to": question})
	write(r.joel, map[string]any{"body": "Good morning everyone."})
	first = planned(r.teacher)[0].(map[string]any)
	if heard := first["heard_from"].([]any); len(heard) != 1 || int64(heard[0].(float64)) != r.amina {
		t.Errorf("heard from %v, want only Amina", heard)
	}

	if n := len(planned(r.amina)); n != 0 {
		t.Errorf("a learner reads %d", n)
	}
	if code, _ := r.does("cancel", later, map[string]any{}); code != http.StatusOK {
		t.Fatalf("cancel = %d", code)
	}
	if n := len(planned(r.teacher)); n != 1 {
		t.Errorf("after one is cancelled = %d", n)
	}
}
