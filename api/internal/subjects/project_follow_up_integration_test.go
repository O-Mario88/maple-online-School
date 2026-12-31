package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// A strong group answer and a weak one alone: Joel's group had five of six, and Joel three of ten on what he showed
// himself. He is checked on his own afterwards, against his own lines, on a task he has not met (audit F-68, S14, S17).
func TestAMemberOfAGroupIsCheckedOnTheirOwnAfterwards(t *testing.T) {
	w := newMarksWorld(t)
	fw := followUpWorld{activityWorld: w.activityWorld}
	body := fw.harvest()
	line := body["rubric"].(map[string]any)["criteria"].([]any)[0].(map[string]any)
	line["name"], line["max_marks"] = "Reasoning", 10
	_, task := fw.staff(fw.teacher2, http.MethodPost, "", body)
	criteria := list(task["rubric"].(map[string]any)["criteria"])
	fw.task, fw.taskCrit = num(task["id"]), [2]int64{num(criteria[0]["id"]), num(criteria[1]["id"])}
	joels := w.attempt(w.joel)

	if code, _ := fw.schedule(joels, map[string]any{"activity_id": fw.task}); code != http.StatusBadRequest {
		t.Errorf("a check on work not yet assessed = %d, want 400", code)
	}
	w.markTeam(5, "")
	w.assessThree(t)
	if code, _ := fw.schedule(w.attempt(w.sam), map[string]any{"activity_id": fw.task}); code != http.StatusBadRequest {
		t.Errorf("a check on Sam, who is not assessed = %d, want 400", code)
	}
	if code, plan := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/follow-up-plan/", joels), nil); code != http.StatusOK {
		t.Errorf("a follow-up plan for a member = %d %v", code, plan)
	}
	if code, out := fw.schedule(joels, map[string]any{"activity_id": fw.task, "purpose": "reassessment"}); code != http.StatusCreated {
		t.Fatalf("schedule Joel's check = %d %v", code, out)
	}
	fw.window(num(fw.followUps(t, joels)[0]["id"]), "-1 hour", "6 days")
	if mine := fw.listed(t, w.joel); len(mine) != 1 {
		t.Fatalf("Joel's checks once open = %v", mine)
	}
	if n := len(fw.listed(t, w.amina)); n != 0 {
		t.Errorf("Amina is told of %d checks; it is Joel's alone", n)
	}
	done := fw.does(t, w.joel, fw.task)
	if code, out := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", done), map[string]any{"outcome": "assessed", "feedback": "Clear now.",
		"criteria": []map[string]any{{"criterion_id": fw.taskCrit[0], "level": "demonstrating", "marks": 8}, {"criterion_id": fw.taskCrit[1], "level": "demonstrating", "marks": 5}}}); code != http.StatusCreated {
		t.Fatalf("assess the check = %d %v", code, out)
	}
	seen, _ := fw.followUps(t, joels)[0]["comparison"].(map[string]any)
	first, _ := seen["first"].(map[string]any)
	if num(first["marks"]) != 3 || num(first["max"]) != 10 || first["support"] != "group" {
		t.Errorf("the first work = %v, want Joel's own 3 of 10, done in a group", first)
	}
	if rows := list(seen["criteria"]); len(rows) != 1 || rows[0]["name"] != "Reasoning" || num(rows[0]["first_percent"]) != 33 || num(rows[0]["follow_up_percent"]) != 80 {
		t.Errorf("lines both name = %v", rows)
	}
	w.wantTotals(t, "after Joel's check", 17, 12, 18, -1)
}
