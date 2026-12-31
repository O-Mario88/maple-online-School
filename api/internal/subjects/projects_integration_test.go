package subjects

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// garden is a complete project on Fractions with two milestones and two criteria: one assessing an outcome, one not.
func (aw activityWorld) garden(grouping string, publish bool) map[string]any {
	criterion := func(name string, outcome any) map[string]any {
		return map[string]any{"name": name, "competency_id": outcome, "evidence": "Their yield table and report",
			"descriptors": map[string]string{"further_practice": "Compares with help", "developing": "Compares most yields",
				"demonstrating": "Compares and explains every yield"}, "max_marks": 10}
	}
	project := map[string]any{"type": "agricultural", "grouping": grouping,
		"objectives": []string{"Measure each bed's yield", "Compare the yields as fractions"}, "weeks": 4,
		"safety": "Wash your hands after handling soil.", "reflection_prompt": "What would you change next season?",
		"milestones": []any{
			map[string]any{"title": "Plan the beds", "evidence_kind": "research_notes", "due_on": "2027-02-01"},
			map[string]any{"title": "Record the harvest", "evidence_kind": "data_calculations"},
		}}
	if grouping == "group" {
		project["group_size"] = 3
	}
	return map[string]any{
		"kind": "project", "project": project,
		"title": "A school garden", "framing": "Grow vegetables and compare what each bed yields.",
		"class_level_id": aw.level, "subject_id": aw.maths,
		"scenario":        "The school wants to know which garden beds feed the most learners.",
		"supporting_info": "Each bed is 2 metres by 1 metre.", "expected_output": "A report with a table of yields",
		"materials": "Seeds, a tape measure and a notebook", "teacher_notes": "Pair weaker readers with strong ones.",
		"topic_ids": []int64{aw.topics[0]}, "competency_ids": []int64{aw.outcomes[0]}, "element_ids": []int64{aw.skill},
		"rubric": map[string]any{"objective": "Uses fractions to compare real yields",
			"criteria": []any{criterion("Compares yields as fractions", aw.outcomes[0]), criterion("Works with the team", nil)}},
		"publish": publish,
	}
}

func (aw activityWorld) projectCall(learner int64, method string, id int64, path string, body any) (int, map[string]any) {
	return aw.w.Call(learner, method, fmt.Sprintf("/api/v1/learner/subjects/class-%d/projects/%d/%s", aw.class, id, path), body)
}

func (aw activityWorld) subjectProjects() []map[string]any {
	_, page := aw.get(aw.learner, fmt.Sprintf("class-%d/", aw.class))
	return list(page["projects"])
}

func teamOf(view map[string]any) map[string]any {
	team, _ := view["team"].(map[string]any)
	return team
}

func milestoneIDs(activity map[string]any) []int64 {
	project, _ := activity["project"].(map[string]any)
	var ids []int64
	for _, m := range list(project["milestones"]) {
		ids = append(ids, num(m["id"]))
	}
	return ids
}

