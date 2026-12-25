package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

const defenceQuestion = "Which part of the work did you do, and how do you know its figures are right?"

// defenceWorld is a group project that ends in a defence, its two members' work done and the final report handed in.
type defenceWorld struct {
	activityWorld
	second   int64
	project  int64
	team     int64
	criteria []map[string]any
}

func newDefenceWorld(t *testing.T) defenceWorld {
	t.Helper()
	return newGroupWorld(t, "  "+defenceQuestion+" ")
}

// newGroupWorld is a group of two with every milestone handed in, on a project that ends in the question, or in none.
func newGroupWorld(t *testing.T, question string) defenceWorld {
	t.Helper()
	aw := newActivityWorld(t)
	second := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, second)
	b := aw.garden("group", true)
	brief := b["project"].(map[string]any)
	brief["defence_question"], brief["proposal_required"] = question, false
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", b)
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, created)
	}
	rubric, _ := created["rubric"].(map[string]any)
	d := defenceWorld{activityWorld: aw, second: second, project: num(created["id"]), criteria: list(rubric["criteria"])}
	_, groups := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("%d/groups/", d.project),
		map[string]any{"name": "Beans", "members": []map[string]any{{"learner_id": aw.learner}, {"learner_id": second}}})
	formed := list(groups["groups"])
	if len(formed) != 1 {
		t.Fatalf("form group = %v", groups)
	}
	d.team = num(formed[0]["id"])
	for _, m := range milestoneIDs(created) {
		aw.projectCall(aw.learner, http.MethodPost, d.project, fmt.Sprintf("milestones/%d/submit/", m), map[string]string{"text": "Done"})
	}
	return d
}

func (d defenceWorld) sendFinal(t *testing.T, text string) {
	t.Helper()
	if code, body := d.projectCall(d.learner, http.MethodPost, d.project, "final/submit/", map[string]string{"text": text}); code != http.StatusOK {
		t.Fatalf("send final = %d %v", code, body)
	}
}

func (d defenceWorld) defend(learner int64, text string) (int, map[string]any) {
	return d.projectCall(learner, http.MethodPost, d.project, "defence/", map[string]string{"text": text})
}

func (d defenceWorld) hear(teacher, learner int64, note string) (int, map[string]any) {
	return d.staff(teacher, http.MethodPost, fmt.Sprintf("projects/%d/members/%d/defence/", d.team, learner), map[string]string{"text": note})
}

func (d defenceWorld) member(t *testing.T, learner int64) map[string]any {
	t.Helper()
	_, team := d.staff(d.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", d.team), nil)
	for _, m := range list(team["members"]) {
		if num(m["learner_id"]) == learner {
			return m
		}
	}
	t.Fatalf("learner %d is not in the team %v", learner, team)
	return nil
}

func (d defenceWorld) assess(t *testing.T, learner int64) (int, map[string]any) {
	t.Helper()
	attempt, _ := d.member(t, learner)["attempt"].(map[string]any)
	return d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(attempt["id"])),
		map[string]any{"outcome": "assessed", "feedback": "Clear.", "criteria": []map[string]any{
			{"criterion_id": num(d.criteria[0]["id"]), "level": "demonstrating"}, {"criterion_id": num(d.criteria[1]["id"]), "level": "developing"}}})
}

func TestEachMemberDefendsTheirProjectInTheirOwnWords(t *testing.T) {
	d := newDefenceWorld(t)

	_, view := d.projectCall(d.learner, http.MethodGet, d.project, "", nil)
	activity, _ := view["activity"].(map[string]any)
	if brief, _ := activity["project"].(map[string]any); brief["defence_question"] != defenceQuestion {
		t.Fatalf("the learner is not told of the defence from the start: %v", brief)
	}
	if code, _ := d.defend(d.learner, "Too soon"); code != http.StatusBadRequest {
		t.Errorf("a defence before the final report = %d", code)
	}
	d.sendFinal(t, "Bed A did best.")
	if code, _ := d.defend(d.learner, "  "); code != http.StatusBadRequest {
		t.Errorf("an empty defence = %d", code)
	}

	mine := "I weighed beds A and B twice and the two weights agreed."
	code, view := d.defend(d.learner, mine)
	kept, _ := view["defence"].(map[string]any)
	if code != http.StatusOK || kept["answer"] != mine || kept["mode"] != "written" || kept["question"] != defenceQuestion {
		t.Fatalf("defend = %d %v", code, view["defence"])
	}
	if code, _ := d.defend(d.learner, "Changed"); code != http.StatusBadRequest {
		t.Errorf("changing a defence handed in = %d", code)
	}

	// What one member said is theirs and their teacher's: a member who has not answered yet must not read it.
	_, theirs := d.projectCall(d.second, http.MethodGet, d.project, "", nil)
	if theirs["defence"] != nil || strings.Contains(fmt.Sprint(theirs), mine) {
		t.Fatalf("another member reads the defence: %v", theirs)
	}
	if list, _ := d.member(t, d.learner)["defences"].([]any); len(list) != 1 {
		t.Fatalf("the teacher does not see the defence: %v", d.member(t, d.learner))
	}
}

