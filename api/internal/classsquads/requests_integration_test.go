package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

func (v inviteWorld) ask(learner int64, asking bool) (int, map[string]any) {
	return v.w.Call(learner, http.MethodPut, "/api/v1/learner/squads/"+v.slug+"/ask/", map[string]any{"asking": asking})
}

func (v inviteWorld) requests(staff int64) (int, []any) {
	code, body := v.w.Call(staff, http.MethodGet, fmt.Sprintf("/api/v1/class-squads/%d/requests/", v.squadID), nil)
	list, _ := body["requests"].([]any)
	return code, list
}

func (v inviteWorld) decide(staff, request int64, answer, word string) (int, map[string]any) {
	return v.w.Call(staff, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/requests/%d/answer/", v.squadID, request), map[string]any{"answer": answer, "word": word})
}

// first is the one learner asking.
func (v inviteWorld) first() int64 {
	v.t.Helper()
	code, list := v.requests(v.teacher)
	if code != http.StatusOK || len(list) != 1 {
		v.t.Fatalf("the teacher reads %d with %d requests, want one", code, len(list))
	}
	return int64(list[0].(map[string]any)["id"].(float64))
}

// asking is what Discover Squads says of the learner and this squad.
func (v inviteWorld) asking(learner int64) string {
	v.t.Helper()
	_, body := v.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	list, _ := body["discover"].([]any)
	for _, one := range list {
		if q := one.(map[string]any); q["id"] == v.slug {
			return q["asking"].(string)
		}
	}
	v.t.Fatalf("the squad is not in Discover Squads: %v", body)
	return ""
}

func TestALearnerAsksToJoinAndTheTeacherAddsThem(t *testing.T) {
	v := newInviteWorld(t)
	if got := v.asking(v.joel); got != "may" {
		t.Fatalf("before asking = %q, want may", got)
	}
	for range 2 { // pressing twice asks once
		if code, body := v.ask(v.joel, true); code != http.StatusOK || body["asking"] != "asked" {
			t.Fatalf("ask = %d %v", code, body)
		}
	}
	if got := v.asking(v.joel); got != "asked" {
		t.Errorf("after asking = %q, want asked", got)
	}
	v.wantMembers("while the teacher decides", 2)
	if n := v.w.Notes(v.teacher, "squad_request"); n != 1 {
		t.Errorf("the teacher was told %d times, want once", n)
	}
	id := v.first()
	if code, body := v.decide(v.teacher, id, "add", ""); code != http.StatusOK || len(body["requests"].([]any)) != 0 {
		t.Fatalf("add = %d %v", code, body)
	}
	v.wantMembers("once added", 3)
	if got := v.asking(v.joel); got != "no" {
		t.Errorf("a member = %q, want no", got)
	}
	if n := v.w.Notes(v.joel, "study"); n != 1 {
		t.Errorf("the learner was told %d times, want once", n)
	}
	// They asked, so they may leave; and answering again changes nothing.
	if code, body := v.decide(v.teacher, id, "not_now", ""); code != http.StatusConflict {
		t.Errorf("answer twice = %d %v, want 409", code, body)
	}
	if code, body := v.leave(v.joel); code != http.StatusOK {
		t.Errorf("leave = %d %v", code, body)
	}
}

func TestNotNowIsKindAndWaitsADay(t *testing.T) {
	v := newInviteWorld(t)
	v.ask(v.joel, true)
	if code, body := v.decide(v.teacher, v.first(), "not_now", "Finish Ratio first."); code != http.StatusOK {
		t.Fatalf("not now = %d %v", code, body)
	}
	if got := v.asking(v.joel); got != "not_now" {
		t.Errorf("after not now = %q", got)
	}
	if code, _ := v.ask(v.joel, true); code != http.StatusConflict {
		t.Errorf("ask again the same day = %d, want 409", code)
	}
	if _, err := v.w.Pool.Exec(context.Background(), `UPDATE study_squad_join_requests SET answered_at = answered_at - interval '1 day' WHERE learner_id = $1`, v.joel); err != nil {
		t.Fatal(err)
	}
	if got := v.asking(v.joel); got != "may" {
		t.Errorf("the next day = %q, want may", got)
	}
	if code, _ := v.ask(v.joel, true); code != http.StatusOK {
		t.Errorf("ask the next day = %d", code)
	}
}

func TestALearnerTakesTheirRequestBack(t *testing.T) {
	v := newInviteWorld(t)
	v.ask(v.joel, true)
	id := v.first()
	if code, body := v.ask(v.joel, false); code != http.StatusOK || body["asking"] != "may" {
		t.Fatalf("take back = %d %v", code, body)
	}
	if code, _ := v.decide(v.teacher, id, "add", ""); code != http.StatusConflict {
		t.Errorf("add one taken back = %d, want 409", code)
	}
	v.wantMembers("after it was taken back", 2)
	// Asking again the same day doesn't tell the teacher a second time.
	v.ask(v.joel, true)
	if n := v.w.Notes(v.teacher, "squad_request"); n != 1 {
		t.Errorf("the teacher was told %d times, want once", n)
	}
}

func TestWhoMayAskAndWhoMayAnswer(t *testing.T) {
	v := newInviteWorld(t)
	if code, _ := v.ask(v.outsider, true); code != http.StatusNotFound {
		t.Errorf("a learner outside the class asks = %d, want 404", code)
	}
	if code, _ := v.ask(v.amina, true); code != http.StatusConflict {
		t.Errorf("a member asks = %d, want 409", code)
	}
	v.ask(v.joel, true)
	id := v.first()
	other := v.w.Person("teacher", "teacher", v.school)
	for who, person := range map[string]int64{"another teacher": other, "the learner": v.joel} {
		if code, _ := v.requests(person); code != http.StatusNotFound {
			t.Errorf("%s reads the requests = %d, want 404", who, code)
		}
		if code, _ := v.decide(person, id, "add", ""); code != http.StatusNotFound {
			t.Errorf("%s answers = %d, want 404", who, code)
		}
	}
	// The last place goes to somebody else meanwhile: a full squad takes nobody, and says so.
	last := v.w.Person("student", "student", v.school)
	v.w.Enrol(v.class, last)
	if code, body := v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/members/", v.squadID), map[string]any{"learner_ids": []int64{last}}); code != http.StatusOK {
		t.Fatalf("fill the squad = %d %v", code, body)
	}
	if code, _ := v.decide(v.teacher, id, "add", ""); code != http.StatusConflict {
		t.Errorf("add to a full squad = %d, want 409", code)
	}
	v.wantMembers("when full", 3)
	late := v.w.Person("student", "student", v.school)
	v.w.Enrol(v.class, late)
	if got := v.asking(late); got != "no" {
		t.Errorf("a full squad offers %q, want no", got)
	}
	if code, _ := v.ask(late, true); code != http.StatusConflict {
		t.Errorf("ask a full squad = %d, want 409", code)
	}
}

func TestAnInvitationOrAPlaceSettlesTheRequest(t *testing.T) {
	v := newInviteWorld(t)
	v.ask(v.joel, true)
	if code, body := v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/members/", v.squadID), map[string]any{"learner_ids": []int64{v.joel}}); code != http.StatusOK {
		t.Fatalf("place the learner = %d %v", code, body)
	}
	if _, list := v.requests(v.teacher); len(list) != 0 {
		t.Errorf("%d requests wait for a learner who is in", len(list))
	}

	w := newInviteWorld(t)
	w.invite(w.teacher, w.joel)
	if got := w.asking(w.joel); got != "no" {
		t.Errorf("one invited already = %q, want no: the invitation above is the way in", got)
	}
	if code, _ := w.ask(w.joel, true); code != http.StatusConflict {
		t.Errorf("one invited asks = %d, want 409", code)
	}
}
