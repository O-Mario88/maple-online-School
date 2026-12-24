package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// rule is a follow-up rule as the teacher's form sends it.
func rule(task any, more map[string]any) map[string]any {
	out := map[string]any{"on": true, "task_id": task, "purpose": "reassessment", "category": "independent",
		"receivers": "performance", "below": 60, "rules": []string{"calculation"}, "retention": true}
	for k, v := range more {
		out[k] = v
	}
	return out
}

// ruled writes Sharing water fairly with its first criterion marking Solve and a follow-up rule.
func (fw followUpWorld) ruled(t *testing.T, r map[string]any) (int64, [2]int64, map[string]any) {
	t.Helper()
	body := fw.water(true)
	body["title"] = "Sharing the tank"
	criteria := body["rubric"].(map[string]any)["criteria"].([]any)
	criteria[0].(map[string]any)["part"] = "solve"
	body["follow_up_rule"] = r
	code, out := fw.staff(fw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("an activity with a follow-up rule = %d %v", code, out)
	}
	c := list(out["rubric"].(map[string]any)["criteria"])
	return num(out["id"]), [2]int64{num(c[0]["id"]), num(c[1]["id"])}, out
}

// marked has the learner hand in the work and the teacher give each criterion a level and marks.
func (fw followUpWorld) marked(t *testing.T, learner, activity int64, criteria [2]int64, level string, marks int) int64 {
	t.Helper()
	attempt := fw.does(t, learner, activity)
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), map[string]any{
		"outcome": "assessed", "feedback": "Read.", "criteria": []map[string]any{
			{"criterion_id": criteria[0], "level": level, "marks": marks},
			{"criterion_id": criteria[1], "level": "demonstrating", "marks": 5}}}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	return attempt
}

func (fw followUpWorld) candidates(t *testing.T, activity int64) map[string]any {
	t.Helper()
	code, out := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("%d/follow-up-candidates/", activity), nil)
	if code != http.StatusOK {
		t.Fatalf("candidates = %d %v", code, out)
	}
	return out
}

func reasonKeys(c map[string]any) string {
	keys := []string{}
	for _, r := range list(c["reasons"]) {
		keys = append(keys, fmt.Sprint(r["rule"]))
	}
	return strings.Join(keys, ",")
}