func TestATeacherWritesAProjectAgainstTheCurriculum(t *testing.T) {
	aw := newActivityWorld(t)

	code, body := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("individual", false))
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, body)
	}
	project, _ := body["project"].(map[string]any)
	if body["kind"] != "project" || project["type"] != "agricultural" || len(list(project["milestones"])) != 2 ||
		project["proposal_required"] != true {
		t.Fatalf("a new project = %v", body)
	}
	id := num(body["id"])

	brief := func(b map[string]any) map[string]any { return b["project"].(map[string]any) }
	refusals := []struct {
		name   string
		change func(map[string]any)
	}{
		{"task steps on a project", func(b map[string]any) { b["tasks"] = []string{"Dig"} }},
		{"no brief", func(b map[string]any) { delete(b, "project") }},
		{"a kind of project not on the list", func(b map[string]any) { brief(b)["type"] = "sport" }},
		{"a group of one", func(b map[string]any) { brief(b)["grouping"] = "group"; brief(b)["group_size"] = 1 }},
		{"a milestone asking for a photograph", func(b map[string]any) {
			brief(b)["milestones"] = []any{map[string]any{"title": "Photos", "evidence_kind": "photographs"}}
		}},
		{"publishing with no milestone", func(b map[string]any) { brief(b)["milestones"] = []any{} }},
		{"an outcome of another topic", func(b map[string]any) { b["competency_ids"] = []int64{aw.outcomes[1]} }},
	}
	for _, r := range refusals {
		b := aw.garden("individual", true)
		r.change(b)
		if code, body := aw.staff(aw.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", r.name, code, body)
		}
	}
	admin := aw.w.Person("admin", "", 0)
	if code, body := aw.staff(admin, http.MethodPost, "", aw.garden("group", true)); code != http.StatusBadRequest {
		t.Errorf("a Maple group project = %d %v", code, body)
	}
	b := aw.garden("individual", true)
	b["kind"] = "integration"
	delete(b, "project")
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), b); code != http.StatusBadRequest {
		t.Errorf("turning a project into an Activity of Integration = %d", code)
	}

	if got := aw.subjectProjects(); len(got) != 0 {
		t.Fatalf("a draft project reached the learner: %v", got)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.garden("individual", true)); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	_, mine := aw.staff(aw.teacher2, http.MethodGet, "", nil)
	if rows := list(mine["results"]); len(rows) != 1 || rows[0]["kind"] != "project" {
		t.Fatalf("the teacher's activities = %v", mine)
	}
	// A project is never an Activity of Integration on the learner's side.
	if got := aw.subjectActivities(); len(got) != 0 {
		t.Fatalf("a project listed as an Activity of Integration: %v", got)
	}
	got := aw.subjectProjects()
	if len(got) != 1 || num(got[0]["id"]) != id || got[0]["team_status"] != "" || num(got[0]["milestones"]) != 2 {
		t.Fatalf("the subject's projects = %v", got)
	}
	_, all := aw.w.Call(aw.learner, http.MethodGet, "/api/v1/learner/projects/", nil)
	if rows := list(all["results"]); len(rows) != 1 || rows[0]["subject_name"] != aw.mathsName {
		t.Fatalf("the learner's projects = %v", all)
	}
	if code, _ := aw.w.Call(aw.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, id), nil); code != http.StatusNotFound {
		t.Errorf("opening a project as an Activity of Integration = %d", code)
	}
}

