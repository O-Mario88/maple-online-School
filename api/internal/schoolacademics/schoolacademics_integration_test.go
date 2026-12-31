package schoolacademics

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, other, head, teacher, outsider, learner int64
}

// today is inside the test term and its year, so nothing here depends on the day the test runs.
var today = time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC)

func newWorld(t *testing.T) world {
	tw := testkit.New(t)
	w := world{World: tw, school: tw.School("Structure School"), other: tw.School("Other School")}
	w.exec(t, `UPDATE institutions_institution SET school_level = 'mixed' WHERE id = $1`, w.school)
	w.head = tw.Person("institution", "headteacher", w.school)
	w.teacher = tw.Person("teacher", "class_teacher", w.school)
	w.outsider = tw.Person("institution", "headteacher", w.other)
	w.learner = tw.Person("student", "student", w.school)
	h := NewHandler(tw.Pool, tw.Auth.RequireUser)
	h.now = func() time.Time { return today }
	r := chi.NewRouter()
	h.Mount(r)
	tw.Router = r
	t.Cleanup(func() {
		for _, s := range []int64{w.school, w.other} {
			for _, q := range []string{
				`DELETE FROM classes_classenrollment WHERE enrolled_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
				`DELETE FROM grading_subjectgrade WHERE assigned_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
				`DELETE FROM attendance_dailyregister WHERE institution_id = $1`,
				`DELETE FROM classes_class WHERE institution_id = $1`,
				`DELETE FROM scheduling_academicterm WHERE institution_id = $1`,
				`DELETE FROM school_subject_offerings WHERE institution_id = $1`,
				`DELETE FROM school_offering_classes WHERE institution_id = $1`,
			} {
				if _, err := tw.Pool.Exec(context.Background(), q, s); err != nil {
					t.Errorf("cleanup: %v", err)
				}
			}
		}
	})
	return w
}

func (w world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func (w world) id(t *testing.T, sql string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(t.Context(), sql, args...).Scan(&id); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return id
}

func (w world) url(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/academic-structure/%s", w.school, rest)
}

func list(v any) []any {
	l, _ := v.([]any)
	return l
}

func obj(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

// named finds the row with a name in a list.
func named(rows any, name string) map[string]any {
	for _, r := range list(rows) {
		if obj(r)["name"] == name {
			return obj(r)
		}
	}
	return nil
}

func (w world) must(t *testing.T, user int64, method, path string, body any, want int) map[string]any {
	t.Helper()
	status, out := w.Call(user, method, path, body)
	if status != want {
		t.Fatalf("%s %s: got %d, want %d: %v", method, path, status, want, out)
	}
	return out
}

func TestOnlyTheSchoolsLeadersOpenItsAcademicStructure(t *testing.T) {
	w := newWorld(t)
	w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	for name, user := range map[string]int64{"a teacher": w.teacher, "a learner": w.learner, "another school's head": w.outsider} {
		if status, _ := w.Call(user, http.MethodGet, w.url(""), nil); status != http.StatusForbidden {
			t.Errorf("%s opened it: %d", name, status)
		}
		if status, _ := w.Call(user, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Annex"}); status != http.StatusForbidden {
			t.Errorf("%s added a campus: %d", name, status)
		}
	}
}

func TestASchoolKeepsItsCampusesAndOneMainCampus(t *testing.T) {
	w := newWorld(t)
	w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Main Campus", "district": "Kampala", "school_type": "combined", "boarding": "day_boarding", "is_main": true}, http.StatusCreated)
	annex := w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Annex Campus", "district": "Wakiso", "school_type": "primary", "boarding": "day", "is_main": true}, http.StatusCreated)
	w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Annex Campus"}, http.StatusConflict)
	w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": " ", "school_type": "combined"}, http.StatusBadRequest)

	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if n := len(list(page["campuses"])); n != 2 {
		t.Fatalf("campuses: %d", n)
	}
	if named(page["campuses"], "Main Campus")["is_main"] != false || named(page["campuses"], "Annex Campus")["is_main"] != true {
		t.Errorf("the last campus made main is the only main one: %v", page["campuses"])
	}
	id := int64(annex["id"].(float64))
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("campuses/%d/", id)), map[string]any{"is_active": false}, http.StatusOK)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if named(page["campuses"], "Annex Campus")["is_active"] != false {
		t.Errorf("campus stayed active")
	}
	// Another school's leader cannot change it, and it is not found from their school's address.
	if status, _ := w.Call(w.outsider, http.MethodPatch, fmt.Sprintf("/api/v1/schools/%d/academic-structure/campuses/%d/", w.other, id), map[string]any{"is_active": true}); status != http.StatusNotFound {
		t.Errorf("another school changed the campus: %d", status)
	}
}