// The teacher says with the activity what should follow it. Once work is marked, Maple names who meets the rule and
// why, with the work each already has; nothing is scheduled until the teacher confirms, and the first mark stands.
func TestAFollowUpRuleProposesLearnersAndTheTeacherConfirms(t *testing.T) {
	fw := newFollowUpWorld(t)
	other := fw.classmate(t)
	id, criteria, out := fw.ruled(t, rule(fw.task, nil))
	if r, _ := out["follow_up_rule"].(map[string]any); num(r["task_id"]) != fw.task || r["purpose"] != "reassessment" || num(r["below"]) != 60 || r["retention"] != true {
		t.Fatalf("the rule as read back = %v", out["follow_up_rule"])
	}
	// No learner is told the rule.
	_, page := fw.as(fw.learner, http.MethodGet, fmt.Sprintf("activities/%d/", id), nil)
	if strings.Contains(fmt.Sprint(page), "receivers") || strings.Contains(fmt.Sprint(page), "Sharing the bean harvest") {
		t.Errorf("a learner reads the follow-up rule: %v", page)
	}

	weak := fw.marked(t, fw.learner, id, criteria, "further_practice", 2)
	got := fw.candidates(t, id)
	if num(got["assessed"]) != 1 || len(list(got["candidates"])) != 1 {
		t.Fatalf("with one piece marked = %v", got)
	}
	strong := fw.marked(t, other, id, criteria, "demonstrating", 9)
	got = fw.candidates(t, id)
	rows := list(got["candidates"])
	if len(rows) != 2 || num(rows[0]["attempt_id"]) != weak || reasonKeys(rows[0]) != "below,calculation" ||
		num(rows[1]["attempt_id"]) != strong || reasonKeys(rows[1]) != "" {
		t.Fatalf("who is proposed = %v", rows)
	}
	if first := list(rows[0]["reasons"])[0]; first["detail"] != "7 of 15 marks, below 60%" || first["action"] != "Targeted exercise" {
		t.Errorf("the reason = %v", first)
	}
	if task, _ := got["task"].(map[string]any); task["title"] != "Sharing the bean harvest" {
		t.Errorf("the task = %v", got["task"])
	}
	if len(list(got["shared"])) != 0 {
		t.Errorf("two pieces of work are no class: %v", got["shared"])
	}
	if ups := fw.followUps(t, weak); len(ups) != 0 {
		t.Fatalf("a rule scheduled work by itself: %v", ups)
	}

	// Asked for Maple's own recommendation, it reads the outcome's whole record, not the marks alone.
	set := fmt.Sprintf("%d/follow-up-rule/", id)
	if code, body := fw.staff(fw.teacher2, http.MethodPut, set, rule(fw.task, map[string]any{"receivers": "recommended"})); code != http.StatusOK {
		t.Fatalf("ask for Maple's recommendation = %d %v", code, body)
	}
	if rows := list(fw.candidates(t, id)["candidates"]); num(rows[0]["attempt_id"]) != weak || reasonKeys(rows[0]) != "latest" || reasonKeys(rows[1]) != "" {
		t.Errorf("Maple recommends = %v", rows)
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPut, set, rule(fw.task, nil)); code != http.StatusOK {
		t.Fatalf("back to the teacher's rule = %d %v", code, body)
	}

	// Nobody outside the school reads or confirms it, and a learner cannot.
	path := fmt.Sprintf("%d/follow-up-candidates/", id)
	confirm := map[string]any{"attempt_ids": []int64{weak}}
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		if code, _ := fw.staff(fw.outsider, method, path, confirm); code != http.StatusNotFound {
			t.Errorf("another school's teacher, %s = %d", method, code)
		}
		if code, _ := fw.staff(fw.learner, method, path, confirm); code != http.StatusNotFound && code != http.StatusForbidden {
			t.Errorf("a learner, %s = %d", method, code)
		}
	}
	// Work on another activity is not this one's, and one refusal schedules nobody.
	elsewhere := fw.does(t, fw.learner, fw.source)
	fw.assess(t, elsewhere, fw.criteria, "developing")
	if code, body := fw.staff(fw.teacher2, http.MethodPost, path, map[string]any{"attempt_ids": []int64{weak, elsewhere}}); code != http.StatusNotFound {
		t.Errorf("confirming another activity's work = %d %v", code, body)
	}
	if ups := fw.followUps(t, weak); len(ups) != 0 {
		t.Fatalf("a refused confirmation scheduled some: %v", ups)
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, path, map[string]any{"attempt_ids": []int64{}}); code != http.StatusBadRequest {
		t.Errorf("confirming nobody = %d %v", code, body)
	}

	before := fw.scalar(`SELECT coalesce(sum(r.marks), 0)::bigint FROM activity_assessment_criteria r JOIN activity_assessments x ON x.id = r.assessment_id WHERE x.attempt_id = $1`, weak)
	code, after := fw.staff(fw.teacher2, http.MethodPost, path, confirm)
	if code != http.StatusCreated {
		t.Fatalf("confirm = %d %v", code, after)
	}
	ups := fw.followUps(t, weak)
	if len(ups) != 1 || ups[0]["purpose"] != "reassessment" || num(ups[0]["activity"].(map[string]any)["id"]) != fw.task {
		t.Fatalf("the confirmed follow-up = %v", ups)
	}
	if now := list(after["candidates"])[0]; now["scheduled"] != true || num(now["open_work"]) != num(rows[0]["open_work"])+1 {
		t.Errorf("after confirming = %v, before = %v", now, rows[0])
	}
	if marks := fw.scalar(`SELECT coalesce(sum(r.marks), 0)::bigint FROM activity_assessment_criteria r JOIN activity_assessments x ON x.id = r.assessment_id WHERE x.attempt_id = $1`, weak); marks != before {
		t.Errorf("the first mark moved from %d to %d", before, marks)
	}
	// Twice is refused, and says whose.
	if code, body := fw.staff(fw.teacher2, http.MethodPost, path, confirm); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body), ": ") {
		t.Errorf("confirming twice = %d %v", code, body)
	}

	// Done well, it proposes a check for retention.
	fw.window(num(ups[0]["id"]), "-1 hour", "6 days")
	done := fw.does(t, fw.learner, fw.task)
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", done), map[string]any{"outcome": "assessed", "feedback": "Well done.",
		"criteria": []map[string]any{{"criterion_id": fw.taskCrit[0], "level": "demonstrating"}, {"criterion_id": fw.taskCrit[1], "level": "demonstrating"}}}); code != http.StatusCreated {
		t.Fatalf("assess the follow-up = %d %v", code, body)
	}
	if row := list(fw.candidates(t, id)["candidates"])[0]; reasonKeys(row) != "below,calculation,retention" {
		t.Errorf("after a follow-up done well = %v", row)
	}
}