func TestALearnerCarriesOutAProjectFromProposalToAssessment(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("individual", true))
	id := num(created["id"])
	milestones := milestoneIDs(created)
	rubric, _ := created["rubric"].(map[string]any)
	criteria := list(rubric["criteria"])
	if id == 0 || len(milestones) != 2 || len(criteria) != 2 {
		t.Fatalf("create = %v", created)
	}
	withOutcome, without := num(criteria[0]["id"]), num(criteria[1]["id"])
	call := func(method, path string, body any) (int, map[string]any) {
		return aw.projectCall(aw.learner, method, id, path, body)
	}

	code, view := call(http.MethodGet, "", nil)
	if activity, _ := view["activity"].(map[string]any); code != http.StatusOK || view["team"] != nil || activity["teacher_notes"] != "" {
		t.Fatalf("open = %d %v", code, view)
	}
	if code, _ := call(http.MethodPut, "proposal/", map[string]string{"aim": "Too soon"}); code != http.StatusBadRequest {
		t.Errorf("a proposal before starting = %d", code)
	}
	code, view = call(http.MethodPost, "start/", nil)
	if team := teamOf(view); code != http.StatusOK || team["status"] != "planning" || team["reviewed"] != true {
		t.Fatalf("start = %d %v", code, view)
	}
	if code, _ := call(http.MethodPut, fmt.Sprintf("milestones/%d/", milestones[0]), map[string]string{"text": "Notes"}); code != http.StatusBadRequest {
		t.Errorf("milestone work before the proposal is approved = %d", code)
	}

	proposal := map[string]string{"title": "Which bed feeds most?", "aim": "Find the bed with the biggest yield.",
		"method": "Weigh each bed's harvest weekly.", "resources": "A scale"}
	if code, _ := call(http.MethodPost, "proposal/submit/", map[string]string{"title": "No aim"}); code != http.StatusBadRequest {
		t.Errorf("sending a proposal with no aim = %d", code)
	}
	code, view = call(http.MethodPost, "proposal/submit/", proposal)
	team := teamOf(view)
	if code != http.StatusOK || team["status"] != "proposal_submitted" {
		t.Fatalf("send proposal = %d %v", code, view)
	}
	teamID := num(team["id"])
	if n := aw.w.Notes(aw.teacher2, "study"); n != 1 {
		t.Errorf("with a proposal waiting the teacher had been told %d times", n)
	}
	if n, _, err := activities.ToMark(t.Context(), dbgen.New(aw.w.Pool), aw.teacher2, aw.school); err != nil || n != 1 {
		t.Errorf("work to mark = %d %v, want 1", n, err)
	}
	if code, _ := call(http.MethodPut, "proposal/", proposal); code != http.StatusBadRequest {
		t.Errorf("changing a sent proposal = %d", code)
	}

	_, waiting := aw.staff(aw.teacher2, http.MethodGet, "projects/", nil)
	if rows := list(waiting["results"]); len(rows) != 1 || num(rows[0]["id"]) != teamID || rows[0]["status"] != "proposal_submitted" {
		t.Fatalf("teams waiting = %v", waiting)
	}
	if _, theirs := aw.staff(aw.outsider, http.MethodGet, "projects/", nil); len(list(theirs["results"])) != 0 {
		t.Fatalf("another school's teacher sees the team: %v", theirs)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("projects/%d/", teamID), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher opening the team = %d", code)
	}
	review := func(path, decision, feedback string) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/%s", teamID, path),
			map[string]string{"decision": decision, "feedback": feedback})
	}
	if code, _ := review("proposal/", "returned", ""); code != http.StatusBadRequest {
		t.Errorf("returning a proposal without feedback = %d", code)
	}
	if code, body := review("proposal/", "returned", "Say how often you will weigh."); code != http.StatusOK {
		t.Fatalf("return proposal = %d %v", code, body)
	}
	if _, view = call(http.MethodGet, "", nil); teamOf(view)["status"] != "planning" {
		t.Fatalf("a returned proposal = %v", view)
	}
	call(http.MethodPost, "proposal/submit/", proposal)
	if code, body := review("proposal/", "approved", ""); code != http.StatusOK || body["status"] != "active" {
		t.Fatalf("approve proposal = %d %v", code, body)
	}

	// Milestones: save, hand in, sent back, hand in again, accepted.
	first, second := fmt.Sprintf("milestones/%d/", milestones[0]), fmt.Sprintf("milestones/%d/", milestones[1])
	if code, body := call(http.MethodPut, first, map[string]string{"text": "Beds A to D, 2m by 1m."}); code != http.StatusOK {
		t.Fatalf("save milestone = %d %v", code, body)
	}
	if code, _ := call(http.MethodPost, "final/submit/", map[string]string{"text": "Too soon"}); code != http.StatusBadRequest {
		t.Errorf("a final report before every milestone is handed in = %d", code)
	}
	call(http.MethodPost, first+"submit/", map[string]string{"text": "Beds A to D, 2m by 1m."})
	if n := aw.w.Notes(aw.teacher2, "study"); n != 3 {
		t.Errorf("with a milestone waiting the teacher had been told %d times", n)
	}
	if code, _ := call(http.MethodPut, first, map[string]string{"text": "Changed"}); code != http.StatusBadRequest {
		t.Errorf("changing a handed-in milestone = %d", code)
	}
	if code, body := review(first, "needs_work", "Add which crop is in each bed."); code != http.StatusOK {
		t.Fatalf("send back milestone = %d %v", code, body)
	}
	call(http.MethodPost, first+"submit/", map[string]string{"text": "Bed A beans, B maize, C greens, D beans."})
	if code, body := review(first, "accepted", ""); code != http.StatusOK {
		t.Fatalf("accept milestone = %d %v", code, body)
	}
	call(http.MethodPost, second+"submit/", map[string]string{"text": "A 3/8, B 1/4, C 1/8, D 1/4 of the harvest."})

	// Journal and the learner's own contribution and view of each criterion.
	if code, body := call(http.MethodPost, "journal/", map[string]string{"text": "The maize bed flooded."}); code != http.StatusOK {
		t.Fatalf("journal = %d %v", code, body)
	}
	contribution := map[string]any{"contribution": "I weighed every harvest.",
		"self_assessment": map[string]string{fmt.Sprint(withOutcome): "developing"}}
	code, view = call(http.MethodPut, "contribution/", contribution)
	if team := teamOf(view); code != http.StatusOK || len(list(team["journal"])) != 1 {
		t.Fatalf("contribution = %d %v", code, view)
	}

	code, view = call(http.MethodPost, "final/submit/", map[string]string{"text": "Bed A fed the most learners."})
	if code != http.StatusOK || teamOf(view)["status"] != "final_submitted" {
		t.Fatalf("send final = %d %v", code, view)
	}
	if n := aw.w.Notes(aw.teacher2, "study"); n != 6 {
		t.Errorf("with the report waiting the teacher had been told %d times", n)
	}
	if code, _ := call(http.MethodPost, "journal/", map[string]string{"text": "Late"}); code != http.StatusBadRequest {
		t.Errorf("a journal entry after the final report = %d", code)
	}
	if code, body := review("return/", "", "Explain why bed A did best."); code != http.StatusOK || body["status"] != "active" {
		t.Fatalf("return final = %d %v", code, body)
	}
	if n := aw.notesOf(t, aw.learner); !begins(n, "Returned to improve: ") {
		t.Errorf("after the report was returned the learner was told %v", n)
	}
	if code, body := call(http.MethodPut, "reflection/", map[string]string{"text": "I should have said why."}); code != http.StatusOK {
		t.Errorf("reflecting after feedback = %d %v", code, body)
	}
	if code, body := call(http.MethodPost, "final/submit/", map[string]string{"text": "Bed A did best: it gets the most sun."}); code != http.StatusOK {
		t.Fatalf("resubmit final = %d %v", code, body)
	}

	// The teacher assesses the learner individually, from the team's page; returning goes through the team.
	code, staffTeam := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", teamID), nil)
	members := list(staffTeam["members"])
	if code != http.StatusOK || len(members) != 1 || len(list(staffTeam["reviews"])) != 5 {
		t.Fatalf("the team as the teacher sees it = %d %v", code, staffTeam)
	}
	attempt, _ := members[0]["attempt"].(map[string]any)
	assess := func(outcome string) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(attempt["id"])),
			map[string]any{"outcome": outcome, "feedback": "Clear and well measured.", "criteria": []map[string]any{
				{"criterion_id": withOutcome, "level": "demonstrating", "marks": 9}, {"criterion_id": without, "level": "developing"}}})
	}
	if code, _ := assess("returned"); code != http.StatusBadRequest {
		t.Errorf("returning one member's project work = %d", code)
	}
	if code, body := assess("assessed"); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	if n := aw.notesOf(t, aw.learner); !begins(n, "Returned to improve: ", "Assessed: ") {
		t.Errorf("after the assessment the learner was told %v", n)
	}
	if n := aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND source_kind = 'project'
		AND competency_id = $2 AND level = 'demonstrating'`, aw.learner, aw.outcomes[0]); n != 1 {
		t.Fatalf("project competency evidence = %d, want 1", n)
	}
	if n := aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, aw.learner); n != 1 {
		t.Fatalf("competency evidence = %d: a criterion with no outcome became evidence", n)
	}
	_, view = call(http.MethodGet, "", nil)
	if team := teamOf(view); team["status"] != "completed" {
		t.Fatalf("an assessed project = %v", view)
	}
	if got := aw.subjectProjects(); len(got) != 1 || got[0]["team_status"] != "completed" || num(got[0]["handed_in"]) != 2 {
		t.Fatalf("the subject's projects after assessment = %v", got)
	}
}

func TestATeacherFormsGroupsAndAssessesEachMemberOnTheirOwn(t *testing.T) {
	aw := newActivityWorld(t)
	second := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, second)
	elsewhere := aw.w.Person("student", "student", aw.w.School("Another school"))

	_, draft := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("group", false))
	id := num(draft["id"])
	group := func(name string, ids ...int64) map[string]any {
		members := []map[string]any{}
		for _, m := range ids {
			members = append(members, map[string]any{"learner_id": m, "responsibility": fmt.Sprintf("Role of %d", m)})
		}
		return map[string]any{"name": name, "members": members}
	}
	groupsPath := fmt.Sprintf("%d/groups/", id)
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, groupsPath, group("Beans", aw.learner)); code != http.StatusBadRequest {
		t.Errorf("forming a group on a draft = %d", code)
	}
	_, published := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.garden("group", true))
	milestones := milestoneIDs(published)

	_, groups := aw.staff(aw.teacher2, http.MethodGet, groupsPath, nil)
	if learners := list(groups["learners"]); len(learners) != 2 {
		t.Fatalf("the learners a teacher may group = %v", groups)
	}
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, groupsPath, group("Beans", aw.learner, elsewhere)); code != http.StatusBadRequest {
		t.Errorf("grouping a learner of another school = %d", code)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, groupsPath, nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher reading the groups = %d", code)
	}
	if code, _ := aw.projectCall(aw.learner, http.MethodPost, id, "start/", nil); code != http.StatusBadRequest {
		t.Errorf("a learner starting a group project = %d", code)
	}
	code, groups := aw.staff(aw.teacher2, http.MethodPost, groupsPath, group("Beans", aw.learner))
	formed := list(groups["groups"])
	if code != http.StatusOK || len(formed) != 1 || len(list(formed[0]["members"])) != 1 {
		t.Fatalf("form group = %d %v", code, groups)
	}
	teamID := num(formed[0]["id"])
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, groupsPath, group("Maize", aw.learner)); code != http.StatusBadRequest {
		t.Errorf("putting a learner in two groups = %d", code)
	}
	teamPath := fmt.Sprintf("%d/groups/%d/", id, teamID)
	if code, body := aw.staff(aw.teacher2, http.MethodPut, teamPath, group("Bean team", aw.learner, second)); code != http.StatusOK {
		t.Fatalf("update group = %d %v", code, body)
	}

	// Both members see the shared team; the proposal and the milestones are shared.
	_, view := aw.projectCall(second, http.MethodGet, id, "", nil)
	if team := teamOf(view); team["name"] != "Bean team" || len(list(team["members"])) != 2 {
		t.Fatalf("the second member's view = %v", view)
	}
	if num(view["learner_id"]) != second {
		t.Errorf("the view names who reads it as %v, not %d", view["learner_id"], second)
	}
	aw.projectCall(aw.learner, http.MethodPost, id, "proposal/submit/",
		map[string]string{"title": "Beans", "aim": "Compare bean beds.", "method": "Weigh them."})
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/proposal/", teamID),
		map[string]string{"decision": "approved"}); code != http.StatusOK {
		t.Fatalf("approve proposal = %d %v", code, body)
	}
	aw.projectCall(second, http.MethodPost, id, fmt.Sprintf("milestones/%d/submit/", milestones[0]), map[string]string{"text": "Plan"})

	// Once the group has handed in work together, nobody leaves it.
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, teamPath, group("Bean team", aw.learner)); code != http.StatusBadRequest {
		t.Errorf("a member leaving after shared work = %d", code)
	}
	aw.projectCall(aw.learner, http.MethodPost, id, fmt.Sprintf("milestones/%d/submit/", milestones[1]), map[string]string{"text": "Yields"})
	for _, who := range []int64{aw.learner, second} {
		if code, body := aw.projectCall(who, http.MethodPut, id, "contribution/",
			map[string]any{"contribution": fmt.Sprintf("Work of %d", who)}); code != http.StatusOK {
			t.Fatalf("contribution = %d %v", code, body)
		}
	}
	if code, body := aw.projectCall(second, http.MethodPost, id, "final/submit/", map[string]string{"text": "Bed A did best."}); code != http.StatusOK {
		t.Fatalf("send final = %d %v", code, body)
	}
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, teamPath, group("Renamed", aw.learner, second)); code != http.StatusBadRequest {
		t.Errorf("changing a group after its final report = %d", code)
	}

	_, staffTeam := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", teamID), nil)
	rubric, _ := published["rubric"].(map[string]any)
	criteria := list(rubric["criteria"])
	assess := func(member map[string]any, level string) {
		attempt, _ := member["attempt"].(map[string]any)
		if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(attempt["id"])),
			map[string]any{"outcome": "assessed", "feedback": "Assessed", "criteria": []map[string]any{
				{"criterion_id": num(criteria[0]["id"]), "level": level}, {"criterion_id": num(criteria[1]["id"]), "level": "developing"}}}); code != http.StatusCreated {
			t.Fatalf("assess member = %d %v", code, body)
		}
	}
	people := list(staffTeam["members"])
	if len(people) != 2 || people[0]["contribution"] == people[1]["contribution"] {
		t.Fatalf("each member's own contribution = %v", people)
	}
	assess(people[0], "demonstrating")
	if _, view = aw.projectCall(second, http.MethodGet, id, "", nil); teamOf(view)["status"] != "final_submitted" {
		t.Fatalf("a group completed before every member was assessed: %v", view)
	}
	assess(people[1], "further_practice")
	// The group's work never gives every member the same achievement: each has their own level.
	levels := aw.scalar(`SELECT count(DISTINCT level) FROM competency_evidence WHERE learner_id = ANY($1) AND source_kind = 'project'`,
		[]int64{aw.learner, second})
	if levels != 2 {
		t.Fatalf("members' evidence levels = %d, want 2 different", levels)
	}
	if _, view = aw.projectCall(second, http.MethodGet, id, "", nil); teamOf(view)["status"] != "completed" {
		t.Fatalf("the group after every member was assessed = %v", view)
	}
}

// An independent learner's proposal needs no approval, and their project is assessed by their subject teacher.
func TestAnIndependentLearnersProposalNeedsNoApproval(t *testing.T) {
	aw := newActivityWorld(t)
	admin := aw.w.Person("admin", "", 0)
	_, created := aw.staff(admin, http.MethodPost, "", aw.garden("individual", true))
	id := num(created["id"])
	aw.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, aw.learner)

	_, view := aw.projectCall(aw.learner, http.MethodPost, id, "start/", nil)
	if team := teamOf(view); team["reviewed"] != false {
		t.Fatalf("an independent learner's team = %v", view)
	}
	code, view := aw.projectCall(aw.learner, http.MethodPost, id, "proposal/submit/",
		map[string]string{"aim": "Compare beds.", "method": "Weigh them."})
	if code != http.StatusOK || teamOf(view)["status"] != "active" {
		t.Fatalf("an independent learner's proposal = %d %v", code, view)
	}
	if _, waiting := aw.staff(aw.teacher2, http.MethodGet, "projects/", nil); len(list(waiting["results"])) != 0 {
		t.Fatalf("an independent learner's project waits for a school: %v", waiting)
	}

	// Their final report is assessed by the teacher who set them work in the subject and class (Edwin, 23 Dec 2026).
	for _, m := range milestoneIDs(created) {
		aw.projectCall(aw.learner, http.MethodPost, id, fmt.Sprintf("milestones/%d/submit/", m), map[string]string{"text": "Done"})
	}
	code, view = aw.projectCall(aw.learner, http.MethodPost, id, "final/submit/", map[string]string{"text": "Bed A fed the most."})
	if code != http.StatusOK || teamOf(view)["status"] != "final_submitted" {
		t.Fatalf("an independent learner's final report = %d %v", code, view)
	}
	teamID := num(teamOf(view)["id"])
	tutor := aw.w.Person("teacher", "", 0)
	work := aw.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions,
		is_published, title, topic_id) VALUES ('assignment', 'teacher', 20, now(), $1, '', true, 'Set work', $2) RETURNING id`, tutor, aw.topics[0])
	aw.exec(`INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ('submitted', now(), '{}', 0, $1, $2)`, work, aw.learner)
	if _, waiting := aw.staff(aw.teacher2, http.MethodGet, "projects/", nil); len(list(waiting["results"])) != 0 {
		t.Errorf("the school's teacher sees the independent learner's project: %v", waiting)
	}
	_, waiting := aw.staff(tutor, http.MethodGet, "projects/", nil)
	if rows := list(waiting["results"]); len(rows) != 1 || num(rows[0]["id"]) != teamID {
		t.Fatalf("their subject teacher's waiting teams = %v", waiting)
	}
	code, staffTeam := aw.staff(tutor, http.MethodGet, fmt.Sprintf("projects/%d/", teamID), nil)
	members := list(staffTeam["members"])
	if code != http.StatusOK || len(members) != 1 {
		t.Fatalf("the team as their subject teacher sees it = %d %v", code, staffTeam)
	}
	attempt, _ := members[0]["attempt"].(map[string]any)
	rubric, _ := created["rubric"].(map[string]any)
	var results []map[string]any
	for _, c := range list(rubric["criteria"]) {
		results = append(results, map[string]any{"criterion_id": num(c["id"]), "level": "developing", "marks": 6})
	}
	if code, body := aw.staff(tutor, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(attempt["id"])),
		map[string]any{"outcome": "assessed", "feedback": "Well measured.", "criteria": results}); code != http.StatusCreated {
		t.Fatalf("their subject teacher assessing the project = %d %v", code, body)
	}
}

// A project's driving question (docs/curriculum-ncdc.md section 10, N4b) is kept with its brief, trimmed, and reaches the
// learner with the project; one too long is refused.
func TestAProjectKeepsItsDrivingQuestion(t *testing.T) {
	aw := newActivityWorld(t)
	b := aw.garden("individual", true)
	b["project"].(map[string]any)["driving_question"] = "  Which garden bed feeds the most learners?  "
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", b)
	if project, _ := created["project"].(map[string]any); code != http.StatusCreated || project["driving_question"] != "Which garden bed feeds the most learners?" {
		t.Fatalf("create = %d %v", code, created)
	}
	_, view := aw.projectCall(aw.learner, http.MethodGet, num(created["id"]), "", nil)
	activity, _ := view["activity"].(map[string]any)
	if project, _ := activity["project"].(map[string]any); project["driving_question"] != "Which garden bed feeds the most learners?" {
		t.Fatalf("the learner's project = %v", view)
	}

	long := aw.garden("individual", true)
	long["project"].(map[string]any)["driving_question"] = fmt.Sprintf("%0301d", 0)
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", long); code != http.StatusBadRequest {
		t.Errorf("a driving question of 301 characters = %d %v", code, body)
	}
}
