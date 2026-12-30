package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// thinkingFirst is a group project that asks each member a question before they work together.
func thinkingFirst(t *testing.T) teammates {
	t.Helper()
	aw := newActivityWorld(t)
	ruth := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, ruth)
	in := aw.garden("group", true)
	in["project"].(map[string]any)["first_question"] = " Which bed will yield most, and why? "
	code, project := aw.staff(aw.teacher2, http.MethodPost, "", in)
	if code != http.StatusCreated || project["project"].(map[string]any)["first_question"] != "Which bed will yield most, and why?" {
		t.Fatalf("write the project = %d %v", code, project)
	}
	p := teammates{activityWorld: aw, id: num(project["id"]), ruth: ruth, milestone: milestoneIDs(project)[0]}
	code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("%d/groups/", p.id), map[string]any{"name": "Beans", "members": []map[string]any{
		{"learner_id": aw.learner, "responsibility": "Recorder"}, {"learner_id": ruth, "responsibility": "Presenter"}}})
	if code != http.StatusOK {
		t.Fatalf("form the group = %d %v", code, body)
	}
	return p
}

func (p teammates) answerFirst(who int64, text string) (int, map[string]any) {
	return p.projectCall(who, http.MethodPost, p.id, "first-answer/", map[string]any{"text": text})
}

func (p teammates) teamID() int64 {
	return p.scalar(`SELECT id FROM project_teams WHERE activity_id = $1`, p.id)
}

func (p teammates) asTeacher(method, path string, body any) (int, map[string]any) {
	return p.staff(p.teacher2, method, fmt.Sprintf("projects/%d/%s", p.teamID(), path), body)
}

func member(team map[string]any, learner int64) map[string]any {
	for _, m := range list(team["members"]) {
		if num(m["learner_id"]) == learner {
			return m
		}
	}
	return nil
}

func TestEachMemberAnswersAloneBeforeTheySeeTheTeamsWork(t *testing.T) {
	p := thinkingFirst(t)
	proposal := map[string]any{"title": "Beds", "aim": "Compare", "method": "Weigh", "resources": ""}
	for path, method := range map[string]string{"proposal/": http.MethodPut, "journal/": http.MethodPost} {
		body := any(proposal)
		if path == "journal/" {
			body = map[string]any{"text": "We measured bed 1."}
		}
		if code, got := p.projectCall(p.learner, method, p.id, path, body); code != http.StatusConflict || got["code"] != "answer_first" {
			t.Errorf("%s before their own answer = %d %v", path, code, got)
		}
	}
	if code, _ := p.answerFirst(p.learner, "  "); code != http.StatusBadRequest {
		t.Errorf("an empty answer = %d", code)
	}
	code, view := p.answerFirst(p.learner, "Bed 2, it gets more sun.")
	if code != http.StatusOK || view["first_answer_due"] != false || view["first_answer"].(map[string]any)["text"] != "Bed 2, it gets more sun." {
		t.Fatalf("answer = %d %v", code, view)
	}
	if code, _ := p.answerFirst(p.learner, "Bed 2, it gets more sun."); code != http.StatusOK {
		t.Errorf("the same answer sent again = %d", code)
	}
	if code, _ := p.answerFirst(p.learner, "Bed 1."); code != http.StatusBadRequest {
		t.Errorf("another first answer = %d, want it refused", code)
	}
	if code, got := p.projectCall(p.learner, http.MethodPut, p.id, "proposal/", proposal); code != http.StatusOK {
		t.Fatalf("the proposal after it = %d %v", code, got)
	}
	p.projectCall(p.learner, http.MethodPost, p.id, "journal/", map[string]any{"text": "We measured bed 1."})

	// Ruth has not answered: she sees who is in the team, that she owes an answer, and no word of the others'.
	_, view = p.projectCall(p.ruth, http.MethodGet, p.id, "", nil)
	team := teamOf(view)
	if view["first_answer_due"] != true || view["first_answer"] != nil || len(list(team["members"])) != 2 {
		t.Errorf("before Ruth answers = %v", view)
	}
	if team["proposal"].(map[string]any)["title"] != "" || len(list(team["journal"])) != 0 {
		t.Errorf("the team's work before Ruth answers = %v", team)
	}
	// Whatever a teammate wrote alone is never hers to read, before or after.
	_, view = p.answerFirst(p.ruth, "Bed 1, the soil is darker.")
	team = teamOf(view)
	if team["proposal"].(map[string]any)["title"] != "Beds" || len(list(team["journal"])) != 1 || member(team, p.learner)["first_answer"] != nil {
		t.Errorf("once Ruth has answered = %v", team)
	}
	_, staff := p.asTeacher(http.MethodGet, "", nil)
	if a, _ := member(staff, p.ruth)["first_answer"].(map[string]any); a == nil || a["text"] != "Bed 1, the soil is darker." {
		t.Errorf("the teacher reads = %v", member(staff, p.ruth))
	}
}

