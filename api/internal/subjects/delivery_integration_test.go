package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// A school's curriculum delivery for its leaders (docs/curriculum-cbc.md, 7e; specification §54).

func (aw activityWorld) delivery(user, school int64, rest string) (int, map[string]any) {
	return aw.w.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/curriculum/schools/%d/delivery/%s", school, rest), nil)
}

func classRow(page map[string]any, class int64) map[string]any {
	for _, c := range list(page["classes"]) {
		if num(c["class"].(map[string]any)["id"]) == class {
			return c
		}
	}
	return nil
}

func TestASchoolsLeadersReadItsCurriculumDeliveryClassByClass(t *testing.T) {
	aw := newActivityWorld(t)
	aw.exec(`UPDATE lessons_lesson SET scheduled_at = now() - interval '1 day' WHERE id = $1`, aw.lessons[0])
	aw.doWater(t, "developing", "Nearly there.")
	leader := aw.w.Person("teacher", "headteacher", aw.school)

	code, page := aw.delivery(leader, aw.school, "")
	row := classRow(page, aw.class)
	if code != http.StatusOK || row == nil {
		t.Fatalf("delivery = %d %v", code, page)
	}
	count := func(m map[string]any, key string) [2]int64 {
		c := m[key].(map[string]any)
		return [2]int64{num(c["done"]), num(c["of"])}
	}
	if num(row["learners"]) != 1 || count(row, "topics") != [2]int64{1, 2} || num(row["lessons"]) != 1 {
		t.Errorf("Fractions is taught, its lesson held: %v", row)
	}
	if count(row, "outcomes") != [2]int64{1, 2} || count(row, "assessment") != [2]int64{1, 2} {
		t.Errorf("one of the class's two outcomes is assessed, for its one learner: %v", row)
	}
	if count(row, "integration") != [2]int64{1, 1} || num(row["outstanding"]) != 0 || num(row["to_support"]) != 1 {
		t.Errorf("the activity is handed in and the learner is developing: %v", row)
	}
	subjects := list(page["subjects"])
	if len(subjects) != 1 || subjects[0]["subject"].(map[string]any)["name"] != aw.mathsName || num(subjects[0]["classes"]) != 1 {
		t.Errorf("subjects = %v", subjects)
	}

	code, detail := aw.delivery(leader, aw.school, fmt.Sprintf("classes/%d/", aw.class))
	topics := list(detail["topics"])
	if code != http.StatusOK || len(topics) != 2 || topics[0]["name"] != "Fractions" || topics[0]["taught"] != true || topics[1]["taught"] != false {
		t.Fatalf("class delivery = %d %v", code, detail)
	}
	if row, _ := detail["delivery"].(map[string]any); row == nil || count(row, "topics") != [2]int64{1, 2} {
		t.Errorf("the class's row keeps its counts beside its topics: %v", detail["delivery"])
	}
	if support := detail["support"].(map[string]any); len(list(support["outcomes"])) != 1 {
		t.Errorf("the class opens to its next steps: %v", support)
	}

	other := aw.w.School("A school whose delivery is its own")
	otherHead := aw.w.Person("teacher", "headteacher", other)
	for who, user := range map[string]int64{"the class teacher": aw.teacher, "a subject teacher": aw.teacher2,
		"the learner": aw.learner, "another school's headteacher": otherHead} {
		if code, _ := aw.delivery(user, aw.school, ""); code != http.StatusForbidden {
			t.Errorf("%s reading the school's delivery = %d", who, code)
		}
		if code, _ := aw.delivery(user, aw.school, fmt.Sprintf("classes/%d/", aw.class)); code != http.StatusForbidden {
			t.Errorf("%s reading the class's delivery = %d", who, code)
		}
	}
	if code, _ := aw.delivery(otherHead, other, fmt.Sprintf("classes/%d/", aw.class)); code != http.StatusNotFound {
		t.Errorf("a leader reading another school's class through their own = %d", code)
	}
	if code, _ := aw.delivery(leader, 0, ""); code != http.StatusNotFound {
		t.Errorf("no school = %d", code)
	}
}