func TestATeacherHearsADefenceAndAssessesNobodyWithoutOne(t *testing.T) {
	d := newDefenceWorld(t)
	if code, _ := d.hear(d.teacher2, d.second, "Too soon"); code != http.StatusBadRequest {
		t.Errorf("hearing a defence before the final report = %d", code)
	}
	d.sendFinal(t, "Bed A did best.")

	if code, body := d.assess(t, d.second); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "defence") {
		t.Fatalf("assessing a member who has not defended the work = %d %v", code, body)
	}
	if code, _ := d.hear(d.teacher2, d.second, ""); code != http.StatusBadRequest {
		t.Errorf("a defence heard with nothing said = %d", code)
	}
	if code, _ := d.hear(d.outsider, d.second, "Heard"); code != http.StatusNotFound {
		t.Errorf("another school's teacher recording a defence = %d", code)
	}
	if code, _ := d.hear(d.teacher2, d.teacher2, "Heard"); code != http.StatusNotFound {
		t.Errorf("recording a defence for somebody outside the team = %d", code)
	}
	if code, body := d.hear(d.teacher2, d.second, "Explained the fractions with the harvest table."); code != http.StatusOK {
		t.Fatalf("hear defence = %d %v", code, body)
	}
	heard, _ := d.member(t, d.second)["defences"].([]any)
	if len(heard) != 1 || heard[0].(map[string]any)["mode"] != "spoken" || heard[0].(map[string]any)["recorded_by"] == "" {
		t.Fatalf("the defence heard = %v", heard)
	}
	if code, _ := d.defend(d.second, "And in writing"); code != http.StatusBadRequest {
		t.Errorf("writing a defence the teacher has heard = %d", code)
	}
	if code, body := d.assess(t, d.second); code != http.StatusCreated {
		t.Fatalf("assess after the defence = %d %v", code, body)
	}
	if code, _ := d.assess(t, d.learner); code != http.StatusBadRequest {
		t.Errorf("one member's defence let another be assessed = %d", code)
	}
}

func TestAReturnedReportIsDefendedAgainAndTheEarlierDefenceIsKept(t *testing.T) {
	d := newDefenceWorld(t)
	d.sendFinal(t, "Bed A did best.")
	d.defend(d.learner, "I weighed the beds.")
	if code, body := d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/return/", d.team),
		map[string]string{"feedback": "Say why bed A did best."}); code != http.StatusOK {
		t.Fatalf("return = %d %v", code, body)
	}
	if code, _ := d.defend(d.learner, "While it is open"); code != http.StatusBadRequest {
		t.Errorf("a defence of a report sent back = %d", code)
	}
	d.sendFinal(t, "Bed A did best because it gets the most sun.")
	if _, view := d.projectCall(d.learner, http.MethodGet, d.project, "", nil); view["defence"] != nil {
		t.Fatalf("the earlier report's defence stands for the new one: %v", view["defence"])
	}
	if code, _ := d.assess(t, d.learner); code != http.StatusBadRequest {
		t.Errorf("assessing the new report on the old defence = %d", code)
	}
	if code, body := d.defend(d.learner, "I measured the sun on each bed."); code != http.StatusOK {
		t.Fatalf("defend again = %d %v", code, body)
	}
	if kept, _ := d.member(t, d.learner)["defences"].([]any); len(kept) != 2 {
		t.Fatalf("both defences are kept for the teacher: %v", kept)
	}
	if code, body := d.assess(t, d.learner); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
}