func TestOneYearIsCurrentAndAChangeLeavesEarlierTermsAlone(t *testing.T) {
	w := newWorld(t)
	y26 := w.must(t, w.head, http.MethodPost, w.url("years/"), map[string]any{"name": "2026", "start_date": "2026-02-02", "end_date": "2027-01-22", "is_current": true}, http.StatusCreated)
	year := int64(y26["id"].(float64))
	w.must(t, w.head, http.MethodPost, w.url("years/"), map[string]any{"name": "2026", "start_date": "2026-02-02", "end_date": "2026-12-01"}, http.StatusConflict)
	w.must(t, w.head, http.MethodPost, w.url("years/"), map[string]any{"name": "Backwards", "start_date": "2026-02-02", "end_date": "2026-01-01"}, http.StatusBadRequest)

	w.must(t, w.head, http.MethodPost, w.url("terms/"), map[string]any{"name": "Term 1 2026", "year_id": year, "start_date": "2026-02-02", "end_date": "2026-05-01"}, http.StatusCreated)
	w.must(t, w.head, http.MethodPost, w.url("terms/"), map[string]any{"name": "Term 3 2026", "year_id": year, "start_date": "2026-10-24", "end_date": "2027-01-22", "is_current": true,
		"breaks": []map[string]any{{"name": "Half-term break", "start_date": "2026-11-28", "end_date": "2026-12-01"}}}, http.StatusCreated)
	w.must(t, w.head, http.MethodPost, w.url("terms/"), map[string]any{"name": "Outside", "year_id": year, "start_date": "2027-03-01", "end_date": "2027-05-01"}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("terms/"), map[string]any{"name": "Bad break", "year_id": year, "start_date": "2026-05-25", "end_date": "2026-08-21",
		"breaks": []map[string]any{{"name": "Too late", "start_date": "2026-09-01", "end_date": "2026-09-02"}}}, http.StatusBadRequest)

	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if got := named(page["years"], "2026"); got["status"] != "current" || got["terms"] != float64(2) {
		t.Errorf("2026: %v", got)
	}
	term3 := named(page["terms"], "Term 3 2026")
	if term3["status"] != "active" || term3["progress"] != float64(30) || len(list(term3["breaks"])) != 1 {
		t.Errorf("term 3: %v", term3)
	}
	if got := named(page["terms"], "Term 1 2026"); got["status"] != "completed" || got["progress"] != float64(100) {
		t.Errorf("term 1: %v", got)
	}

	// A new current year takes the place of the old one and changes none of its terms.
	w.must(t, w.head, http.MethodPost, w.url("years/"), map[string]any{"name": "2027", "start_date": "2027-02-01", "end_date": "2027-12-03", "is_current": true}, http.StatusCreated)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if named(page["years"], "2026")["status"] != "closed" || named(page["years"], "2027")["status"] != "current" {
		t.Errorf("years: %v", page["years"])
	}
	var kept int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM scheduling_academicterm WHERE institution_id = $1 AND academic_year_id = $2`, w.school, year).Scan(&kept); err != nil || kept != 2 {
		t.Errorf("2026 kept %d terms: %v", kept, err)
	}
	// The page shows the year asked for.
	old := w.must(t, w.head, http.MethodGet, w.url(fmt.Sprintf("?year=%d", year)), nil, http.StatusOK)
	if old["year"] != float64(year) || len(list(old["terms"])) != 2 {
		t.Errorf("the 2026 view: year %v, %d terms", old["year"], len(list(old["terms"])))
	}
	// Only one term runs at a time.
	t1 := named(old["terms"], "Term 1 2026")
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("terms/%v/", t1["id"])), map[string]any{"is_current": true}, http.StatusOK)
	var running int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM scheduling_academicterm WHERE institution_id = $1 AND is_active`, w.school).Scan(&running); err != nil || running != 1 {
		t.Errorf("%d terms running: %v", running, err)
	}
}

