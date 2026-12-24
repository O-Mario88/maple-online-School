package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// Once a follow-up task is assessed the teacher reads it beside the first work (Edwin's marking workspace of 24
// December 2026, section 12): the marks each assessment that stands gave as a percentage of the marks carried, for
// the two pieces of work and for each criterion both rubrics name, with the support each was done with, because a
// comparison is only fair where the support was alike. The teacher then records one decision, which is kept with
// who made it and when, and told in the work's history. None of it is sent to the learner.
func TestATeacherComparesAFollowUpWithTheFirstWorkAndDecides(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	mark := func(work int64, criteria [2]int64, first, second int) {
		t.Helper()
		results := []map[string]any{{"criterion_id": criteria[0], "level": "developing", "marks": first}, {"criterion_id": criteria[1], "level": "developing", "marks": second}}
		if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", work),
			map[string]any{"outcome": "assessed", "feedback": "Read.", "criteria": results}); code != http.StatusCreated {
			t.Fatalf("assess = %d %v", code, body)
		}
	}
	mark(attempt, fw.criteria, 6, 3)
	code, scheduled := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, scheduled)
	}
	id := num(fw.followUps(t, attempt)[0]["id"])
	decide := func(user int64, decision string) (int, map[string]any) {
		return fw.staff(user, http.MethodPost, fmt.Sprintf("follow-ups/%d/decision/", id), map[string]any{"decision": decision})
	}
	fw.window(id, "-1 hour", "6 days")
	work := fw.does(t, fw.learner, fw.task)

	// Handed in and not yet assessed: nothing to compare, and nothing to decide from.
	if up := fw.followUps(t, attempt)[0]; up["comparison"] != nil || up["decision"] != "" || up["decided_at"] != nil {
		t.Errorf("before the task is assessed: %v", up)
	}
	if code, body := decide(fw.teacher2, "confirm_proficiency"); code != http.StatusBadRequest {
		t.Errorf("deciding before the task is assessed = %d %v", code, body)
	}

	mark(work, fw.taskCrit, 9, 4)
	up := fw.followUps(t, attempt)[0]
	seen, _ := up["comparison"].(map[string]any)
	if seen == nil {
		t.Fatalf("the assessed follow-up carries no comparison: %v", up)
	}
	first, _ := seen["first"].(map[string]any)
	after, _ := seen["follow_up"].(map[string]any)
	if num(first["marks"]) != 9 || num(first["max"]) != 15 || num(first["percent"]) != 60 || first["support"] != "unknown" {
		t.Errorf("the first work = %v, want 9 of 15, 60%%, support unknown", first)
	}
	if num(after["marks"]) != 13 || num(after["max"]) != 15 || num(after["percent"]) != 87 || after["support"] != "independent" {
		t.Errorf("the follow-up = %v, want 13 of 15, 87%%, done independently", after)
	}
	rows := list(seen["criteria"])
	if len(rows) != 2 || rows[0]["name"] != "Compares fractions" || num(rows[0]["first_percent"]) != 60 || num(rows[0]["follow_up_percent"]) != 90 ||
		rows[1]["name"] != "Communicates the plan" || num(rows[1]["first_percent"]) != 60 || num(rows[1]["follow_up_percent"]) != 80 {
		t.Errorf("each criterion both rubrics name = %v", rows)
	}

	// The decision: only one of the six, only by someone who may assess the work, and only once.
	if code, body := decide(fw.teacher2, "promote"); code != http.StatusBadRequest {
		t.Errorf("a decision that is not one of the six = %d %v", code, body)
	}
	if code, body := decide(fw.outsider, "confirm_proficiency"); code != http.StatusNotFound {
		t.Errorf("someone who may not assess the work deciding = %d %v", code, body)
	}
	code, answer := decide(fw.teacher2, "confirm_proficiency")
	if code != http.StatusOK || num(answer["id"]) != attempt {
		t.Fatalf("decide = %d %v", code, answer)
	}
	if ups := list(answer["follow_ups"]); len(ups) != 1 || ups[0]["decision"] != "confirm_proficiency" || ups[0]["decided_at"] == nil {
		t.Errorf("the decision on the follow-up = %v", ups)
	}
	told := false
	for _, e := range list(answer["history"]) {
		if e["kind"] == "follow_up_decided" && e["title"] == "confirm_proficiency" && e["by"] != "" {
			told = true
		}
	}
	if !told {
		t.Errorf("the history does not tell the decision: %v", answer["history"])
	}
	if code, body := decide(fw.teacher2, "continue_intervention"); code != http.StatusBadRequest {
		t.Errorf("deciding a second time = %d %v", code, body)
	}

	// The learner's read of the follow-up carries neither.
	for _, theirs := range fw.listed(t, fw.learner) {
		if _, has := theirs["comparison"]; has {
			t.Errorf("the learner is sent the comparison: %v", theirs)
		}
		if _, has := theirs["decision"]; has {
			t.Errorf("the learner is sent the teacher's decision: %v", theirs)
		}
	}
}
