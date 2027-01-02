package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// marksWorld is the audit's twenty-mark group task: six marks for the team's solution, four for a member's own
// contribution, six for their own reasoning and four for applying it alone. Its report is handed in; Sam has given
// nothing of their own.
type marksWorld struct {
	activityWorld
	project, team          int64
	amina, joel, ruth, sam int64
	lines                  map[string]int64
}

func newMarksWorld(t *testing.T) marksWorld {
	t.Helper()
	aw := newActivityWorld(t)
	w := marksWorld{activityWorld: aw, amina: aw.learner, lines: map[string]int64{}}
	for _, who := range []*int64{&w.joel, &w.ruth, &w.sam} {
		*who = aw.w.Person("student", "student", aw.school)
		aw.w.Enrol(aw.class, *who)
	}
	b := aw.garden("group", true)
	brief := b["project"].(map[string]any)
	brief["group_size"], brief["proposal_required"] = 4, false
	line := func(name, aspect string, marks int, outcome any) map[string]any {
		return map[string]any{"name": name, "aspect": aspect, "max_marks": marks, "competency_id": outcome, "evidence": "Their work",
			"descriptors": map[string]string{"further_practice": "Needs help", "developing": "Partly", "demonstrating": "Fully"}}
	}
	b["rubric"] = map[string]any{"objective": "Chooses a supplier", "criteria": []any{line("Team solution", "team", 6, nil),
		line("Contribution", "contribution", 4, nil), line("Reasoning", "reasoning", 6, aw.outcomes[0]), line("Application", "application", 4, aw.outcomes[0])}}
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", b)
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, created)
	}
	w.project = num(created["id"])
	rubric, _ := created["rubric"].(map[string]any)
	for _, c := range list(rubric["criteria"]) {
		w.lines[c["name"].(string)] = num(c["id"])
	}
	members := []map[string]any{}
	for _, who := range []int64{w.amina, w.joel, w.ruth, w.sam} {
		members = append(members, map[string]any{"learner_id": who})
	}
	_, groups := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("%d/groups/", w.project), map[string]any{"name": "Suppliers", "members": members})
	w.team = num(list(groups["groups"])[0]["id"])
	for _, m := range milestoneIDs(created) {
		aw.projectCall(w.amina, http.MethodPost, w.project, fmt.Sprintf("milestones/%d/submit/", m), map[string]string{"text": "Done"})
	}
	for _, who := range []int64{w.amina, w.joel, w.ruth} {
		aw.projectCall(who, http.MethodPut, w.project, "contribution/", map[string]any{"contribution": "I worked out one supplier's cost."})
	}
	if code, body := aw.projectCall(w.amina, http.MethodPost, w.project, "final/submit/", map[string]string{"text": "Supplier B is cheaper for 60 cards."}); code != http.StatusOK {
		t.Fatalf("send final = %d %v", code, body)
	}
	return w
}

func (w marksWorld) given(line string, marks int) map[string]any {
	return map[string]any{"criterion_id": w.lines[line], "level": "developing", "marks": marks}
}

// markTeam gives the group's mark, or changes it for a reason.
func (w marksWorld) markTeam(marks int, reason string) (int, map[string]any) {
	return w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/marks/", w.team),
		map[string]any{"criteria": []map[string]any{w.given("Team solution", marks)}, "reason": reason})
}

func (w marksWorld) attempt(learner int64) int64 {
	return w.scalar(`SELECT attempt_id FROM project_team_members WHERE team_id = $1 AND learner_id = $2`, w.team, learner)
}

func (w marksWorld) assess(learner int64, lines ...map[string]any) (int, map[string]any) {
	return w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", w.attempt(learner)),
		map[string]any{"outcome": "assessed", "feedback": "Read my notes.", "criteria": lines})
}

// total is what the assessment that stands gives a learner, -1 where none stands.
func (w marksWorld) total(learner int64) int64 {
	return w.scalar(`SELECT COALESCE((SELECT sum(c.marks) FROM activity_assessments a JOIN activity_assessment_criteria c ON c.assessment_id = a.id
		WHERE a.attempt_id = $1 AND a.outcome = 'assessed' AND a.superseded_at IS NULL), -1)::bigint`, w.attempt(learner))
}

func (w marksWorld) assessThree(t *testing.T) {
	t.Helper()
	for _, m := range []struct {
		who                                  int64
		contribution, reasoning, application int
	}{{w.amina, 3, 5, 4}, {w.joel, 4, 2, 1}, {w.ruth, 3, 6, 4}} {
		if code, body := w.assess(m.who, w.given("Contribution", m.contribution), w.given("Reasoning", m.reasoning), w.given("Application", m.application)); code != http.StatusCreated {
			t.Fatalf("assess = %d %v", code, body)
		}
	}
}