func TestAStreamHasAClassTeacherSeatsAndACampus(t *testing.T) {
	w := newWorld(t)
	s3 := w.ClassLevelNamed("S3")
	p2 := w.ClassLevelNamed("P2")
	campus := w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Main Campus", "is_main": true}, http.StatusCreated)
	body := map[string]any{"name": "S3 East", "class_level_id": s3, "teacher_id": w.teacher, "capacity": 40, "campus_id": campus["id"]}
	made := w.must(t, w.head, http.MethodPost, w.url("streams/"), body, http.StatusCreated)
	stream := int64(made["id"].(float64))

	// Uganda's Nursery to P3 are not offered, a learner is no class teacher, and neither is another school's staff.
	w.must(t, w.head, http.MethodPost, w.url("streams/"), map[string]any{"name": "P2 A", "class_level_id": p2, "teacher_id": w.teacher}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("streams/"), map[string]any{"name": "S3 West", "class_level_id": s3, "teacher_id": w.learner}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("streams/"), map[string]any{"name": "S3 West", "class_level_id": s3, "teacher_id": w.outsider}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("streams/"), body, http.StatusConflict)

	w.Enrol(stream, w.learner)
	subjectClass := w.Class(w.school, w.teacher)
	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if n := len(list(page["streams"])); n != 1 {
		t.Fatalf("a subject class (%d) is not a stream: %d streams", subjectClass, n)
	}
	got := named(page["streams"], "S3 East")
	if got["class_level"] != "S3" || got["capacity"] != float64(40) || got["enrolled"] != float64(1) || got["campus"] != "Main Campus" || got["teacher_id"] != float64(w.teacher) {
		t.Errorf("stream: %v", got)
	}
	if named(page["campuses"], "Main Campus")["enrolled"] != float64(1) {
		t.Errorf("campus enrolment: %v", page["campuses"])
	}
	// Seats can't go below the learners already in the stream.
	w.Enrol(stream, w.Person("student", "student", w.school))
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("streams/%d/", stream)), map[string]any{"capacity": 1}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("streams/%d/", stream)), map[string]any{"capacity": 45, "pathway": "Sciences", "teacher_id": w.head}, http.StatusOK)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if got := named(page["streams"], "S3 East"); got["capacity"] != float64(45) || got["pathway"] != "Sciences" || got["teacher_id"] != float64(w.head) {
		t.Errorf("edited stream: %v", got)
	}
}

// cell is a subject's place in a class.
func cell(page map[string]any, subject, class string) map[string]any {
	for _, s := range list(page["subjects"]) {
		if obj(s)["curriculum_name"] != subject {
			continue
		}
		for _, c := range list(obj(s)["cells"]) {
			if obj(c)["class_level"] == class {
				return obj(c)
			}
		}
	}
	return nil
}

func TestTheSubjectMatrixFollowsTheCurriculumsRules(t *testing.T) {
	w := newWorld(t)
	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	maths, agric := cell(page, "Mathematics", "S1"), cell(page, "Agriculture", "S1")
	if maths["status"] != "core" || maths["locked"] != true {
		t.Fatalf("Mathematics in S1: %v", maths)
	}
	if agric["status"] != "elective" || agric["locked"] != false {
		t.Fatalf("Agriculture in S1, before the school chooses: %v", agric)
	}
	if cell(page, "Mathematics", "P4") == nil || cell(page, "Agriculture", "P4") != nil {
		t.Errorf("P4 takes Mathematics and not Agriculture")
	}
	if n := len(list(page["levels"])); n != 3 {
		t.Errorf("a mixed Ugandan school teaches three levels: %d", n)
	}
	subjectID := func(name string) int64 {
		return w.id(t, `SELECT s.id FROM curriculum_subject s JOIN curriculum_subjectcombination sc ON sc.subject_id = s.id
			WHERE s.name = $1 AND sc.class_level_id = $2`, name, w.ClassLevelNamed("S1"))
	}
	s1, s3 := w.ClassLevelNamed("S1"), w.ClassLevelNamed("S3")

	// The school names, codes and files the subject its own way, drops it from S1 and requires it of all in S3.
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("subjects/%d/", subjectID("Agriculture"))), map[string]any{
		"display_name": "Agriculture", "code": "AGR-304", "department": "applied",
		"classes": []map[string]any{{"class_level_id": s1, "status": "none"}, {"class_level_id": s3, "status": "core", "periods": 3}},
	}, http.StatusOK)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if got := cell(page, "Agriculture", "S1"); got["status"] != "none" {
		t.Errorf("Agriculture in S1: %v", got)
	}
	if got := cell(page, "Agriculture", "S3"); got["status"] != "core" || got["locked"] != false || got["periods"] != float64(3) {
		t.Errorf("Agriculture in S3: %v", got)
	}
	if got := cell(page, "Agriculture", "S2"); got["status"] != "elective" {
		t.Errorf("Agriculture in S2 was not touched: %v", got)
	}
	for _, s := range list(page["subjects"]) {
		if obj(s)["curriculum_name"] == "Agriculture" && (obj(s)["code"] != "AGR-304" || obj(s)["department"] != "applied") {
			t.Errorf("Agriculture's code and department: %v", s)
		}
	}
	// A compulsory subject can't be dropped or made an elective; its periods are the school's to set.
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("subjects/%d/", subjectID("Mathematics"))), map[string]any{
		"classes": []map[string]any{{"class_level_id": s1, "status": "elective"}}}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("subjects/%d/", subjectID("Mathematics"))), map[string]any{
		"code": "MTC-101", "department": "sciences", "classes": []map[string]any{{"class_level_id": s1, "status": "core", "periods": 6}}}, http.StatusOK)
	// A class that doesn't take the subject can't be given it.
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("subjects/%d/", subjectID("Agriculture"))), map[string]any{
		"classes": []map[string]any{{"class_level_id": w.ClassLevelNamed("P4"), "status": "elective"}}}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("subjects/%d/", subjectID("Mathematics"))), map[string]any{"department": "sorcery"}, http.StatusBadRequest)
}

