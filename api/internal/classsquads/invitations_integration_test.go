package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// inviteWorld is the making world with a squad of three places, Amina and a classmate in two of them.
type inviteWorld struct {
	makingWorld
	squadID int64
	slug    string
}

func newInviteWorld(t *testing.T) inviteWorld {
	t.Helper()
	m := newMakingWorld(t)
	mary := m.w.Person("student", "student", m.school)
	m.w.Enrol(m.class, mary)
	body := m.wanted("Suppliers", m.amina, mary)
	body["max_members"] = 3
	code, made := m.make(m.teacher, body)
	if code != http.StatusCreated {
		t.Fatalf("make the squad = %d %v", code, made)
	}
	return inviteWorld{makingWorld: m, squadID: int64(made["id"].(float64)), slug: made["slug"].(string)}
}

func (v inviteWorld) invite(staff int64, learners ...int64) (int, map[string]any) {
	return v.w.Call(staff, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/invitations/", v.squadID), map[string]any{
		"learner_ids": learners, "purpose": "Compare two suppliers together.", "alternative": "Work through the exercise on your own.", "respond_by": ""})
}

func (v inviteWorld) asked(learner int64) []any {
	v.t.Helper()
	code, body := v.w.Call(learner, http.MethodGet, pathInvited, nil)
	if code != http.StatusOK {
		v.t.Fatalf("a learner's invitations = %d %v", code, body)
	}
	return body["invitations"].([]any)
}

func (v inviteWorld) id(learner int64) int64 {
	v.t.Helper()
	var id int64
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT max(id) FROM study_squad_invitations WHERE squad_id = $1 AND learner_id = $2`, v.squadID, learner).Scan(&id); err != nil {
		v.t.Fatal(err)
	}
	return id
}

func (v inviteWorld) answer(learner int64, id int64, answer string) (int, map[string]any) {
	return v.w.Call(learner, http.MethodPost, fmt.Sprintf("%s%d/", pathInvited, id), map[string]any{"answer": answer})
}

func (v inviteWorld) leave(learner int64) (int, map[string]any) {
	return v.w.Call(learner, http.MethodPost, "/api/v1/learner/squads/"+v.slug+"/leave/", nil)
}

func (v inviteWorld) wantMembers(when string, want int) {
	v.t.Helper()
	var n int
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM study_squad_standing_members WHERE squad_id = $1`, v.squadID).Scan(&n); err != nil {
		v.t.Fatal(err)
	}
	if n != want {
		v.t.Errorf("%s the squad holds %d learners, want %d", when, n, want)
	}
}

// Audit S02: "Suggest, accept, decline and rejoin. A decline has no penalty. Repeated acceptance creates one membership."
func TestALearnerSaysYesOrNoToAStudySquad(t *testing.T) {
	v := newInviteWorld(t)
	if code, body := v.invite(v.teacher, v.joel, v.joel, v.amina); code != http.StatusOK || len(body["invitations"].([]any)) != 1 {
		t.Fatalf("invite Joel, and Amina who is in it = %d %v", code, body)
	}
	v.wantMembers("invited only,", 2)
	if n := v.w.Notes(v.joel, "study"); n != 1 {
		t.Errorf("Joel was told %d times, want once", n)
	}
	if code, _ := v.invite(v.teacher, v.joel); code != http.StatusOK || v.w.Notes(v.joel, "study") != 1 {
		t.Errorf("inviting again while one waits = %d, and tells him again", code)
	}
	got := v.asked(v.joel)
	if len(got) != 1 {
		t.Fatalf("Joel reads %v", got)
	}
	one := got[0].(map[string]any)
	if one["alternative"] != "Work through the exercise on your own." || one["topic"] != "Profit and loss" || len(one["outcomes"].([]any)) != 2 || one["full"] != false {
		t.Errorf("the invitation = %v", one)
	}
	if len(v.asked(v.ruth)) != 0 {
		t.Error("Ruth reads an invitation that is Joel's")
	}

	id := v.id(v.joel)
	if code, _ := v.answer(v.ruth, id, "accept"); code != http.StatusNotFound {
		t.Errorf("Ruth answering Joel's invitation = %d, want 404", code)
	}
	if code, body := v.answer(v.joel, id, "decline"); code != http.StatusOK || body["in_squad"] != false {
		t.Fatalf("decline = %d %v", code, body)
	}
	v.wantMembers("declined,", 2)
	for range 2 {
		if code, body := v.answer(v.joel, id, "accept"); code != http.StatusOK || body["in_squad"] != true || body["squad"] != v.slug {
			t.Fatalf("a change of mind = %d %v", code, body)
		}
	}
	v.wantMembers("accepted twice,", 3)

	// He may leave, and come back while the invitation lasts. One the teacher took out may not.
	if code, body := v.leave(v.joel); code != http.StatusOK {
		t.Fatalf("leave = %d %v", code, body)
	}
	v.wantMembers("Joel gone,", 2)
	if code, _ := v.answer(v.joel, id, "accept"); code != http.StatusOK {
		t.Errorf("rejoin = %d", code)
	}
	v.wantMembers("Joel back,", 3)
	if code, _ := v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/members/%d/remove/", v.squadID, v.joel), map[string]any{"reason": "Unkind messages"}); code != http.StatusOK {
		t.Fatalf("take Joel out = %d", code)
	}
	if code, _ := v.answer(v.joel, id, "accept"); code != http.StatusConflict {
		t.Errorf("back in by an old invitation after being taken out = %d, want 409", code)
	}
	if code, _ := v.leave(v.amina); code != http.StatusConflict {
		t.Errorf("Amina, whom the teacher placed, leaving = %d, want 409", code)
	}
}