func (w marksWorld) wantTotals(t *testing.T, when string, amina, joel, ruth, sam int64) {
	t.Helper()
	for _, x := range []struct {
		name      string
		who, want int64
	}{{"Amina", w.amina, amina}, {"Joel", w.joel, joel}, {"Ruth", w.ruth, ruth}, {"Sam", w.sam, sam}} {
		if got := w.total(x.who); got != x.want {
			t.Errorf("%s, %s has %d, want %d", when, x.name, got, x.want)
		}
	}
}

func TestATeamsMarkIsGivenOnceAndCorrectedOnceForEveryone(t *testing.T) {
	w := newMarksWorld(t)
	if code, _ := w.assess(w.amina, w.given("Contribution", 3), w.given("Reasoning", 5), w.given("Application", 4)); code != http.StatusBadRequest {
		t.Errorf("assessing a member before the team's mark = %d, want 400", code)
	}
	if code, body := w.markTeam(5, ""); code != http.StatusOK || len(list(body["marks"])) != 1 {
		t.Fatalf("give the team's mark = %d %v", code, body)
	}
	w.assessThree(t)
	w.wantTotals(t, "marked", 17, 12, 18, -1)

	// Sam's own lines are untouched by the team's mark, and nothing says what Sam can do.
	if code, _ := w.assess(w.sam, w.given("Contribution", 0), w.given("Reasoning", 0), w.given("Application", 0)); code != http.StatusBadRequest {
		t.Errorf("assessing a member who gave nothing of their own = %d, want 400", code)
	}
	if n := w.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND source_kind = 'project'`, w.sam); n != 0 {
		t.Errorf("Sam has %d pieces of evidence", n)
	}

	if code, _ := w.markTeam(4, " "); code != http.StatusBadRequest {
		t.Errorf("changing the team's mark without a reason = %d, want 400", code)
	}
	told := w.w.Notes(w.joel, "grade")
	if code, body := w.markTeam(4, "The delivery cost was left out."); code != http.StatusOK {
		t.Fatalf("correct the team's mark = %d %v", code, body)
	}
	w.wantTotals(t, "corrected", 16, 11, 17, -1)
	if got := w.w.Notes(w.joel, "grade"); got != told+1 {
		t.Errorf("Joel was told %d times of the correction, want once", got-told)
	}
	// Each keeps the assessment it replaced; the evidence that counts is still one set for each outcome line.
	if n := w.scalar(`SELECT count(*) FROM activity_assessments a JOIN project_team_members m ON m.attempt_id = a.attempt_id
		WHERE m.team_id = $1 AND a.superseded_at IS NOT NULL AND a.supersedes_id IS NULL`, w.team); n != 3 {
		t.Errorf("%d first assessments are kept, want 3", n)
	}
	if n := w.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND source_kind = 'project' AND superseded_at IS NULL`, w.joel); n != 2 {
		t.Errorf("Joel has %d pieces of evidence that count, want 2", n)
	}

	// Sent again, the same mark changes nothing.
	if code, _ := w.markTeam(4, "The delivery cost was left out."); code != http.StatusOK || w.w.Notes(w.joel, "grade") != told+1 {
		t.Errorf("the same mark again = %d, Joel told %d times", code, w.w.Notes(w.joel, "grade")-told)
	}
	// Sam, assessed at last, takes the team's mark as it stands.
	w.projectCall(w.sam, http.MethodPut, w.project, "contribution/", map[string]any{"contribution": "I checked the arithmetic at home."})
	if code, body := w.assess(w.sam, w.given("Contribution", 2), w.given("Reasoning", 3), w.given("Application", 2)); code != http.StatusCreated {
		t.Fatalf("assess Sam = %d %v", code, body)
	}
	w.wantTotals(t, "with Sam", 16, 11, 17, 11)
}

func TestRegradingOneMemberLeavesTheOthersAndTheTeamsMark(t *testing.T) {
	w := newMarksWorld(t)
	w.markTeam(5, "")
	w.assessThree(t)
	correct := func(lines ...map[string]any) int {
		code, _ := w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", w.attempt(w.joel)),
			map[string]any{"reason": "I had missed a line of working.", "feedback": "Better than I first said.", "criteria": lines})
		return code
	}
	if code := correct(w.given("Contribution", 4), w.given("Reasoning", 4), w.given("Application", 1)); code != http.StatusCreated {
		t.Fatalf("correct Joel = %d", code)
	}
	w.wantTotals(t, "Joel regraded", 17, 14, 18, -1)
	// One member's page can't move the mark they all share.
	if code := correct(w.given("Team solution", 6), w.given("Contribution", 4), w.given("Reasoning", 4), w.given("Application", 1)); code != http.StatusBadRequest {
		t.Errorf("changing the team's mark from one member's page = %d, want 400", code)
	}
	if code := correct(w.given("Team solution", 5), w.given("Contribution", 4), w.given("Reasoning", 5), w.given("Application", 1)); code != http.StatusCreated {
		t.Errorf("sending the team's mark as it stands = %d, want 201", code)
	}
}