// What Go refuses of a rule, and that a teacher may change it once learners have begun.
func TestAFollowUpRuleNamesATaskThatFitsAndCanChangeAfterLearnersBegin(t *testing.T) {
	fw := newFollowUpWorld(t)
	for name, r := range map[string]map[string]any{
		"a class activity as its task": rule(fw.source, nil),
		"no task":                      rule(nil, nil),
		"an unknown task":              rule(int64(1)<<40, nil),
		"an unknown rule":              rule(fw.task, map[string]any{"rules": []string{"typing_speed"}}),
	} {
		body := fw.water(true)
		body["follow_up_rule"] = r
		if code, out := fw.staff(fw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	// A draft keeps a rule still being written.
	draft := fw.water(false)
	draft["follow_up_rule"] = map[string]any{"on": true}
	if code, out := fw.staff(fw.teacher2, http.MethodPost, "", draft); code != http.StatusCreated || out["follow_up_rule"] == nil {
		t.Errorf("a draft's rule = %d %v", code, out["follow_up_rule"])
	}

	fw.does(t, fw.learner, fw.source)
	path := fmt.Sprintf("%d/follow-up-rule/", fw.source)
	if code, out := fw.staff(fw.teacher2, http.MethodPut, path, rule(fw.task, map[string]any{"receivers": "recommended"})); code != http.StatusOK ||
		out["follow_up_rule"].(map[string]any)["receivers"] != "recommended" {
		t.Errorf("a rule set after a learner began = %d %v", code, out)
	}
	if code, _ := fw.staff(fw.outsider, http.MethodPut, path, rule(fw.task, nil)); code != http.StatusNotFound {
		t.Errorf("another school's teacher set the rule: %d", code)
	}
	if code, out := fw.staff(fw.teacher2, http.MethodPut, path, map[string]any{"on": false}); code != http.StatusOK || out["follow_up_rule"] != nil {
		t.Errorf("the rule turned off = %d %v", code, out["follow_up_rule"])
	}
}

// Half the class low on a criterion is put to the teacher as something to teach again.
func TestADifficultyHalfTheClassSharesIsPutToTheTeacher(t *testing.T) {
	fw := newFollowUpWorld(t)
	id, criteria, _ := fw.ruled(t, rule(fw.task, map[string]any{"receivers": "manual", "below": nil, "rules": []string{}}))
	learners := []int64{fw.learner}
	for range 4 {
		learners = append(learners, fw.classmate(t))
	}
	for i, l := range learners {
		level := "demonstrating"
		if i < 3 {
			level = "further_practice"
		}
		fw.marked(t, l, id, criteria, level, 5)
	}
	got := fw.candidates(t, id)
	shared := list(got["shared"])
	if len(shared) != 1 || shared[0]["criterion"] != "Compares fractions" || num(shared[0]["learners"]) != 3 || num(shared[0]["of"]) != 5 {
		t.Errorf("the class's difficulty = %v", shared)
	}
	for _, c := range list(got["candidates"]) {
		if reasonKeys(c) != "" {
			t.Errorf("a teacher who picks the learners is proposed %v", c)
		}
	}
}

// A template is its teacher's own, holds the whole form, and is met by no learner.
func TestATeacherKeepsTheirOwnActivityTemplates(t *testing.T) {
	fw := newFollowUpWorld(t)
	keep := map[string]any{"title": " Buying and selling ", "kind": "integration", "form": map[string]any{"title": "Maize or beans?", "tasks": []string{"Compare"}}}
	code, out := fw.staff(fw.teacher2, http.MethodPost, "templates/", keep)
	if code != http.StatusCreated || out["title"] != "Buying and selling" {
		t.Fatalf("keep a template = %d %v", code, out)
	}
	path := fmt.Sprintf("templates/%d/", num(out["id"]))
	if code, one := fw.staff(fw.teacher2, http.MethodGet, path, nil); code != http.StatusOK || one["form"].(map[string]any)["title"] != "Maize or beans?" {
		t.Errorf("read it = %d %v", code, one)
	}
	if _, all := fw.staff(fw.teacher2, http.MethodGet, "templates/", nil); len(list(all["results"])) != 1 || list(all["results"])[0]["form"] != nil {
		t.Errorf("the list = %v", all)
	}
	// Another teacher of the same school has their own.
	if _, all := fw.staff(fw.teacher, http.MethodGet, "templates/", nil); len(list(all["results"])) != 0 {
		t.Errorf("a colleague's list = %v", all)
	}
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		if code, _ := fw.staff(fw.teacher, method, path, nil); code != http.StatusNotFound {
			t.Errorf("a colleague, %s = %d", method, code)
		}
	}
	if code, _ := fw.staff(fw.learner, http.MethodPost, "templates/", keep); code != http.StatusForbidden && code != http.StatusNotFound {
		t.Errorf("a learner keeping a template = %d", code)
	}
	for name, body := range map[string]map[string]any{
		"no name":         {"title": " ", "kind": "integration", "form": keep["form"]},
		"an unknown kind": {"title": "A", "kind": "quiz", "form": keep["form"]},
		"no form":         {"title": "A", "kind": "integration"},
		"a list":          {"title": "A", "kind": "integration", "form": []int{1}},
	} {
		if code, out := fw.staff(fw.teacher2, http.MethodPost, "templates/", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	if code, _ := fw.staff(fw.teacher2, http.MethodDelete, path, nil); code != http.StatusOK {
		t.Errorf("remove it = %d", code)
	}
	if code, _ := fw.staff(fw.teacher2, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("read it once removed = %d", code)
	}
}
