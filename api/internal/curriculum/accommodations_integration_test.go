package curriculum

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// arrangements are a school's accommodations, split into current and withdrawn.
func arrangements(t *testing.T, page map[string]any) (current, withdrawn []map[string]any) {
	t.Helper()
	list, ok := page["accommodations"].([]any)
	if !ok {
		t.Fatalf("no accommodations on the page: %v", page)
	}
	for _, a := range list {
		m := a.(map[string]any)
		if m["withdrawn_at"] == nil {
			current = append(current, m)
		} else {
			withdrawn = append(withdrawn, m)
		}
	}
	return current, withdrawn
}

// Who a school arranges General Science or Sign Language for is seen and decided only by its headteacher, deputy
// and director of studies (docs/curriculum-cbc.md phase 6b).
func TestOnlyASchoolsDecidersSeeAndArrangeAlternatives(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Arrangements")
	head := w.Person("teacher", "headteacher", school)
	deputy := w.Person("teacher", "deputy", school)
	dos := w.Person("teacher", "dos", school)
	examOfficer := w.Person("teacher", "exam_officer", school)
	subjectTeacher := w.Person("teacher", "subject_teacher", school)
	counselor := w.Person("teacher", "counselor", school)
	registrar := w.Person("teacher", "registrar", school)
	learner := w.Person("student", "student", school)
	classmate := w.Person("student", "student", school)
	outsider := w.Person("student", "", 0)
	otherHead := w.Person("teacher", "headteacher", w.School("Elsewhere"))
	_, _, s1Subjects, _ := classSubjects(t, w, "S1")
	path := fmt.Sprintf("/api/v1/curriculum/schools/%d/accommodations/", school)

	code, page := w.Call(head, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("a headteacher reads their school's arrangements: %d %v", code, page)
	}
	var codes []string
	for _, a := range page["alternatives"].([]any) {
		m := a.(map[string]any)
		codes = append(codes, m["code"].(string))
		if m["code"] == "GSC" && fmt.Sprint(m["replaces"]) != "[Biology Chemistry Physics]" {
			t.Errorf("General Science replaces the three sciences: %v", m["replaces"])
		}
	}
	slices.Sort(codes)
	if !slices.Equal(codes, []string{"GSC", "SGN"}) {
		t.Errorf("the alternatives a school arranges are General Science and Sign Language: %v", codes)
	}
	var learners []float64
	for _, l := range page["learners"].([]any) {
		learners = append(learners, l.(map[string]any)["id"].(float64))
	}
	if !slices.Contains(learners, float64(learner)) || slices.Contains(learners, float64(outsider)) || slices.Contains(learners, float64(head)) {
		t.Errorf("the learners to choose from are the school's own: %v", learners)
	}
	if current, _ := arrangements(t, page); len(current) != 0 {
		t.Errorf("nothing is arranged yet: %v", current)
	}

	for name, user := range map[string]int64{
		"the examinations officer": examOfficer, "a subject teacher": subjectTeacher, "the counsellor": counselor,
		"the registrar": registrar, "a learner": learner, "another school's head": otherHead,
	} {
		if code, b := w.Call(user, http.MethodGet, path, nil); code != http.StatusForbidden {
			t.Errorf("%s may not read the arrangements: %d %v", name, code, b)
		}
	}

	arrange := func(user, who, subject int64, note string) (int, map[string]any) {
		return w.Call(user, http.MethodPost, path, map[string]any{"learner_id": who, "subject_id": subject, "note": note})
	}
	note := "Agreed with the family and the SNE coordinator; reviewed each term."
	code, page = arrange(head, learner, s1Subjects["GSC"], note)
	if code != http.StatusCreated {
		t.Fatalf("the head arranges General Science for a learner: %d %v", code, page)
	}
	current, _ := arrangements(t, page)
	if len(current) != 1 {
		t.Fatalf("one arrangement: %v", current)
	}
	got := current[0]
	if got["learner_id"] != float64(learner) || got["subject_code"] != "GSC" || got["note"] != note || got["arranged_by"] == "" || got["arranged_at"] == nil {
		t.Errorf("who it is for, what, the note, who arranged it and when: %v", got)
	}

	refused := []struct {
		name    string
		who     int64
		subject int64
		note    string
	}{
		{"a learner who is not at the school", outsider, s1Subjects["GSC"], ""},
		{"a member of staff", subjectTeacher, s1Subjects["GSC"], ""},
		{"a subject that is not an alternative", classmate, s1Subjects["FRE"], ""},
		{"the same alternative again", learner, s1Subjects["GSC"], ""},
		{"a note over 500 characters", classmate, s1Subjects["SGN"], strings.Repeat("x", 501)},
	}
	for _, tc := range refused {
		if code, b := arrange(head, tc.who, tc.subject, tc.note); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", tc.name, code, b)
		}
	}
	if code, b := arrange(examOfficer, classmate, s1Subjects["SGN"], ""); code != http.StatusForbidden {
		t.Errorf("the examinations officer may not arrange one: %d %v", code, b)
	}

	if code, b := w.Call(dos, http.MethodGet, path, nil); code != http.StatusOK || len(b["accommodations"].([]any)) != 1 {
		t.Errorf("the director of studies sees the arrangement: %d %v", code, b)
	}

	code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK || fmt.Sprint(b["arranged_alternatives"]) != "[GSC]" {
		t.Errorf("the learner's set-up carries what is arranged for them: %d %v", code, b["arranged_alternatives"])
	}
	raw, _ := json.Marshal(b)
	if strings.Contains(string(raw), "coordinator") {
		t.Errorf("the learner never reads the school's note: %s", raw)
	}
	if _, b := w.Call(classmate, http.MethodGet, "/api/v1/curriculum/setup/", nil); fmt.Sprint(b["arranged_alternatives"]) != "[]" {
		t.Errorf("a classmate sees nothing arranged: %v", b["arranged_alternatives"])
	}

	withdraw := func(user int64, id string) (int, map[string]any) {
		return w.Call(user, http.MethodPost, fmt.Sprintf("%s%s/withdraw/", path, id), nil)
	}
	id := fmt.Sprint(int64(got["id"].(float64)))
	otherPath := fmt.Sprintf("/api/v1/curriculum/schools/%d/accommodations/", w.School("Third"))
	if code, b := w.Call(otherHead, http.MethodPost, fmt.Sprintf("%s%s/withdraw/", otherPath, id), nil); code != http.StatusForbidden && code != http.StatusNotFound {
		t.Errorf("another school cannot reach it: %d %v", code, b)
	}
	if code, b := withdraw(otherHead, id); code != http.StatusForbidden {
		t.Errorf("another school's head may not withdraw it: %d %v", code, b)
	}
	code, page = withdraw(deputy, id)
	if code != http.StatusOK {
		t.Fatalf("the deputy withdraws it: %d %v", code, page)
	}
	current, withdrawn := arrangements(t, page)
	if len(current) != 0 || len(withdrawn) != 1 || withdrawn[0]["withdrawn_by"] == "" {
		t.Errorf("it is kept as withdrawn, with who withdrew it: %v %v", current, withdrawn)
	}
	if code, b := withdraw(deputy, id); code != http.StatusBadRequest {
		t.Errorf("an arrangement is withdrawn once: %d %v", code, b)
	}
	if _, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil); fmt.Sprint(b["arranged_alternatives"]) != "[]" {
		t.Errorf("once withdrawn, nothing is arranged for the learner: %v", b["arranged_alternatives"])
	}
	if code, b := arrange(head, learner, s1Subjects["GSC"], ""); code != http.StatusCreated {
		t.Errorf("it can be arranged again after it was withdrawn: %d %v", code, b)
	}
}

