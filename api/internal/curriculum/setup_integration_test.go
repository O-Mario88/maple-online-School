package curriculum

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// setupWorld mounts the set-up routes on a test world.
func setupWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewSetupHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// ugandaClass finds a Uganda class level by name and the first two subjects it offers, from the seeded curriculum.
func ugandaClass(t *testing.T, w *testkit.World, class string) (track, level int64, subjects []int64) {
	t.Helper()
	ctx := context.Background()
	err := w.Pool.QueryRow(ctx, `
		SELECT t.id, cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		JOIN curriculum_country c ON c.id = t.country_id
		WHERE c.code = 'UG' AND cl.name = $1`, class).Scan(&track, &level)
	if err != nil {
		t.Fatalf("class %s: %v", class, err)
	}
	rows, err := w.Pool.Query(ctx, `SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1 ORDER BY subject_id LIMIT 2`, level)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		subjects = append(subjects, id)
	}
	return track, level, subjects
}

func TestAnAccountSetsUpItsCurriculumClassAndSubjects(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("student", "", 0)
	track, p7, subjects := ugandaClass(t, w, "P7")

	code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK {
		t.Fatalf("a signed-in learner reads their set-up: %d %v", code, b)
	}
	if b["role"] != "student" || b["setup"] != nil {
		t.Errorf("nothing is set up yet, and the page knows the account's role: %v", b)
	}
	countries := b["countries"].([]any)
	if len(countries) == 0 || countries[0].(map[string]any)["code"] != "UG" || countries[0].(map[string]any)["name"] != "Uganda" {
		t.Errorf("the countries Maple has a curriculum for: %v", countries)
	}

	choice := map[string]any{"country": "UG", "track_id": track, "class_level_id": p7, "subject_ids": subjects}
	code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice)
	if code != http.StatusOK {
		t.Fatalf("saving the set-up: %d %v", code, b)
	}
	code, b = w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK || b["setup"] == nil {
		t.Fatalf("the saved set-up reads back: %d %v", code, b)
	}
	s := b["setup"].(map[string]any)
	if s["country"] != "UG" || s["track_id"] != float64(track) || s["class_level_id"] != float64(p7) {
		t.Errorf("country, curriculum and class: %v", s)
	}
	if got := s["subject_ids"].([]any); len(got) != 2 || got[0] != float64(subjects[0]) || got[1] != float64(subjects[1]) {
		t.Errorf("subjects: %v", got)
	}

	// Changing it replaces the subjects rather than adding to them.
	choice["subject_ids"] = subjects[:1]
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Fatalf("changing the set-up: %d %v", code, b)
	}
	if got := b["setup"].(map[string]any)["subject_ids"].([]any); len(got) != 1 {
		t.Errorf("the new subjects replace the old: %v", got)
	}
}

func TestASetupMustComeFromTheCurriculum(t *testing.T) {
	w := setupWorld(t)
	teacher := w.Person("teacher", "", 0)
	track, p7, _ := ugandaClass(t, w, "P7")
	_, s1, _ := ugandaClass(t, w, "S1")
	var notInP7 int64
	err := w.Pool.QueryRow(context.Background(), `SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1
		AND subject_id NOT IN (SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $2) LIMIT 1`, s1, p7).Scan(&notInP7)
	if err != nil {
		t.Fatalf("an S1 subject P7 doesn't offer: %v", err)
	}

	cases := []struct {
		name string
		body map[string]any
	}{
		{"a country Maple has no curriculum for", map[string]any{"country": "ZZ", "track_id": track, "class_level_id": p7, "subject_ids": []int64{}}},
		{"a class from no curriculum", map[string]any{"country": "UG", "track_id": track, "class_level_id": int64(0), "subject_ids": []int64{}}},
		{"a subject the class doesn't offer", map[string]any{"country": "UG", "track_id": track, "class_level_id": p7, "subject_ids": []int64{notInP7}}},
	}
	for _, tc := range cases {
		if code, b := w.Call(teacher, http.MethodPut, "/api/v1/curriculum/setup/", tc.body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", tc.name, code, b)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/curriculum/setup/", nil); code != http.StatusUnauthorized {
		t.Errorf("visitors have no set-up: %d", code)
	}
	if code, b := w.Call(teacher, http.MethodGet, "/api/v1/curriculum/setup/", nil); code != http.StatusOK || b["setup"] != nil {
		t.Errorf("nothing refused was saved: %d %v", code, b)
	}
}
