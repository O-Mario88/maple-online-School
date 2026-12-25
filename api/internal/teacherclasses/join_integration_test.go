package teacherclasses

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func joinWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// openSpace makes an active class space and returns its id and join code.
func openSpace(t *testing.T, w *testkit.World, teacher int64, capacity int) (int64, string) {
	t.Helper()
	code, out := w.Call(teacher, http.MethodPost, pathSpaces, map[string]any{"title": "Evening Maths", "subject": "Mathematics", "capacity": capacity})
	if code != http.StatusCreated {
		t.Fatalf("create space: %d %v", code, out)
	}
	return int64(out["id"].(float64)), out["join_code"].(string)
}

func joinPath(code string) string {
	return "/api/v1/learner/class-spaces/" + strings.ReplaceAll(code, " ", "") + "/"
}

func studentsIn(t *testing.T, w *testkit.World, teacher, space int64) int {
	t.Helper()
	_, page := w.Call(teacher, http.MethodGet, pathSpaces, nil)
	for _, s := range page["spaces"].([]any) {
		row := s.(map[string]any)
		if int64(row["id"].(float64)) == space {
			return int(row["students_count"].(float64))
		}
	}
	t.Fatalf("space %d isn't listed", space)
	return 0
}

func TestALearnerJoinsAClassSpaceByItsCode(t *testing.T) {
	w := joinWorld(t)
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	space, code := openSpace(t, w, teacher, 5)
	if got := studentsIn(t, w, teacher, space); got != 0 {
		t.Fatalf("a new space holds %d learners, want 0", got)
	}

	status, seen := w.Call(learner, http.MethodGet, joinPath(code), nil)
	if status != http.StatusOK || seen["title"] != "Evening Maths" || seen["joined"] != false || seen["full"] != false || seen["teacher"] == "" {
		t.Fatalf("look before joining: %d %v", status, seen)
	}
	for i := range 2 {
		if status, out := w.Call(learner, http.MethodPost, joinPath(code), nil); status != http.StatusOK || out["joined"] != true {
			t.Fatalf("join %d: %d %v", i+1, status, out)
		}
	}
	if got := studentsIn(t, w, teacher, space); got != 1 {
		t.Errorf("joining twice counts %d learners, want 1", got)
	}
	if status, _ := w.Call(teacher, http.MethodPost, joinPath(code), nil); status != http.StatusForbidden {
		t.Errorf("a teacher joining: %d, want 403", status)
	}
	if status, _ := w.Call(learner, http.MethodPost, joinPath("000000"), nil); status != http.StatusNotFound {
		t.Errorf("a wrong code: %d, want 404", status)
	}
	if status, _ := w.Call(teacher, http.MethodPatch, fmt.Sprintf("%s%d/", pathSpaces, space), map[string]any{"status": "archived"}); status != http.StatusOK {
		t.Fatalf("archive: %d", status)
	}
	if status, _ := w.Call(w.Person("student", "", 0), http.MethodPost, joinPath(code), nil); status != http.StatusNotFound {
		t.Errorf("an archived class: %d, want 404", status)
	}
}

func TestAFullClassTakesNobodyElse(t *testing.T) {
	w := joinWorld(t)
	teacher := w.Person("teacher", "", 0)
	_, code := openSpace(t, w, teacher, 5)
	first := w.Person("student", "", 0)
	for _, id := range []int64{first, w.Person("student", "", 0), w.Person("student", "", 0), w.Person("student", "", 0), w.Person("student", "", 0)} {
		if status, out := w.Call(id, http.MethodPost, joinPath(code), nil); status != http.StatusOK {
			t.Fatalf("join: %d %v", status, out)
		}
	}
	late := w.Person("student", "", 0)
	if _, seen := w.Call(late, http.MethodGet, joinPath(code), nil); seen["full"] != true {
		t.Errorf("a full class says full = %v", seen["full"])
	}
	if status, _ := w.Call(late, http.MethodPost, joinPath(code), nil); status != http.StatusConflict {
		t.Errorf("joining a full class: %d, want 409", status)
	}
	// Someone already in it stays in it.
	if status, _ := w.Call(first, http.MethodPost, joinPath(code), nil); status != http.StatusOK {
		t.Errorf("a member of a full class: %d, want 200", status)
	}
}