// Audit S03 and 7A.7: "concurrent last-seat claims", "An old invitation grants no permanent right."
func TestTheLastPlaceInASquadGoesToOneLearner(t *testing.T) {
	v := newInviteWorld(t)
	v.invite(v.teacher, v.joel, v.ruth)
	codes := make(chan int, 2)
	for _, who := range []int64{v.joel, v.ruth} {
		id := v.id(who)
		go func() {
			code, _ := v.answer(who, id, "accept")
			codes <- code
		}()
	}
	if a, b := <-codes, <-codes; a+b != http.StatusOK+http.StatusConflict {
		t.Errorf("two learners taking one place = %d and %d, want one in and one refused", a, b)
	}
	v.wantMembers("after both,", 3)
}

func TestAnOldInvitationOpensNothing(t *testing.T) {
	ctx := context.Background()
	for name, spoil := range map[string]func(v inviteWorld){
		"past its date": func(v inviteWorld) {
			_, _ = v.w.Pool.Exec(ctx, `UPDATE study_squad_invitations SET respond_by = respond_by - 30 WHERE squad_id = $1`, v.squadID)
		},
		"left the class": func(v inviteWorld) {
			_, _ = v.w.Pool.Exec(ctx, `UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, v.class, v.joel)
		},
		"taken back": func(v inviteWorld) {
			v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/invitations/%d/withdraw/", v.squadID, v.id(v.joel)), nil)
		},
		"squad ended": func(v inviteWorld) {
			v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/end/", v.squadID), map[string]any{"reason": "The topic is finished."})
		},
	} {
		t.Run(name, func(t *testing.T) {
			v := newInviteWorld(t)
			v.invite(v.teacher, v.joel)
			spoil(v)
			if got := v.asked(v.joel); len(got) != 0 {
				t.Errorf("Joel still reads %v", got)
			}
			if code, body := v.answer(v.joel, v.id(v.joel), "accept"); code != http.StatusConflict && code != http.StatusNotFound {
				t.Errorf("accept = %d %v", code, body)
			}
			var in bool
			if err := v.w.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM study_squad_members WHERE squad_id = $1 AND user_id = $2)`, v.squadID, v.joel).Scan(&in); err != nil || in {
				t.Errorf("Joel is in the squad: %v %v", in, err)
			}
		})
	}
}

