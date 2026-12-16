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
// choose it at sign-up: Grades 4 to 9 open, Senior School's grades held until its official subject combinations are
// recorded, and nothing below Grade 4.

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
	if want := []string{"Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9"}; !slices.Equal(names, want) {
		t.Errorf("Grades 4 to 9 are open; nothing below Grade 4, and Senior School waits for its combinations: %v", names)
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