func TestASchoolsGradingScaleKeepsPassApartFromMastery(t *testing.T) {
	w := newWorld(t)
	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if page["mastery_threshold"] != float64(80) {
		t.Fatalf("Maple's mastery threshold: %v", page["mastery_threshold"])
	}
	var lower float64
	for _, l := range list(page["levels"]) {
		if obj(l)["name"] == "Lower Secondary" {
			lower = obj(l)["id"].(float64)
		}
	}
	bands := []map[string]any{
		{"label": "A+", "min": 91, "max": 100, "descriptor": "Exceptional"}, {"label": "A", "min": 80, "max": 90, "descriptor": "Exceeding"},
		{"label": "B", "min": 65, "max": 79, "descriptor": "Satisfactory"}, {"label": "C", "min": 50, "max": 64, "descriptor": "Elementary"},
		{"label": "D", "min": 0, "max": 49, "descriptor": "Needs support"},
	}
	first := w.must(t, w.head, http.MethodPost, w.url("scales/"), map[string]any{"name": "O-Level CBC Scale", "kind": "letters", "level_id": lower, "pass_mark": 50, "bands": bands}, http.StatusCreated)
	// Bands must cover 0 to 100 once each.
	w.must(t, w.head, http.MethodPost, w.url("scales/"), map[string]any{"name": "Gap", "kind": "letters", "level_id": lower, "bands": bands[:4]}, http.StatusBadRequest)
	overlap := append([]map[string]any{}, bands...)
	overlap[1] = map[string]any{"label": "A", "min": 80, "max": 95, "descriptor": "Exceeding"}
	w.must(t, w.head, http.MethodPost, w.url("scales/"), map[string]any{"name": "Overlap", "kind": "letters", "level_id": lower, "bands": overlap}, http.StatusBadRequest)
	// A second scale for the level takes over from the first: one is in use per level.
	w.must(t, w.head, http.MethodPost, w.url("scales/"), map[string]any{"name": "O-Level Percentages", "kind": "percentage", "level_id": lower, "pass_mark": 40, "bands": bands}, http.StatusCreated)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if named(page["scales"], "O-Level CBC Scale")["is_active"] != false || named(page["scales"], "O-Level Percentages")["is_active"] != true {
		t.Errorf("scales in use: %v", page["scales"])
	}
	if got := named(page["scales"], "O-Level Percentages"); got["pass_mark"] != float64(40) || got["level"] != "O-Level" || len(list(got["bands"])) != 5 {
		t.Errorf("scale: %v", got)
	}
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("scales/%v/", first["id"])), map[string]any{"is_active": true}, http.StatusOK)
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if named(page["scales"], "O-Level CBC Scale")["is_active"] != true || named(page["scales"], "O-Level Percentages")["is_active"] != false {
		t.Errorf("scales in use after the switch: %v", page["scales"])
	}
}