func TestAProjectWithNoDefenceTakesNone(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("individual", true))
	id := num(created["id"])
	aw.projectCall(aw.learner, http.MethodPost, id, "start/", nil)
	if code, _ := aw.projectCall(aw.learner, http.MethodPost, id, "defence/", map[string]string{"text": "Anyway"}); code != http.StatusBadRequest {
		t.Errorf("a defence nobody asked for = %d", code)
	}
	b := aw.garden("individual", true)
	b["project"].(map[string]any)["defence_question"] = strings.Repeat("a", 1001)
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
		t.Errorf("a defence question that is too long = %d", code)
	}
}

func TestATeacherRecordsThatNoDefenceWasGivenSoTheGroupIsNotHeldUp(t *testing.T) {
	d := newDefenceWorld(t)
	d.sendFinal(t, "Bed A did best.")
	none := func(why string) (int, map[string]any) {
		return d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/members/%d/defence/", d.team, d.second),
			map[string]any{"text": why, "given": false})
	}
	if code, _ := none(" "); code != http.StatusBadRequest {
		t.Errorf("no defence and no reason = %d", code)
	}
	if code, body := none("Away since Monday."); code != http.StatusOK {
		t.Fatalf("record no defence = %d %v", code, body)
	}
	_, view := d.projectCall(d.second, http.MethodGet, d.project, "", nil)
	if kept, _ := view["defence"].(map[string]any); kept["mode"] != "not_given" || kept["answer"] != "Away since Monday." {
		t.Fatalf("the learner is not told what was recorded: %v", view["defence"])
	}

	// Back at school before they are assessed, the learner still defends the work; a defence that is in stands.
	if code, body := d.defend(d.second, "I drew the table."); code != http.StatusOK {
		t.Fatalf("defend after none was given = %d %v", code, body)
	}
	if code, _ := none("Away again"); code != http.StatusBadRequest {
		t.Errorf("recording no defence over one that is in = %d", code)
	}
	if kept, _ := d.member(t, d.second)["defences"].([]any); len(kept) != 1 || kept[0].(map[string]any)["mode"] != "written" {
		t.Fatalf("the defence that stands = %v", kept)
	}

	if code, body := d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/members/%d/defence/", d.team, d.learner),
		map[string]any{"text": "Has left the school.", "given": false}); code != http.StatusOK {
		t.Fatalf("record no defence for the first member = %d %v", code, body)
	}
	// They gave nothing of their own, so there is nothing to assess them on; the shared report is not theirs alone.
	if code, body := d.assess(t, d.learner); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "of their own") {
		t.Fatalf("assess a member who gave nothing = %d %v", code, body)
	}
	if code, body := d.assess(t, d.second); code != http.StatusCreated {
		t.Fatalf("assess the member who defended the work = %d %v", code, body)
	}
	if got := d.teamStatus(t); got != "completed" {
		t.Errorf("a group with nobody left to assess = %q", got)
	}
}