func TestGuessingCodesIsSlowedForTheOneGuessing(t *testing.T) {
	w := joinWorld(t)
	guesser, learner := w.Person("student", "", 0), w.Person("student", "", 0)
	last := 0
	for i := range joinTries + 1 {
		last, _ = w.Call(guesser, http.MethodGet, joinPath(fmt.Sprintf("0000%02d", i)), nil)
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("after %d tries: %d, want 429", joinTries+1, last)
	}
	// A classmate on the same school network isn't held up.
	if status, _ := w.Call(learner, http.MethodGet, joinPath("000000"), nil); status != http.StatusNotFound {
		t.Errorf("another learner: %d, want 404", status)
	}
}

func TestTheBuilderListsSchoolClassesAndSpacesWithTheirRealLearners(t *testing.T) {
	w := joinWorld(t)
	ctx := context.Background()
	school := w.School("Builder School")
	teacher := w.Person("teacher", "subject_teacher", school)
	enrolled := w.Person("student", "student", school)
	class := w.Class(school, teacher)
	empty := w.Class(school, teacher)
	w.Class(school, w.Person("teacher", "subject_teacher", school))
	if _, err := w.Pool.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)`, class, enrolled); err != nil {
		t.Fatal(err)
	}
	space, code := openSpace(t, w, teacher, 30)
	joined := w.Person("student", "", 0)
	if status, _ := w.Call(joined, http.MethodPost, joinPath(code), nil); status != http.StatusOK {
		t.Fatalf("join: %d", status)
	}

	status, out := w.Call(teacher, http.MethodGet, pathAssignmentClasses, nil)
	if status != http.StatusOK {
		t.Fatalf("list: %d %v", status, out)
	}
	var got []string
	for _, r := range out["results"].([]any) {
		row := r.(map[string]any)
		got = append(got, fmt.Sprint(row["kind"], row["id"], row["learner_ids"]))
	}
	want := []string{
		fmt.Sprint("space", float64(space), []any{float64(joined)}),
		fmt.Sprint("school_class", float64(class), []any{float64(enrolled)}),
		fmt.Sprint("school_class", float64(empty), []any{}),
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("classes to set work for:\n got %v\nwant %v", got, want)
	}
	if status, _ := w.Call(joined, http.MethodGet, pathAssignmentClasses, nil); status != http.StatusForbidden {
		t.Errorf("a learner: %d, want 403", status)
	}
}

// The classes a school gave the teacher stand beside their own spaces, each with the learners really in it, and one
// that a space already stands for is not listed twice.
func TestTheClassesPageHoldsWhatTheSchoolAssigned(t *testing.T) {
	w := joinWorld(t)
	ctx := context.Background()
	school, elsewhere := w.School("Assigning School"), w.School("Other School")
	teacher := w.Person("teacher", "subject_teacher", school)
	class, spaced, away := w.Class(school, teacher), w.Class(school, teacher), w.Class(elsewhere, teacher)
	w.Class(school, w.Person("teacher", "subject_teacher", school))
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('subject_teacher', 'active', now(), $1, $2)`, elsewhere, teacher); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 1', '2027-02-02', '2027-04-30', true, $1)`, school); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM scheduling_academicterm WHERE institution_id = $1`, school)
	})
	w.Enrol(class, w.Person("student", "student", school))
	space, _ := openSpace(t, w, teacher, 30)
	if _, err := w.Pool.Exec(ctx, `UPDATE teacher_class_spaces SET class_id = $1 WHERE id = $2`, spaced, space); err != nil {
		t.Fatal(err)
	}

	list := func(headers map[string]string) map[string]map[string]any {
		t.Helper()
		status, out := w.CallWithHeaders(teacher, http.MethodGet, pathSpaces, nil, headers)
		if status != http.StatusOK {
			t.Fatalf("classes: %d %v", status, out)
		}
		got := map[string]map[string]any{}
		for _, r := range out["school_classes"].([]any) {
			row := r.(map[string]any)
			got[fmt.Sprint(row["id"])] = row
		}
		return got
	}
	got := list(nil)
	if len(got) != 2 || got[fmt.Sprint(spaced)] != nil {
		t.Fatalf("the school's classes: %v", got)
	}
	if row := got[fmt.Sprint(class)]; row["students_count"] != float64(1) || row["term_title"] != "Term 1" || row["term_starts"] != "2027-02-02" || row["school"] == "" {
		t.Errorf("the class with a learner: %v", row)
	}
	if row := got[fmt.Sprint(away)]; row["term_title"] != "" || row["term_starts"] != nil {
		t.Errorf("a school with no term set up: %v", row)
	}
	if here := list(map[string]string{"X-Maple-School": fmt.Sprint(school)}); len(here) != 1 || here[fmt.Sprint(class)] == nil {
		t.Errorf("working at one school: %v", here)
	}
}