func TestACompetencyFrameworkSaysWhoseItIs(t *testing.T) {
	w := newWorld(t)
	areas := []map[string]any{{"name": "Relevance"}, {"name": "Accuracy"}, {"name": "Coherence"}, {"name": "Excellence"}}
	made := w.must(t, w.head, http.MethodPost, w.url("frameworks/"), map[string]any{"name": "RACE Rubric", "source": "ncdc",
		"levels": []string{"Basic", "Moderate", "Outstanding"}, "used_for": []string{"activity_of_integration", "project"}, "areas": areas}, http.StatusCreated)
	w.must(t, w.head, http.MethodPost, w.url("frameworks/"), map[string]any{"name": "No areas", "source": "school", "levels": []string{"1", "2"}}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("frameworks/"), map[string]any{"name": "Whose", "source": "uneb", "levels": []string{"1", "2"}, "areas": areas}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPost, w.url("frameworks/"), map[string]any{"name": "Used", "source": "school", "levels": []string{"1", "2"}, "used_for": []string{"homework"}, "areas": areas}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPatch, w.url(fmt.Sprintf("frameworks/%v/", made["id"])), map[string]any{"is_active": false}, http.StatusOK)
	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	got := named(page["frameworks"], "RACE Rubric")
	if got["source"] != "ncdc" || got["is_active"] != false || len(list(got["areas"])) != 4 || len(list(got["levels"])) != 3 {
		t.Errorf("framework: %v", got)
	}
}

func TestTheStructureExportsAsASheetAndCarriesNoLearner(t *testing.T) {
	w := newWorld(t)
	w.must(t, w.head, http.MethodPost, w.url("campuses/"), map[string]any{"name": "Main Campus", "is_main": true}, http.StatusCreated)
	stream := w.must(t, w.head, http.MethodPost, w.url("streams/"), map[string]any{"name": "S3 East", "class_level_id": w.ClassLevelNamed("S3"), "teacher_id": w.teacher, "capacity": 40}, http.StatusCreated)
	w.Enrol(int64(stream["id"].(float64)), w.learner)
	req, _ := http.NewRequest(http.MethodGet, w.url("export/"), nil)
	status, body := w.Raw(w.head, req)
	if status != http.StatusOK || !strings.Contains(body, "Main Campus") || !strings.Contains(body, "S3 East") || !strings.Contains(body, "Mathematics") {
		t.Fatalf("export: %d %.300s", status, body)
	}
	var learner string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, w.learner).Scan(&learner); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(body, learner) {
		t.Errorf("the export names a learner")
	}
	if status, _ := w.Raw(w.teacher, req); status != http.StatusForbidden {
		t.Errorf("a teacher exported the structure: %d", status)
	}
}

func TestImportFromTemplateFillsOnlyWhatALevelLacks(t *testing.T) {
	w := newWorld(t)
	page := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	levels := list(page["levels"])
	if len(levels) < 2 {
		t.Fatalf("the test school teaches %d levels, want at least 2", len(levels))
	}
	first := obj(levels[0])
	bands := []map[string]any{{"label": "P", "min": 50, "max": 100, "descriptor": "Pass"}, {"label": "F", "min": 0, "max": 49, "descriptor": "Not yet"}}
	w.must(t, w.head, http.MethodPost, w.url("scales/"), map[string]any{"name": "Our Own Scale", "kind": "letters", "level_id": first["id"], "bands": bands}, http.StatusCreated)

	w.must(t, w.teacher, http.MethodPost, w.url("template/"), nil, http.StatusForbidden)
	got := w.must(t, w.head, http.MethodPost, w.url("template/"), nil, http.StatusOK)
	if got["scales"] != float64(len(levels)-1) || got["frameworks"] != float64(len(levels)) {
		t.Fatalf("the template added %v scales and %v frameworks for %d levels, one with its own scale", got["scales"], got["frameworks"], len(levels))
	}
	page = w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)
	if named(page["scales"], "Our Own Scale")["is_active"] != true {
		t.Errorf("the school's own scale was replaced: %v", page["scales"])
	}
	inUse := map[any]int{}
	for _, s := range list(page["scales"]) {
		if obj(s)["is_active"] == true {
			inUse[obj(s)["level_id"]]++
		}
	}
	for _, l := range levels {
		if inUse[obj(l)["id"]] != 1 {
			t.Errorf("%v has %d scales in use, want 1", obj(l)["name"], inUse[obj(l)["id"]])
		}
	}
	for _, f := range list(page["frameworks"]) {
		if obj(f)["source"] != "maple" || len(list(obj(f)["areas"])) == 0 {
			t.Errorf("a template framework must say it is Maple's and carry its areas: %v", f)
		}
	}
	// Run again, it adds nothing.
	again := w.must(t, w.head, http.MethodPost, w.url("template/"), nil, http.StatusOK)
	if again["scales"] != float64(0) || again["frameworks"] != float64(0) {
		t.Errorf("a second import added %v scales and %v frameworks", again["scales"], again["frameworks"])
	}
}
