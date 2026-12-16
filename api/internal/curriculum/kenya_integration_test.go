package curriculum

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Kenya's KICD competency-based curriculum (docs/kenya-curriculum-spec.md, K1), published so a learner anywhere can
// choose it at sign-up: Grades 4 to 12, nothing below Grade 4. The learning areas follow KICD's own curriculum design
// pages and, for Senior School, KICD's list of Senior School subjects (checked 16 Dec 2026).

func kenyaWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	NewSetupHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// kenyaClasses reads Kenya's programme: its track and each class it offers, by name.
func kenyaClasses(t *testing.T, w *testkit.World) (map[string]any, map[string]map[string]any) {
	t.Helper()
	code, body := w.Call(0, http.MethodGet, "/api/v1/curriculum/programmes/KE/", nil)
	if code != http.StatusOK {
		t.Fatalf("Kenya's programme: %d %v", code, body)
	}
	tracks := body["tracks"].([]any)
	if len(tracks) != 1 {
		t.Fatalf("one Kenyan curriculum: %v", tracks)
	}
	track := tracks[0].(map[string]any)
	classes := map[string]map[string]any{}
	for _, l := range track["levels"].([]any) {
		for _, c := range l.(map[string]any)["classes"].([]any) {
			class := c.(map[string]any)
			classes[class["name"].(string)] = class
		}
	}
	return track, classes
}

// subjectsOf splits a class's subjects into the compulsory ones and the rest, by name, with each name's id.
func subjectsOf(class map[string]any) (compulsory, others []string, ids map[string]int64) {
	ids = map[string]int64{}
	for _, s := range class["subjects"].([]any) {
		subject := s.(map[string]any)
		name := subject["name"].(string)
		ids[name] = int64(subject["id"].(float64))
		if subject["compulsory"] == true {
			compulsory = append(compulsory, name)
		} else {
			others = append(others, name)
		}
	}
	slices.Sort(compulsory)
	slices.Sort(others)
	return compulsory, others, ids
}

func TestKenyasCurriculumIsOfferedFromGradeFour(t *testing.T) {
	w := kenyaWorld(t)
	learner := w.Person("teacher", "", 0)

	_, page := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	var offered []string
	for _, c := range page["countries"].([]any) {
		offered = append(offered, c.(map[string]any)["code"].(string))
	}
	if !slices.Contains(offered, "KE") || !slices.Contains(offered, "UG") {
		t.Errorf("sign-up offers Kenya's curriculum beside Uganda's: %v", offered)
	}

	track, classes := kenyaClasses(t, w)
	if track["name"] != "Kenya CBE" {
		t.Errorf("Kenya's curriculum is shown by its own name: %v", track["name"])
	}
	var names []string
	for name := range classes {
		names = append(names, name)
	}
	slices.Sort(names)
	if want := []string{"Grade 10", "Grade 11", "Grade 12", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9"}; !slices.Equal(names, want) {
		t.Errorf("Grades 4 to 12 are open and nothing below Grade 4: %v", names)
	}

	ctx := context.Background()
	var structural []string
	if err := w.Pool.QueryRow(ctx, `SELECT array_agg(cl.name ORDER BY cl.internal_canonical_grade) FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		WHERE t.code = 'KE_KICD_CBE'`).Scan(&structural); err != nil {
		t.Fatal(err)
	}
	if want := []string{"Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"}; !slices.Equal(structural, want) {
		t.Errorf("all nine grades are modelled, none below Grade 4: %v", structural)
	}
	var byAlias string
	if err := w.Pool.QueryRow(ctx, `SELECT t.code FROM curriculum_track_aliases a JOIN curriculum_curriculumtrack t ON t.id = a.track_id
		WHERE a.alias = 'KICD_CBC'`).Scan(&byAlias); err != nil || byAlias != "KE_KICD_CBE" {
		t.Errorf("the old name KICD_CBC is the same curriculum: %q %v", byAlias, err)
	}
}

