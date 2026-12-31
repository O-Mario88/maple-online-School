package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// A learner's marked work goes on opening after they leave: to them, to read; to the teacher of the class they were in;
// and to the school's leaders (acceptance audit A72).
func TestMarkedWorkStaysOpenAfterTheLearnerLeaves(t *testing.T) {
	aw := newActivityWorld(t)
	head := aw.w.Person("institution", "headteacher", aw.school)
	classTeacher := aw.scalar(`SELECT teacher_id FROM classes_class WHERE id = $1`, aw.class)
	aw.exec(`UPDATE institutions_institutionmembership SET role = 'subject_teacher' WHERE user_id = $1`, classTeacher)
	attempt, withOutcome, without := aw.handedIn(t)
	marked := aw.scalar(`SELECT activity_id FROM activity_attempts WHERE id = $1`, attempt)
	path := fmt.Sprintf("activities/%d/", marked)
	second := aw.water(true)
	second["title"] = "Never started"
	_, made := aw.staff(aw.teacher2, http.MethodPost, "", second)
	unstarted := num(made["id"])
	assessed := map[string]any{"outcome": "assessed", "feedback": "Clear working.", "criteria": []map[string]any{
		{"criterion_id": withOutcome, "level": "demonstrating", "marks": 8}, {"criterion_id": without, "level": "developing"}}}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), assessed); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}

	aw.exec(`UPDATE classes_classenrollment SET status = 'suspended' WHERE student_id = $1`, aw.learner)
	aw.exec(`UPDATE institutions_institutionmembership SET status = 'suspended' WHERE user_id = $1`, aw.learner)
	aw.exec(`DELETE FROM account_setups WHERE account_id = $1`, aw.learner)

	code, view := aw.learnerCall(http.MethodGet, path, nil)
	if work, _ := view["attempt"].(map[string]any); code != http.StatusOK || work["status"] != "assessed" {
		t.Errorf("the learner reads their marked work = %d %v", code, view)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/reflection/", map[string]any{"reflection": "Later"}); code != http.StatusNotFound {
		t.Errorf("work left behind is read and not changed = %d", code)
	}
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", unstarted), nil); code != http.StatusNotFound {
		t.Errorf("work they never did = %d", code)
	}
	for who, user := range map[string]int64{"who made it": aw.teacher2, "the class's teacher": classTeacher, "a leader": head} {
		code, queue := aw.staff(user, http.MethodGet, fmt.Sprintf("%d/submissions/", marked), nil)
		if code != http.StatusOK || len(list(queue["results"])) != 1 {
			t.Errorf("%s finds the work in the class's list = %d %v", who, code, queue)
		}
		if code, body := aw.staff(user, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); code != http.StatusOK {
			t.Errorf("%s opens the marked work = %d %v", who, code, body)
		}
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher = %d", code)
	}
}