func TestOnlyTheClassTeacherInvitesAndSaysWhatElseThereIs(t *testing.T) {
	v := newInviteWorld(t)
	for who, id := range map[string]int64{"a learner": v.amina, "someone else": v.outsider} {
		if code, _ := v.invite(id, v.joel); code != http.StatusNotFound {
			t.Errorf("%s inviting = %d, want 404", who, code)
		}
	}
	if code, _ := v.invite(v.teacher, v.outsider); code != http.StatusBadRequest {
		t.Errorf("a learner outside the class = %d, want 400", code)
	}
	path := fmt.Sprintf("/api/v1/class-squads/%d/invitations/", v.squadID)
	for want, body := range map[string]map[string]any{
		"what the squad is for": {"learner_ids": []int64{v.joel}, "purpose": " ", "alternative": "Alone.", "respond_by": ""},
		"can do instead":        {"learner_ids": []int64{v.joel}, "purpose": "Compare.", "alternative": "", "respond_by": ""},
		"day to answer by":      {"learner_ids": []int64{v.joel}, "purpose": "Compare.", "alternative": "Alone.", "respond_by": "2020-01-01"},
	} {
		if code, got := v.w.Call(v.teacher, http.MethodPost, path, body); code != http.StatusBadRequest || !strings.Contains(said(got), want) {
			t.Errorf("without %q = %d %v", want, code, got)
		}
	}
}

// mine is the squad as the learner's own page reads it, nil when it isn't theirs.
func (v inviteWorld) mine(learner int64) map[string]any {
	v.t.Helper()
	code, body := v.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		v.t.Fatalf("a learner's squads = %d %v", code, body)
	}
	for _, one := range body["squads"].([]any) {
		if sq := one.(map[string]any); sq["id"] == v.slug {
			return sq
		}
	}
	return nil
}

// Acceptance audit SQ02, SQ03 and SQ05: the learner sees who asked, how many are in it and until when they may answer;
// one who said yes may leave, the teacher is told once, and they may come back while the invitation lasts.
func TestALearnerWhoSaidYesMayLeaveAndTheTeacherIsTold(t *testing.T) {
	v := newInviteWorld(t)
	v.invite(v.teacher, v.joel)
	open := v.asked(v.joel)[0].(map[string]any)
	if open["members"] != 2.0 || open["status"] != "open" || open["level"] == "" || open["level"] != v.mine(v.amina)["level"] {
		t.Errorf("the invitation = %v, want 2 learners, open and the squad's level", open)
	}
	if code, body := v.answer(v.joel, v.id(v.joel), "accept"); code != http.StatusOK {
		t.Fatalf("accept = %d %v", code, body)
	}
	if got := v.mine(v.joel); got["can_leave"] != true || got["rejoin_by"] != open["respond_by"] {
		t.Errorf("Joel may leave = %v and come back until %v, want true and %v", got["can_leave"], got["rejoin_by"], open["respond_by"])
	}
	if got := v.mine(v.amina); got["can_leave"] != false || got["rejoin_by"] != "" {
		t.Errorf("Amina, whom the teacher placed, may leave = %v until %q", got["can_leave"], got["rejoin_by"])
	}

	if code, _ := v.leave(v.amina); code != http.StatusConflict || v.w.Notes(v.teacher, "squad_left") != 0 {
		t.Errorf("Amina leaving = %d and the teacher is told, want a refusal and silence", code)
	}
	if code, body := v.leave(v.joel); code != http.StatusOK {
		t.Fatalf("leave = %d %v", code, body)
	}
	if n := v.w.Notes(v.teacher, "squad_left"); n != 1 {
		t.Errorf("the teacher was told %d times, want once", n)
	}
	var link string
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = 'squad_left'`, v.teacher).Scan(&link); err != nil || link != fmt.Sprintf("/teach/squads?squad=%d&tab=members", v.squadID) {
		t.Errorf("the notice opens %q (%v)", link, err)
	}
	if code, _ := v.leave(v.joel); code != http.StatusNotFound || v.w.Notes(v.teacher, "squad_left") != 1 {
		t.Errorf("leaving twice = %d, and tells the teacher again", code)
	}

	back := v.asked(v.joel)
	if len(back) != 1 || back[0].(map[string]any)["status"] != "left" {
		t.Fatalf("after leaving Joel reads %v, want the invitation he may still take up", back)
	}
	if code, _ := v.answer(v.joel, v.id(v.joel), "accept"); code != http.StatusOK || len(v.asked(v.joel)) != 0 {
		t.Errorf("coming back = %d", code)
	}
	if code, _ := v.w.Call(v.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/members/%d/remove/", v.squadID, v.joel), map[string]any{"reason": "Moved to another squad"}); code != http.StatusOK {
		t.Fatalf("take Joel out = %d", code)
	}
	if got := v.asked(v.joel); len(got) != 0 {
		t.Errorf("Joel, whom the teacher took out, is still offered the squad: %v", got)
	}
}