func TestKenyasLearningAreasFollowItsLevels(t *testing.T) {
	w := kenyaWorld(t)
	_, classes := kenyaClasses(t, w)

	g4, g4Others, g4IDs := subjectsOf(classes["Grade 4"])
	if want := []string{"Agriculture", "Creative Arts", "English", "Kiswahili", "Mathematics", "Science and Technology", "Social Studies"}; !slices.Equal(g4, want) {
		t.Errorf("Upper Primary's fixed learning areas: %v", g4)
	}
	if want := []string{"Christian Religious Education", "Hindu Religious Education", "Islamic Religious Education", "Kenya Sign Language"}; !slices.Equal(g4Others, want) {
		t.Errorf("one religious education option, and Kenya Sign Language in place of Kiswahili: %v", g4Others)
	}
	g7, _, _ := subjectsOf(classes["Grade 7"])
	if want := []string{"Agriculture", "Creative Arts and Sports", "English", "Integrated Science", "Kiswahili", "Mathematics", "Pre-Technical Studies", "Social Studies"}; !slices.Equal(g7, want) {
		t.Errorf("Junior School's fixed learning areas: %v", g7)
	}

	var ugandaMaths int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT s.id FROM curriculum_subjectcombination sc
		JOIN curriculum_subject s ON s.id = sc.subject_id JOIN curriculum_classlevel cl ON cl.id = sc.class_level_id
		WHERE cl.name = 'P4' AND s.name = 'Mathematics'`).Scan(&ugandaMaths); err != nil {
		t.Fatal(err)
	}
	if g4IDs["Mathematics"] == ugandaMaths {
		t.Errorf("Kenya's Mathematics is its own learning area, never Uganda's by name")
	}
}

func TestALearnerAnywhereMayChooseKenyaGradeFour(t *testing.T) {
	w := kenyaWorld(t)
	learner := w.Person("student", "", 0)
	_, classes := kenyaClasses(t, w)
	g4 := classes["Grade 4"]
	compulsory, _, ids := subjectsOf(g4)
	level := int64(g4["id"].(float64))
	var track int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE'`).Scan(&track); err != nil {
		t.Fatal(err)
	}
	with := func(extra ...string) []int64 {
		out := make([]int64, 0, len(compulsory)+len(extra))
		for _, n := range append(slices.Clone(compulsory), extra...) {
			out = append(out, ids[n])
		}
		return out
	}
	choice := map[string]any{"home_country": "CA", "time_zone": "America/Toronto", "track_id": track, "class_level_id": level}

	choice["subject_ids"] = with("Islamic Religious Education")
	code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice)
	if code != http.StatusOK {
		t.Fatalf("a Canadian learner chooses Kenya Grade 4 with one religious education option: %d %v", code, b)
	}
	if s := b["setup"].(map[string]any); s["country"] != "KE" || s["home_country"] != "CA" || len(s["subject_ids"].([]any)) != 8 {
		t.Errorf("Kenya's curriculum, Canada as home, eight learning areas: %v", s)
	}

	for name, picked := range map[string][]int64{
		"two religious education options": with("Islamic Religious Education", "Christian Religious Education"),
		"no religious education option":   with(),
		"Kenya Sign Language unarranged":  with("Christian Religious Education", "Kenya Sign Language"),
	} {
		choice["subject_ids"] = picked
		if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
}

