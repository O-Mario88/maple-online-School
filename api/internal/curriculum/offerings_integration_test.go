package curriculum

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// offeringClass finds a class on a school's offerings page by name.
func offeringClass(t *testing.T, page map[string]any, name string) map[string]any {
	t.Helper()
	for _, c := range page["classes"].([]any) {
		if m := c.(map[string]any); m["class_name"] == name {
			return m
		}
	}
	t.Fatalf("no %s on the offerings page: %v", name, page["classes"])
	return nil
}

// offered is the codes of a class's electives the school offers.
func offered(class map[string]any) []string {
	var out []string
	for _, e := range class["electives"].([]any) {
		if m := e.(map[string]any); m["offered"] == true {
			out = append(out, m["code"].(string))
		}
	}
	slices.Sort(out)
	return out
}

// A school's leaders choose which of a class's electives the school teaches (docs/curriculum-cbc.md phase 6a).
func TestASchoolChoosesTheElectivesItOffersInEachClass(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Offerings")
	head := w.Person("teacher", "headteacher", school)
	subjectTeacher := w.Person("teacher", "subject_teacher", school)
	otherHead := w.Person("teacher", "headteacher", w.School("Elsewhere"))
	_, s1, s1Subjects, _ := classSubjects(t, w, "S1")
	path := fmt.Sprintf("/api/v1/curriculum/schools/%d/offerings/", school)

	code, page := w.Call(head, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("a headteacher reads their school's offerings: %d %v", code, page)
	}
	for _, c := range page["classes"].([]any) {
		if name := c.(map[string]any)["class_name"].(string); strings.HasPrefix(name, "P") {
			t.Errorf("a secondary school sees no primary class: %s", name)
		}
	}
	cls := offeringClass(t, page, "S1")
	if cls["set"] != false || len(cls["compulsory"].([]any)) != 11 {
		t.Errorf("S1 is not set up yet and has eleven compulsory subjects: %v", cls)
	}
	if cls["min_electives"] != float64(1) || cls["max_electives"] != float64(1) {
		t.Errorf("S1 learners take one elective: %v %v", cls["min_electives"], cls["max_electives"])
	}
	all := offered(cls)
	if !slices.Contains(all, "FRE") || !slices.Contains(all, "AGR") || slices.Contains(all, "GSC") || slices.Contains(all, "MATH") {
		t.Errorf("until it is set up the school offers every elective, never an alternative or a compulsory subject: %v", all)
	}
	for _, e := range cls["electives"].([]any) {
		if m := e.(map[string]any); m["code"] == "FRE" && m["group"] != "Electives" {
			t.Errorf("an elective carries its group: %v", m)
		}
	}

	for name, user := range map[string]int64{"a subject teacher": subjectTeacher, "another school's head": otherHead} {
		if code, b := w.Call(user, http.MethodGet, path, nil); code != http.StatusForbidden {
			t.Errorf("%s may not read the offerings: %d %v", name, code, b)
		}
	}

	put := func(user int64, class int64, ids ...int64) (int, map[string]any) {
		return w.Call(user, http.MethodPut, fmt.Sprintf("%s%d/", path, class), map[string]any{"subject_ids": ids})
	}
	refused := []struct {
		name string
		ids  []int64
	}{
		{"no elective where learners must take one", nil},
		{"a compulsory subject", []int64{s1Subjects["FRE"], s1Subjects["MATH"]}},
		{"an alternative a school arranges per learner", []int64{s1Subjects["FRE"], s1Subjects["GSC"]}},
		{"a subject the class does not offer", []int64{s1Subjects["FRE"], -1}},
	}
	for _, tc := range refused {
		if code, b := put(head, s1, tc.ids...); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", tc.name, code, b)
		}
	}
	if code, b := put(subjectTeacher, s1, s1Subjects["FRE"]); code != http.StatusForbidden {
		t.Errorf("a subject teacher may not set the offerings: %d %v", code, b)
	}

	code, page = put(head, s1, s1Subjects["FRE"], s1Subjects["AGR"])
	if code != http.StatusOK {
		t.Fatalf("the head offers French and Agriculture in S1: %d %v", code, page)
	}
	cls = offeringClass(t, page, "S1")
	if got := offered(cls); !slices.Equal(got, []string{"AGR", "FRE"}) || cls["set"] != true {
		t.Errorf("S1 now offers just those: %v %v", cls["set"], got)
	}
	if cls["updated_by"] == "" || cls["updated_at"] == nil {
		t.Errorf("who set it and when: %v %v", cls["updated_by"], cls["updated_at"])
	}
	if got := offered(offeringClass(t, page, "S3")); len(got) < 5 {
		t.Errorf("S3, not set up, still offers every elective: %v", got)
	}
}

// A learner at a school chooses among the electives it offers; elsewhere the curriculum's rules alone apply.
func TestALearnersElectivesAreTheOnesTheirSchoolOffers(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Offerings")
	head := w.Person("teacher", "headteacher", school)
	learner := w.Person("student", "student", school)
	elsewhere := w.Person("student", "", 0)
	track, s1, s1Subjects, s1Core := classSubjects(t, w, "S1")
	_, s3, s3Subjects, s3Core := classSubjects(t, w, "S3")

	if code, b := w.Call(head, http.MethodPut, fmt.Sprintf("/api/v1/curriculum/schools/%d/offerings/%d/", school, s1), map[string]any{"subject_ids": []int64{s1Subjects["FRE"], s1Subjects["AGR"]}}); code != http.StatusOK {
		t.Fatalf("set S1: %d %v", code, b)
	}

	code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK {
		t.Fatalf("set-up: %d %v", code, b)
	}
	offerings := b["school_offerings"].([]any)
	if len(offerings) != 1 {
		t.Fatalf("the learner's set-up carries their school's S1 electives: %v", offerings)
	}
	if o := offerings[0].(map[string]any); o["class_level_id"] != float64(s1) || len(o["subject_ids"].([]any)) != 2 {
		t.Errorf("S1 and its two electives: %v", o)
	}
	if _, b := w.Call(elsewhere, http.MethodGet, "/api/v1/curriculum/setup/", nil); len(b["school_offerings"].([]any)) != 0 {
		t.Errorf("a learner at no school has no school offerings: %v", b["school_offerings"])
	}

	save := func(user, level int64, ids ...int64) (int, map[string]any) {
		return w.Call(user, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"country": "UG", "track_id": track, "class_level_id": level, "subject_ids": ids})
	}
	plus := func(core []int64, extra ...int64) []int64 { return append(append([]int64{}, core...), extra...) }

	code, b = save(learner, s1, plus(s1Core, s1Subjects["ICT"])...)
	if code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(b["detail"]), "school") {
		t.Errorf("an elective their school does not offer is refused, saying so: %d %v", code, b)
	}
	if code, b := save(learner, s1, plus(s1Core, s1Subjects["FRE"])...); code != http.StatusOK {
		t.Errorf("an elective the school offers: %d %v", code, b)
	}
	if code, b := save(learner, s3, plus(s3Core, s3Subjects["ICT"])...); code != http.StatusOK {
		t.Errorf("a class the school has not set up offers every elective: %d %v", code, b)
	}
	if code, b := save(elsewhere, s1, plus(s1Core, s1Subjects["ICT"])...); code != http.StatusOK {
		t.Errorf("a learner at no school is held only to the curriculum: %d %v", code, b)
	}
}