func (d defenceWorld) teamStatus(t *testing.T) string {
	t.Helper()
	_, team := d.staff(d.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", d.team), nil)
	return fmt.Sprint(team["status"])
}

// A group project with no closing question of its own: a silent member gets no level from the group's work. The
// teacher asks them, or they write what they did, and only then are they assessed (audit of 24 December 2026, F-24).
func TestASilentMemberOfAGroupIsAssessedOnlyOnSomethingOfTheirOwn(t *testing.T) {
	d := newGroupWorld(t, "")
	if code, body := d.projectCall(d.learner, http.MethodPut, d.project, "contribution/", map[string]any{"contribution": "I weighed every bed."}); code != http.StatusOK {
		t.Fatalf("contribution = %d %v", code, body)
	}
	d.sendFinal(t, "Bed A did best.")
	if own := d.member(t, d.learner)["own_part"]; own != true {
		t.Errorf("the member who wrote their part: own_part = %v", own)
	}
	if own := d.member(t, d.second)["own_part"]; own != false {
		t.Errorf("the silent member: own_part = %v", own)
	}
	if code, body := d.assess(t, d.second); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "of their own") {
		t.Fatalf("assess the silent member = %d %v", code, body)
	}
	if n := d.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, d.second); n != 0 {
		t.Errorf("evidence for the silent member = %d", n)
	}
	if code, body := d.assess(t, d.learner); code != http.StatusCreated {
		t.Fatalf("assess the member who wrote their part = %d %v", code, body)
	}

	// Away, with nothing to show: the group finishes without them and they get no level.
	if code, body := d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/members/%d/defence/", d.team, d.second),
		map[string]any{"text": "Away since Monday.", "given": false}); code != http.StatusOK {
		t.Fatalf("record that they gave nothing = %d %v", code, body)
	}
	if got := d.teamStatus(t); got != "completed" {
		t.Errorf("the group without the silent member = %q", got)
	}

	// Back at school, they write what they did: the group waits for the teacher again, and they are assessed on it.
	if code, body := d.projectCall(d.second, http.MethodPut, d.project, "contribution/", map[string]any{"contribution": "I drew the table."}); code != http.StatusOK {
		t.Fatalf("a late contribution = %d %v", code, body)
	}
	if got := d.teamStatus(t); got != "final_submitted" {
		t.Errorf("the group once they wrote their part = %q", got)
	}
	if code, body := d.assess(t, d.second); code != http.StatusCreated {
		t.Fatalf("assess them on their own part = %d %v", code, body)
	}
	if got := d.teamStatus(t); got != "completed" {
		t.Errorf("the group at the end = %q", got)
	}
}

func TestAnAnswerHeardCountsAsAMembersOwnPart(t *testing.T) {
	d := newGroupWorld(t, "")
	d.sendFinal(t, "Bed A did best.")
	if code, _ := d.defend(d.second, "In writing"); code != http.StatusBadRequest {
		t.Errorf("a learner answering a question nobody asked = %d", code)
	}
	if code, body := d.hear(d.teacher2, d.second, "Explained how each bed was measured."); code != http.StatusOK {
		t.Fatalf("hear them = %d %v", code, body)
	}
	if code, body := d.assess(t, d.second); code != http.StatusCreated {
		t.Fatalf("assess them on what they said = %d %v", code, body)
	}
}

// A milestone or final report sent back keeps every version the team handed in, with who handed it in.
func TestWhatATeamHandedInIsKeptVersionByVersion(t *testing.T) {
	d := newGroupWorld(t, "")
	milestone := d.scalar(`SELECT id FROM project_milestones WHERE activity_id = $1 ORDER BY position LIMIT 1`, d.project)
	send := func(who int64, text string) {
		t.Helper()
		if code, body := d.projectCall(who, http.MethodPost, d.project, fmt.Sprintf("milestones/%d/submit/", milestone), map[string]string{"text": text}); code != http.StatusOK {
			t.Fatalf("hand in %q = %d %v", text, code, body)
		}
	}
	if code, body := d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/milestones/%d/", d.team, milestone),
		map[string]string{"decision": "needs_work", "feedback": "Add the measurements."}); code != http.StatusOK {
		t.Fatalf("ask for more = %d %v", code, body)
	}
	d.projectCall(d.second, http.MethodPut, d.project, fmt.Sprintf("milestones/%d/", milestone), map[string]string{"text": "Half written"})
	send(d.second, "Done, with measurements")
	d.sendFinal(t, "Bed A did best.")
	if code, body := d.staff(d.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/return/", d.team), map[string]string{"feedback": "Say why."}); code != http.StatusOK {
		t.Fatalf("return the report = %d %v", code, body)
	}
	d.sendFinal(t, "Bed A did best because it had shade.")

	_, team := d.staff(d.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", d.team), nil)
	texts := func(versions any) string {
		out := []string{}
		for _, v := range list(versions) {
			out = append(out, fmt.Sprintf("%v %v %v", v["version"], v["text"], v["handed_in_by"] != ""))
		}
		return strings.Join(out, " | ")
	}
	if got := texts(team["final_versions"]); got != "1 Bed A did best. true | 2 Bed A did best because it had shade. true" {
		t.Errorf("the final report's versions = %s", got)
	}
	for _, w := range list(team["work"]) {
		if num(w["milestone_id"]) == milestone {
			if got := texts(w["versions"]); got != "1 Done true | 2 Done, with measurements true" {
				t.Errorf("the milestone's versions = %s", got)
			}
		}
	}
}