// A learner takes an alternative in place of what it replaces only once their school has arranged it.
func TestAnArrangedAlternativeStandsInForWhatItReplaces(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Arrangements")
	head := w.Person("teacher", "headteacher", school)
	learner := w.Person("student", "student", school)
	track, s1, s1Subjects, s1Core := classSubjects(t, w, "S1")
	path := fmt.Sprintf("/api/v1/curriculum/schools/%d/accommodations/", school)

	save := func(ids ...int64) (int, map[string]any) {
		return w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"country": "UG", "track_id": track, "class_level_id": s1, "subject_ids": ids})
	}
	without := func(drop ...string) []int64 {
		var out []int64
		for _, id := range s1Core {
			if !slices.ContainsFunc(drop, func(c string) bool { return s1Subjects[c] == id }) {
				out = append(out, id)
			}
		}
		return out
	}
	generalScience := append(without("BIO", "CHE", "PHY"), s1Subjects["GSC"], s1Subjects["FRE"])

	if code, b := save(generalScience...); code != http.StatusBadRequest {
		t.Errorf("General Science is refused until the school arranges it: %d %v", code, b)
	}
	code, page := w.Call(head, http.MethodPost, path, map[string]any{"learner_id": learner, "subject_id": s1Subjects["GSC"], "note": ""})
	if code != http.StatusCreated {
		t.Fatalf("arrange General Science: %d %v", code, page)
	}
	if n := w.Notes(learner, "school"); n != 1 {
		t.Errorf("the learner was told %d times that it is arranged, want once", n)
	}
	if code, b := save(generalScience...); code != http.StatusOK {
		t.Errorf("once arranged, General Science stands in for the three sciences: %d %v", code, b)
	}
	if code, b := save(append(append([]int64{}, s1Core...), s1Subjects["GSC"], s1Subjects["FRE"])...); code != http.StatusBadRequest {
		t.Errorf("General Science is not taken alongside the sciences it replaces: %d %v", code, b)
	}
	if code, b := save(append(without("ENG"), s1Subjects["SGN"], s1Subjects["FRE"])...); code != http.StatusBadRequest {
		t.Errorf("Sign Language, not arranged, is still refused: %d %v", code, b)
	}

	current, _ := arrangements(t, page)
	if code, b := w.Call(head, http.MethodPost, fmt.Sprintf("%s%d/withdraw/", path, int64(current[0]["id"].(float64))), nil); code != http.StatusOK {
		t.Fatalf("withdraw: %d %v", code, b)
	}
	if code, b := save(generalScience...); code != http.StatusBadRequest {
		t.Errorf("once withdrawn, General Science is refused again: %d %v", code, b)
	}
}
