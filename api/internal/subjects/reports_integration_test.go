package subjects

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// A parent's report of their child's progress and a teacher's next steps for a class (docs/curriculum-cbc.md, 7d;
// specification §32, §53, §88).

func (aw activityWorld) support(user int64) (int, map[string]any) {
	return aw.w.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/teacher/classes/%d/support/", aw.class), nil)
}

func TestAParentReadsTheirChildsProgressAndNothingOfTheirsAlone(t *testing.T) {
	aw := newActivityWorld(t)
	parent := aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(parent, aw.learner, "approved")
	waiting := aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(waiting, aw.learner, "pending")
	aw.doWater(t, "further_practice", "Compare with a common denominator first.")

	code, page := aw.w.Call(parent, http.MethodGet, "/api/v1/parent/progress/", nil)
	children := list(page["children"])
	if code != http.StatusOK || len(children) != 1 {
		t.Fatalf("parent progress = %d %v", code, page)
	}
	child := children[0]
	if num(child["learner"].(map[string]any)["id"]) != aw.learner {
		t.Errorf("the report is for someone else: %v", child["learner"])
	}
	maths := subjectNamed(child, fmt.Sprintf("class-%d", aw.class))
	if o := measure(maths, "outcomes"); maths == nil || num(o["further_practice"]) != 1 || num(o["of"]) != 2 {
		t.Errorf("the subject's competency measure = %v", maths)
	}
	work := list(child["work"])
	if len(work) != 1 || work[0]["state"] != "assessed" || work[0]["levels"] == nil {
		t.Errorf("work = %v, want the water activity assessed with its levels", work)
	}
	if fb := list(child["feedback"]); len(fb) != 1 || fb[0]["feedback"] != "Compare with a common denominator first." {
		t.Errorf("feedback = %v", fb)
	}
	if support := list(child["support"]); len(support) != 1 || support[0]["reason"] != "further_practice" {
		t.Errorf("areas requiring support = %v", support)
	}
	raw, _ := json.Marshal(child)
	if _, hasSkills := child["skills"]; hasSkills || strings.Contains(string(raw), "Next time I will show every step.") {
		t.Errorf("the report carries the child's skills or reflection: %s", raw)
	}

	if _, page := aw.w.Call(waiting, http.MethodGet, "/api/v1/parent/progress/", nil); len(list(page["children"])) != 0 {
		t.Errorf("a parent whose link is not approved reads a child: %v", page)
	}
	for who, user := range map[string]int64{"the learner": aw.learner, "a teacher": aw.teacher} {
		if code, _ := aw.w.Call(user, http.MethodGet, "/api/v1/parent/progress/", nil); code != http.StatusForbidden {
			t.Errorf("%s reading the parent report = %d", who, code)
		}
	}
}

func TestTheClassTeacherReadsWhoNeedsSupportOnEachOutcome(t *testing.T) {
	aw := newActivityWorld(t)
	// The library world's teacher teaches the class; give them a real school role, as insights.ManagedClass asks.
	aw.exec(`UPDATE institutions_institutionmembership SET role = 'class_teacher' WHERE user_id = $1`, aw.teacher)
	aw.doWater(t, "developing", "Nearly there.")
	_, fractions := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	learner := aw.scalarText(`SELECT full_name FROM accounts_user WHERE id = $1`, aw.learner)

	code, page := aw.support(aw.teacher)
	if code != http.StatusOK || num(page["learners"]) != 1 {
		t.Fatalf("support = %d %v", code, page)
	}
	if a := page["assessed"].(map[string]any); num(a["done"]) != 1 || num(a["of"]) != 2 {
		t.Errorf("assessed = %v, want 1 of the class's 2 outcomes", a)
	}
	outcomes := list(page["outcomes"])
	if len(outcomes) != 1 || outcomes[0]["outcome"].(map[string]any)["code"] != "F2" {
		t.Fatalf("outcomes = %v", outcomes)
	}
	developing := list(outcomes[0]["developing"])
	if len(developing) != 1 || developing[0]["name"] != learner {
		t.Errorf("developing = %v", developing)
	}
	if ex, _ := outcomes[0]["exercise"].(map[string]any); ex == nil || num(ex["id"]) != num(fractions["id"]) {
		t.Errorf("the exercise on the outcome = %v", outcomes[0]["exercise"])
	}
	if ls := list(page["to_support"]); len(ls) != 1 || num(ls[0]["developing"]) != 1 {
		t.Errorf("to support = %v", ls)
	}

	leader := aw.w.Person("teacher", "headteacher", aw.school)
	if code, _ := aw.support(leader); code != http.StatusOK {
		t.Errorf("the school's headteacher reading the class = %d", code)
	}
	for who, user := range map[string]int64{"another school's teacher": aw.outsider, "the learner": aw.learner,
		"a subject teacher who does not teach the class": aw.teacher2} {
		if code, _ := aw.support(user); code != http.StatusNotFound {
			t.Errorf("%s reading the class = %d", who, code)
		}
	}
}