// Senior School follows KICD's list of Senior School subjects: four core subjects (English, Kiswahili or Kenyan Sign
// Language, Core Mathematics for STEM learners or Essential Mathematics, and Community Service Learning) and three
// electives from the three pathways' subjects.
func TestKenyasSeniorSchoolFollowsKICD(t *testing.T) {
	w := kenyaWorld(t)
	learner := w.Person("student", "", 0)
	_, classes := kenyaClasses(t, w)
	g10 := classes["Grade 10"]
	if g10 == nil {
		t.Fatal("Grade 10 is open")
	}
	core, others, ids := subjectsOf(g10)
	if want := []string{"Community Service Learning", "English", "Essential Mathematics", "Kiswahili"}; !slices.Equal(core, want) {
		t.Errorf("Senior School's core subjects: %v", core)
	}
	// 33 pathway subjects, with Core Mathematics and Kenya Sign Language taken in place of a core subject.
	if len(others) != 35 || !slices.Contains(others, "Core Mathematics") || !slices.Contains(others, "Marine and Fisheries Technology") ||
		!slices.Contains(others, "History and Citizenship") || !slices.Contains(others, "Sports and Recreation") {
		t.Errorf("KICD's Senior School subjects: %d %v", len(others), others)
	}

	var pathways []string
	if err := w.Pool.QueryRow(context.Background(), `SELECT array_agg(p ->> 'name' ORDER BY p ->> 'name' COLLATE "C") FROM curriculum_subjectselectionrule r
		JOIN curriculum_curriculumtrack t ON t.id = r.track_id, jsonb_array_elements(r.rule_payload -> 'pathways') p
		WHERE t.code = 'KE_KICD_CBE' AND r.rule_payload ->> 'kind' = 'pathways' AND (r.rule_payload -> 'source' ->> 'verified')::boolean`).Scan(&pathways); err != nil {
		t.Fatal(err)
	}
	if want := []string{"Arts and Sports Science", "STEM", "Social Sciences"}; !slices.Equal(pathways, want) { // byte order
		t.Errorf("KICD's three pathways, from its own documents: %v", pathways)
	}

	var track int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE'`).Scan(&track); err != nil {
		t.Fatal(err)
	}
	pick := func(names ...string) []int64 {
		out := make([]int64, 0, len(names))
		for _, n := range names {
			out = append(out, ids[n])
		}
		return out
	}
	choice := map[string]any{"home_country": "KE", "time_zone": "Africa/Nairobi", "track_id": track, "class_level_id": int64(g10["id"].(float64))}
	stem := []string{"English", "Kiswahili", "Community Service Learning", "Core Mathematics", "Biology", "Chemistry", "Physics"}
	choice["subject_ids"] = pick(stem...)
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Fatalf("a STEM learner with Core Mathematics and three sciences: %d %v", code, b)
	}
	choice["subject_ids"] = pick("English", "Kiswahili", "Community Service Learning", "Essential Mathematics", "History and Citizenship", "Geography", "Business Studies")
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Fatalf("a Social Sciences learner with Essential Mathematics: %d %v", code, b)
	}
	for name, picked := range map[string][]int64{
		"two electives":            pick("English", "Kiswahili", "Community Service Learning", "Essential Mathematics", "Biology", "Chemistry"),
		"four electives":           pick(append(slices.Clone(stem), "Geography")...),
		"both mathematics":         pick(append(slices.Clone(stem), "Essential Mathematics")...),
		"no Community Service":     pick("English", "Kiswahili", "Core Mathematics", "Biology", "Chemistry", "Physics"),
		"Sign Language unarranged": pick("English", "Kenya Sign Language", "Community Service Learning", "Core Mathematics", "Biology", "Chemistry", "Physics"),
	} {
		choice["subject_ids"] = picked
		if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
}

// Each Kenyan grade leads to its own national assessment (docs/kenya-assessment-chain.md, A1): KPSEA for Grades 4
// to 6, KJSEA for 7 to 9 and KCBE for 10 to 12. KCSE belongs to the legacy 8-4-4 system and can never be bound to a
// Kenyan CBE class.
func TestEachKenyanGradeLeadsToItsNationalExam(t *testing.T) {
	w := kenyaWorld(t)
	_, classes := kenyaClasses(t, w)
	for grade, exam := range map[string]string{"Grade 4": "KPSEA", "Grade 6": "KPSEA", "Grade 7": "KJSEA", "Grade 9": "KJSEA", "Grade 10": "KCBE", "Grade 12": "KCBE"} {
		if got := classes[grade]["exam"]; got != exam {
			t.Errorf("%s leads to %s: %v", grade, exam, got)
		}
	}

	ctx := context.Background()
	var system string
	var linked, certificate, verified bool
	if err := w.Pool.QueryRow(ctx, `SELECT system_code, curriculum_linked, issues_certificate, (source ->> 'verified')::boolean
		FROM national_exams WHERE code = 'KCBE'`).Scan(&system, &linked, &certificate, &verified); err != nil {
		t.Fatal(err)
	}
	if system != "CBE_26333" || !linked || !certificate || !verified {
		t.Errorf("KCBE is the CBE system's certificate, checked against KNEC: %s %v %v %v", system, linked, certificate, verified)
	}
	if err := w.Pool.QueryRow(ctx, `SELECT system_code, curriculum_linked FROM national_exams WHERE code = 'KCSE'`).Scan(&system, &linked); err != nil {
		t.Fatal(err)
	}
	if system != "LEGACY_844" || linked {
		t.Errorf("KCSE is the legacy 8-4-4 exam, linked to no curriculum: %s %v", system, linked)
	}
	_, err := w.Pool.Exec(ctx, `UPDATE national_exam_classes SET exam_code = 'KCSE'
		WHERE class_level_id = $1`, int64(classes["Grade 10"]["id"].(float64)))
	if err == nil {
		t.Error("KCSE can never be bound to a Kenyan CBE class")
	}
}
