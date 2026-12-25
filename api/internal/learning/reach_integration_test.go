package learning

import (
	"context"
	"net/http"
	"testing"
)

// schoolClass is the school class behind a space made by world.class.
func (w *world) schoolClass(space int64) int64 {
	w.t.Helper()
	var id int64
	if err := w.pool.QueryRow(context.Background(), `SELECT class_id FROM teacher_class_spaces WHERE id = $1`, space).Scan(&id); err != nil {
		w.t.Fatal(err)
	}
	return id
}

func workFor(published bool, spaces, schoolClasses []int64) map[string]any {
	return map[string]any{
		"title": "Reach", "instructions": "x", "max_score": "10", "is_published": published,
		"builder_config": map[string]any{"class_ids": spaces, "school_class_ids": schoolClasses},
	}
}

func TestWorkSetForASchoolClassReachesItsLearnersAndSaysHowMany(t *testing.T) {
	w := newWorld(t)
	school := w.school("Reach School")
	teacher := w.person("teacher", "subject_teacher", school)
	one := w.person("student", "student", school)
	two := w.person("student", "student", school)
	outside := w.person("student", "student", school)
	space := w.class(teacher, school, one, two)
	other := w.class(teacher, school, two)

	// Two is in both classes and is counted once.
	code, a := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, nil, []int64{w.schoolClass(space), w.schoolClass(other)}))
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, a)
	}
	if got, _ := a["learners_reached"].(float64); got != 2 {
		t.Errorf("learners_reached = %v, want 2", a["learners_reached"])
	}
	for name, c := range map[string]struct {
		learner int64
		sees    bool
	}{"in the class": {one, true}, "in both": {two, true}, "outside": {outside, false}} {
		if _, page := w.call(c.learner, http.MethodGet, assessmentsURL, nil); contains(ids(page), idOf(a)) != c.sees {
			t.Errorf("%s: sees the work = %v, want %v", name, !c.sees, c.sees)
		}
	}
	// A space and the school class behind it reach the same learners once.
	_, both := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, []int64{space}, []int64{w.schoolClass(space)}))
	if got, _ := both["learners_reached"].(float64); got != 2 {
		t.Errorf("a space and its class: learners_reached = %v, want 2", both["learners_reached"])
	}
}

func TestPublishingToNobodyIsRefusedButADraftIsKept(t *testing.T) {
	w := newWorld(t)
	school := w.school("Empty School")
	teacher := w.person("teacher", "subject_teacher", school)
	empty := w.class(teacher, school)

	for name, body := range map[string]map[string]any{
		"an empty space":        workFor(true, []int64{empty}, nil),
		"an empty school class": workFor(true, nil, []int64{w.schoolClass(empty)}),
		"no class at all":       workFor(true, nil, nil),
	} {
		code, out := w.call(teacher, http.MethodPost, assessmentsURL, body)
		if code != http.StatusBadRequest || out["code"] != "no_learners" {
			t.Errorf("%s: %d %v, want 400 no_learners", name, code, out)
		}
	}
	// Nothing was half saved.
	if _, page := w.call(teacher, http.MethodGet, assessmentsURL+"?mine=1", nil); len(ids(page)) != 0 {
		t.Errorf("refused work was saved: %v", ids(page))
	}
	if code, out := w.call(teacher, http.MethodPost, assessmentsURL, workFor(false, []int64{empty}, nil)); code != http.StatusCreated {
		t.Errorf("a draft for an empty class: %d %v", code, out)
	}
}

func TestSchoolClassesMustBeTheTeachersOwn(t *testing.T) {
	w := newWorld(t)
	school := w.school("Others School")
	teacher := w.person("teacher", "subject_teacher", school)
	colleague := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)
	theirs := w.schoolClass(w.class(colleague, school, student))
	for name, class := range map[string]int64{"a colleague's class": theirs, "no such class": theirs + 100000} {
		if code, _ := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, nil, []int64{class})); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d", name, code)
		}
	}
}