func TestOnlyAGroupProjectAsksFirst(t *testing.T) {
	aw := newActivityWorld(t)
	in := aw.garden("individual", false)
	in["project"].(map[string]any)["first_question"] = "Which bed?"
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", in); code != http.StatusBadRequest {
		t.Errorf("an individual project with a first question = %d %v", code, body)
	}
}

func TestMembersTakeTurnsAtTheTeamsParts(t *testing.T) {
	p := thinkingFirst(t)
	code, team := p.asTeacher(http.MethodPost, "rotate-roles/", nil)
	if code != http.StatusOK || member(team, p.learner)["responsibility"] != "Presenter" || member(team, p.ruth)["responsibility"] != "Recorder" {
		t.Fatalf("take turns = %d %v", code, team)
	}
	changes := list(team["role_changes"])
	if len(changes) != 2 || changes[0]["changed_by"] == "" || changes[0]["was"] == changes[0]["became"] {
		t.Errorf("the record of it = %v", changes)
	}
	// Each was told twice: that they are in a group, and of their new part.
	for _, who := range []int64{p.learner, p.ruth} {
		if n := p.w.Notes(who, "study"); n != 2 {
			t.Errorf("learner %d has %d notices", who, n)
		}
	}
	if code, _ := p.staff(p.outsider, http.MethodPost, fmt.Sprintf("projects/%d/rotate-roles/", p.teamID()), nil); code != http.StatusNotFound && code != http.StatusForbidden {
		t.Errorf("another school's teacher = %d", code)
	}
	p.exec(`UPDATE project_team_members SET responsibility = '' WHERE team_id = $1`, p.teamID())
	if code, _ := p.asTeacher(http.MethodPost, "rotate-roles/", nil); code != http.StatusBadRequest {
		t.Errorf("nothing to take turns at = %d", code)
	}
}

func TestATeamIsToldOfEachReview(t *testing.T) {
	p := newTeammates(t).approved(t)
	step := fmt.Sprintf("milestones/%d/", p.milestone)
	review := func(decision string) {
		t.Helper()
		if code, body := p.projectCall(p.learner, http.MethodPost, p.id, step+"submit/", map[string]any{"text": "Bed 1 is 2 m long, " + decision}); code != http.StatusOK {
			t.Fatalf("hand in = %d %v", code, body)
		}
		if code, body := p.asTeacher(http.MethodPost, step, map[string]any{"decision": decision, "feedback": "Measure again."}); code != http.StatusOK {
			t.Fatalf("%s = %d %v", decision, code, body)
		}
	}
	review("needs_work")
	review("accepted")
	for _, who := range []int64{p.learner, p.ruth} {
		if n := p.scalar(`SELECT count(DISTINCT title) FROM inbox_notifications WHERE user_id = $1 AND link LIKE '%project=' || $2::bigint`, who, p.id); n != 5 {
			t.Errorf("learner %d was told %d things, want the project set, the group, the approval and both reviews", who, n)
		}
	}
}