// The marking page of today sends a level on every line, so the first member's sets the team's.
func TestTheFirstMembersMarkingGivesTheTeamsMark(t *testing.T) {
	w := newMarksWorld(t)
	all := func(team int) []map[string]any {
		return []map[string]any{w.given("Team solution", team), w.given("Contribution", 3), w.given("Reasoning", 5), w.given("Application", 4)}
	}
	if code, body := w.assess(w.amina, all(5)...); code != http.StatusCreated {
		t.Fatalf("assess Amina = %d %v", code, body)
	}
	if code, _ := w.assess(w.joel, all(4)...); code != http.StatusBadRequest {
		t.Errorf("a second member with another team mark = %d, want 400", code)
	}
	if code, body := w.assess(w.joel, all(5)...); code != http.StatusCreated {
		t.Errorf("a second member with the same team mark = %d %v", code, body)
	}
}

func TestATeamsMarkIsForTheTeamsTeacherAndSaysNothingOfOneLearner(t *testing.T) {
	w := newMarksWorld(t)
	path := fmt.Sprintf("projects/%d/marks/", w.team)
	body := map[string]any{"criteria": []map[string]any{w.given("Team solution", 5)}}
	if code, _ := w.staff(w.outsider, http.MethodPost, path, body); code != http.StatusNotFound {
		t.Errorf("another school's teacher marking the team = %d, want 404", code)
	}
	for name, line := range map[string]map[string]any{"a member's own line": w.given("Reasoning", 5), "more than the line carries": w.given("Team solution", 7)} {
		if code, _ := w.staff(w.teacher2, http.MethodPost, path, map[string]any{"criteria": []map[string]any{line}}); code != http.StatusBadRequest {
			t.Errorf("%s as the team's mark = %d, want 400", name, code)
		}
	}
	w.markTeam(5, "")
	_, view := w.projectCall(w.amina, http.MethodGet, w.project, "", nil)
	if _, shown := teamOf(view)["marks"]; shown {
		t.Error("a member is sent the team's mark before their own work is assessed")
	}

	b := w.garden("group", false)
	rubric := b["rubric"].(map[string]any)
	rubric["criteria"].([]any)[0].(map[string]any)["aspect"] = "team"
	if code, _ := w.staff(w.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
		t.Errorf("a team's line tied to an outcome = %d, want 400", code)
	}
	b = w.garden("individual", false)
	b["rubric"].(map[string]any)["criteria"].([]any)[1].(map[string]any)["aspect"] = "team"
	if code, _ := w.staff(w.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
		t.Errorf("a team's line in a project done alone = %d, want 400", code)
	}
}

func TestAReturnedReportLosesTheTeamsMark(t *testing.T) {
	w := newMarksWorld(t)
	w.markTeam(5, "")
	if code, body := w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/return/", w.team), map[string]any{"feedback": "Add the delivery cost."}); code != http.StatusOK || len(list(body["marks"])) != 0 {
		t.Errorf("return the report = %d, marks %v", code, body["marks"])
	}
	if code, _ := w.markTeam(5, ""); code != http.StatusBadRequest {
		t.Errorf("marking a report that was sent back = %d, want 400", code)
	}
}

