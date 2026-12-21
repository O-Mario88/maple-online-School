package academic

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The academic context (docs/global-curriculum-spec.md §5, plan step G3): every academic request works out, on the
// server, which curriculum, class and school it is for. A curriculum the client names is only a selection request,
// checked against the learner's own records; with none to work from, the learner is asked to choose one.

func contextWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// ownSetup gives learner their own set-up in the curriculum code at the class named, living in home with zone.
func ownSetup(t *testing.T, w *testkit.World, learner int64, code, class, home, zone string) {
	t.Helper()
	ctx := context.Background()
	if _, err := w.Pool.Exec(ctx, `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t
		JOIN curriculum_educationlevel el ON el.track_id = t.id JOIN curriculum_classlevel cl ON cl.level_id = el.id
		WHERE t.code = $2 AND cl.name = $3`, learner, code, class); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE accounts_user SET country_code = $2, time_zone = $3 WHERE id = $1`, learner, home, zone); err != nil {
		t.Fatal(err)
	}
}

func academicOf(t *testing.T, body map[string]any) map[string]any {
	t.Helper()
	a, ok := body["academic_context"].(map[string]any)
	if !ok {
		t.Fatalf("an academic context: %v", body)
	}
	return a
}

func TestALearnerWithNoCurriculumIsAskedToChooseOne(t *testing.T) {
	w := contextWorld(t)
	learner := w.Person("student", "", 0)
	code, b := w.Call(learner, http.MethodGet, "/api/v1/academic-context/", nil)
	if code != http.StatusConflict || b["code"] != "choose_curriculum" {
		t.Errorf("no curriculum, so the learner chooses one and sees nothing academic: %d %v", code, b)
	}
	// Audit finding F-013: the live classes page works without one, so to it that is an empty answer.
	if code, b := w.Call(learner, http.MethodGet, "/api/v1/academic-context/?optional=true", nil); code != http.StatusNoContent {
		t.Errorf("a page that can do without a context isn't refused: %d %v", code, b)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/academic-context/", nil); code != http.StatusUnauthorized {
		t.Errorf("only a signed-in account has a context: %d", code)
	}
}

func TestAnIndependentLearnersContextComesFromTheirOwnSetUp(t *testing.T) {
	w := contextWorld(t)
	learner := w.Person("student", "", 0)
	ownSetup(t, w, learner, "KE_KICD_CBE", "Grade 4", "CA", "America/Toronto")

	code, b := w.Call(learner, http.MethodGet, "/api/v1/academic-context/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's context: %d %v", code, b)
	}
	if b["user_id"] != float64(learner) || b["residence_country"] != "CA" || b["timezone"] != "America/Toronto" {
		t.Errorf("who they are and where they live, apart from the curriculum: %v", b)
	}
	a := academicOf(t, b)
	if a["curriculum_code"] != "KE_KICD_CBE" || a["grade_code"] != "Grade 4" || a["learning_context"] != "independent" || a["institution_id"] != nil {
		t.Errorf("Kenya Grade 4, studied independently: %v", a)
	}
	if a["curriculum_version_id"] == nil || a["education_level_id"] == nil || a["grade_id"] == nil {
		t.Errorf("the version, level and grade are named: %v", a)
	}
}

func TestASchoolLearnerChoosesBetweenOnlyTheirOwnCurricula(t *testing.T) {
	w := contextWorld(t)
	school := w.School("Context School")
	teacher := w.Person("teacher", "subject_teacher", school)
	learner := w.Person("student", "student", school)
	class := w.Class(school, teacher)
	if _, err := w.Pool.Exec(context.Background(), `UPDATE classes_class SET class_level_id = $2 WHERE id = $1`, class, w.ClassLevelNamed("S3")); err != nil {
		t.Fatal(err)
	}
	w.Enrol(class, learner)
	term := w.Term(school)
	ownSetup(t, w, learner, "KE_KICD_CBE", "Grade 7", "UG", "Africa/Kampala")

	_, b := w.Call(learner, http.MethodGet, "/api/v1/academic-context/", nil)
	if a := academicOf(t, b); a["curriculum_code"] != "KE_KICD_CBE" {
		t.Errorf("their own choice is the default: %v", a)
	}
	var codes []string
	for _, c := range b["curricula"].([]any) {
		codes = append(codes, c.(map[string]any)["code"].(string))
	}
	if len(codes) != 2 {
		t.Errorf("both curricula they are enrolled in, to switch between: %v", codes)
	}

	code, b := w.CallWithHeaders(learner, http.MethodGet, "/api/v1/academic-context/", nil, map[string]string{"X-Maple-Curriculum": "UG_NCDC"})
	if code != http.StatusOK {
		t.Fatalf("choosing their school's curriculum by an old name: %d %v", code, b)
	}
	a := academicOf(t, b)
	if a["curriculum_code"] != "UG_CBC" || a["grade_code"] != "S3" || a["learning_context"] != "school" ||
		a["institution_id"] != float64(school) || a["academic_term_id"] != float64(term) {
		t.Errorf("Uganda S3 at their school, in its current term: %v", a)
	}

	if code, b := w.Call(learner, http.MethodGet, "/api/v1/academic-context/?curriculum=ZZ_NONE", nil); code != http.StatusForbidden {
		t.Errorf("a curriculum the learner isn't in is refused, never shown: %d %v", code, b)
	}
}

// A parent's pages (Live Classes names the child's timetable) read the academic context of the child chosen in the
// top bar, but only of a child the parent is approved for.
func TestAParentReadsTheirApprovedChildsContext(t *testing.T) {
	w := contextWorld(t)
	learner := w.Person("student", "", 0)
	ownSetup(t, w, learner, "KE_KICD_CBE", "Grade 7", "UG", "Africa/Kampala")
	parent := w.Person("parent", "", 0)
	stranger := w.Person("parent", "", 0)
	pending := w.Person("parent", "", 0)
	w.LinkParent(parent, learner, "approved")
	w.LinkParent(pending, learner, "pending")
	url := "/api/v1/academic-context/?learner=" + strconv.FormatInt(learner, 10)

	code, b := w.Call(parent, http.MethodGet, url, nil)
	if code != http.StatusOK || academicOf(t, b)["grade_code"] != "Grade 7" || b["user_id"] != float64(learner) {
		t.Errorf("the approved parent sees the child's context: %d %v", code, b)
	}
	for _, who := range []int64{stranger, pending} {
		if code, _ := w.Call(who, http.MethodGet, url, nil); code != http.StatusNotFound {
			t.Errorf("only an approved parent reads a child's context: %d", code)
		}
	}
	if code, _ := w.Call(parent, http.MethodGet, "/api/v1/academic-context/?learner=abc", nil); code != http.StatusBadRequest {
		t.Errorf("a learner must be a number: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, url, nil); code != http.StatusOK {
		t.Errorf("a learner may name themself: %d", code)
	}
}
