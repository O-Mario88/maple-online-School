package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// classmate is another learner of the same class and subject as the world's learner.
func (aw activityWorld) classmate(t *testing.T) int64 {
	t.Helper()
	other := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, other)
	aw.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`, other, aw.track, aw.level)
	aw.exec(`INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2)`, other, aw.maths)
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM account_setups WHERE account_id = $1`, other)
	})
	return other
}

// A teacher gives an activity its guidance: how much support the work has (guided, independent or exam) and, for
// guided work, a prompt for each of the four steps Understand, Plan, Solve and Reflect (docs/learning-framework.md,
// section 4, steps 4 and 5). Guidance is published in versions and never changed: a learner who has started stays
// on the version they started with, and a learner who starts later gets the newest.
func TestAnActivitysGuidanceIsPublishedInVersionsAndWorkStaysOnItsOwn(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	id := num(created["id"])
	bind := func(user int64, body map[string]any) (int, map[string]any) {
		return aw.staff(user, http.MethodPost, fmt.Sprintf("%d/guidance/", id), body)
	}
	open := func(learner int64) map[string]any {
		_, view := aw.w.Call(learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, id), nil)
		return view
	}
	guided := map[string]any{"mode": "guided", "playbook_allowed": true, "prompts": map[string]string{
		"understand": "Which limits matter?", "plan": "How will you compare the families?", "solve": "Show your calculations."}}

	if g := open(aw.learner)["guidance"]; g != nil {
		t.Fatalf("an activity with no guidance shows %v", g)
	}
	if code, body := bind(aw.teacher2, map[string]any{"mode": "with help"}); code != http.StatusBadRequest {
		t.Errorf("guidance with an unknown level of support = %d %v", code, body)
	}
	if code, body := bind(aw.teacher2, map[string]any{"mode": "exam", "prompts": map[string]string{"solve": "Start with the costs."}}); code != http.StatusBadRequest {
		t.Errorf("prompts on work done under exam conditions = %d %v", code, body)
	}
	if code, body := bind(aw.teacher2, map[string]any{"mode": "exam", "playbook_allowed": true}); code != http.StatusBadRequest {
		t.Errorf("notes open during work done under exam conditions = %d %v", code, body)
	}
	if code, _ := bind(aw.outsider, guided); code != http.StatusNotFound {
		t.Errorf("another school's teacher publishing guidance = %d", code)
	}
	if code, _ := bind(aw.learner, guided); code != http.StatusNotFound && code != http.StatusForbidden {
		t.Errorf("a learner publishing guidance = %d", code)
	}
	code, first := bind(aw.teacher2, guided)
	if code != http.StatusCreated || num(first["binding_version"]) != 1 || first["mode"] != "guided" {
		t.Fatalf("publish guidance = %d %v", code, first)
	}

	// Before starting, the learner reads the newest guidance: four steps under Maple's labels, with the prompts.
	before, _ := open(aw.learner)["guidance"].(map[string]any)
	steps := list(before["steps"])
	if num(before["binding_version"]) != 1 || before["mode"] != "guided" || before["playbook_allowed"] != true || len(steps) != 4 {
		t.Fatalf("the guidance a learner reads = %v", before)
	}
	want := [][3]string{{"understand", "Understand", "Which limits matter?"}, {"plan", "Plan", "How will you compare the families?"},
		{"solve", "Solve", "Show your calculations."}, {"reflect", "Reflect", ""}}
	for i, w := range want {
		if steps[i]["key"] != w[0] || steps[i]["label"] != w[1] || steps[i]["prompt"] != w[2] {
			t.Errorf("step %d = %v, want %v", i+1, steps[i], w)
		}
	}
	if steps[0]["availability"] != "always" || steps[3]["availability"] != "after_return_or_assessment" {
		t.Errorf("when the steps open = %v and %v", steps[0]["availability"], steps[3]["availability"])
	}

	// The learner starts, and writes what they understand the task to be.
	path := fmt.Sprintf("activities/%d/", id)
	code, saved := aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"understanding": "  600 litres a day is the limit.  ", "plan": "Count people."})
	if work, _ := saved["attempt"].(map[string]any); code != http.StatusOK || work["understanding"] != "600 litres a day is the limit." {
		t.Fatalf("saving the Understand step = %d %v", code, saved["attempt"])
	}
	// A device that does not know the Understand step saves the rest and leaves it as it was.
	code, saved = aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"plan": "Count people, then share."})
	if work, _ := saved["attempt"].(map[string]any); code != http.StatusOK || work["understanding"] != "600 litres a day is the limit." || work["plan"] != "Count people, then share." {
		t.Errorf("a save without the Understand step = %d %v", code, saved["attempt"])
	}

	// The teacher publishes new guidance: the same task done independently, with no prompts.
	code, second := bind(aw.teacher2, map[string]any{"mode": "independent", "playbook_allowed": true})
	if code != http.StatusCreated || num(second["binding_version"]) != 2 {
		t.Fatalf("publish the second guidance = %d %v", code, second)
	}
	mine, _ := open(aw.learner)["guidance"].(map[string]any)
	if num(mine["binding_version"]) != 1 || mine["mode"] != "guided" || list(mine["steps"])[0]["prompt"] != "Which limits matter?" {
		t.Errorf("work already started moved to new guidance: %v", mine)
	}
	other := aw.classmate(t)
	theirs, _ := open(other)["guidance"].(map[string]any)
	if num(theirs["binding_version"]) != 2 || theirs["mode"] != "independent" || list(theirs["steps"])[0]["prompt"] != "" {
		t.Errorf("a learner who has not started reads %v, want the second guidance", theirs)
	}
	if code, started := aw.w.Call(other, http.MethodPost, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/attempt/", aw.class, id), nil); code != http.StatusOK ||
		num(started["guidance"].(map[string]any)["binding_version"]) != 2 {
		t.Errorf("a learner who starts now = %d %v, want the second guidance", code, started["guidance"])
	}

	// The teacher reads the guidance in force and how many versions there have been; the learner's page never
	// carries the teacher's notes.
	code, current := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("%d/guidance/", id), nil)
	if g, _ := current["current"].(map[string]any); code != http.StatusOK || num(g["binding_version"]) != 2 || num(current["versions"]) != 2 {
		t.Errorf("the teacher's read of the guidance = %d %v", code, current)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("%d/guidance/", id), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher reading the guidance = %d", code)
	}
	if notes := open(aw.learner)["activity"].(map[string]any)["teacher_notes"]; notes != "" {
		t.Errorf("the learner's page carries the teacher's notes: %v", notes)
	}
	if n := aw.scalar(`SELECT count(*) FROM activity_guidance WHERE activity_id = $1`, id); n != 2 {
		t.Errorf("guidance versions kept = %d, want 2", n)
	}
}