func TestAMembersQuestionAboutWhoDidWhatIsSettledBeforeTheMarks(t *testing.T) {
	w := newMarksWorld(t)
	w.markTeam(5, "")
	const words = "I did the table, not Amina."
	if code, body := w.projectCall(w.joel, http.MethodPost, w.project, "contribution/question/", map[string]string{"text": words}); code != http.StatusOK {
		t.Fatalf("ask = %d %v", code, body)
	}
	if code, _ := w.projectCall(w.joel, http.MethodPost, w.project, "contribution/question/", map[string]string{"text": "Again"}); code != http.StatusBadRequest {
		t.Errorf("a second question before the first is answered = %d, want 400", code)
	}
	_, mine := w.projectCall(w.joel, http.MethodGet, w.project, "", nil)
	_, others := w.projectCall(w.amina, http.MethodGet, w.project, "", nil)
	if len(list(mine["contribution_questions"])) != 1 || len(list(others["contribution_questions"])) != 0 {
		t.Errorf("Joel sees %v, Amina sees %v; the question is private", mine["contribution_questions"], others["contribution_questions"])
	}
	own := []map[string]any{w.given("Contribution", 3), w.given("Reasoning", 5), w.given("Application", 4)}
	if code, _ := w.assess(w.amina, own...); code != http.StatusBadRequest {
		t.Errorf("assessing while who did what is in question = %d, want 400", code)
	}
	_, team := w.staff(w.teacher2, http.MethodGet, fmt.Sprintf("projects/%d/", w.team), nil)
	asked := list(team["contribution_questions"])
	if len(asked) != 1 || asked[0]["text"] != words || num(asked[0]["learner_id"]) != w.joel {
		t.Fatalf("the teacher sees %v", asked)
	}
	answer := func(user int64, text string) int {
		code, _ := w.staff(user, http.MethodPost, fmt.Sprintf("projects/%d/contribution-questions/%d/", w.team, num(asked[0]["id"])), map[string]string{"text": text})
		return code
	}
	if code := answer(w.outsider, "No"); code != http.StatusNotFound {
		t.Errorf("another school's teacher answering = %d, want 404", code)
	}
	if code := answer(w.teacher2, " "); code != http.StatusBadRequest {
		t.Errorf("an empty answer = %d, want 400", code)
	}
	if code := answer(w.teacher2, "The version history shows you wrote the table. Your record says so now."); code != http.StatusOK {
		t.Fatalf("answer = %d", code)
	}
	if w.w.Notes(w.joel, "study") == 0 {
		t.Error("Joel was not told of the answer")
	}
	if code, body := w.assess(w.amina, own...); code != http.StatusCreated {
		t.Errorf("assessing once it is settled = %d %v", code, body)
	}
}

func TestTwoMembersMarkedAtOnceShareOneTeamMark(t *testing.T) {
	w := newMarksWorld(t)
	codes := make(chan int, 2)
	for who, team := range map[int64]int{w.amina: 5, w.joel: 4} {
		go func() {
			code, _ := w.assess(who, w.given("Team solution", team), w.given("Contribution", 3), w.given("Reasoning", 5), w.given("Application", 4))
			codes <- code
		}()
	}
	if a, b := <-codes, <-codes; a+b != http.StatusCreated+http.StatusBadRequest {
		t.Errorf("two different team marks at once = %d and %d, want one kept and one refused", a, b)
	}
}

// Once a member is assessed the team's milestones are closed: the marks stand on the work as it was then (audit A83).
func TestMilestonesCloseOnceTheProjectIsAssessed(t *testing.T) {
	w := newMarksWorld(t)
	milestones := milestoneIDs(second(w.staff(w.teacher2, http.MethodGet, fmt.Sprintf("%d/", w.project), nil)))
	review := func(milestone int64) (int, map[string]any) {
		return w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/milestones/%d/", w.team, milestone), map[string]string{"decision": "accepted", "feedback": "Good."})
	}
	if code, body := review(milestones[0]); code != http.StatusOK {
		t.Fatalf("review before any assessment = %d %v", code, body)
	}
	w.markTeam(5, "")
	w.assessThree(t)
	if code, body := review(milestones[1]); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "milestones are closed") {
		t.Errorf("review after the assessment = %d %v", code, body)
	}
}

// A finished project leaves the teacher's queue even where its milestones were never reviewed one by one: they are closed, so
// nothing could ever clear it (Android retest, 1 January 2027).
func TestAFinishedProjectWaitsForNobody(t *testing.T) {
	w := newMarksWorld(t)
	waiting := func() (teams int, onProject int64) {
		_, queue := w.staff(w.teacher2, http.MethodGet, "projects/", nil)
		for _, a := range list(second(w.staff(w.teacher2, http.MethodGet, "", nil))["results"]) {
			if num(a["id"]) == w.project {
				onProject = num(a["waiting"])
			}
		}
		return len(list(queue["results"])), onProject
	}
	if teams, n := waiting(); teams != 1 || n != 1 {
		t.Fatalf("before the marks %d teams wait and the project shows %d, want 1 and 1", teams, n)
	}
	w.markTeam(5, "")
	w.assessThree(t)
	w.staff(w.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/members/%d/defence/", w.team, w.sam), map[string]any{"text": "Away since Monday.", "given": false})
	if got := w.scalar(`SELECT count(*) FROM project_teams t JOIN project_milestone_work m ON m.team_id = t.id
		WHERE t.id = $1 AND t.status = 'completed' AND m.status = 'submitted'`, w.team); got == 0 {
		t.Fatal("the team should be finished with milestones nobody reviewed")
	}
	if teams, n := waiting(); teams != 0 || n != 0 {
		t.Errorf("once it is finished %d teams wait and the project shows %d, want none", teams, n)
	}
}

func second(_ int, body map[string]any) map[string]any { return body }
