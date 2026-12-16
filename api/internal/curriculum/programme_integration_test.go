package curriculum

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Uganda curriculum is seeded by migration 00004, so every database has it.
func TestUgandaCurriculumIsRegisteredByDefault(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r

	code, body := w.Call(0, http.MethodGet, "/api/v1/curriculum/programmes/UG/", nil)
	if code != http.StatusOK {
		t.Fatalf("programme should be public: %d %v", code, body)
	}
	tracks := body["tracks"].([]any)
	if len(tracks) != 1 {
		t.Fatalf("want one track, Uganda's, got %d", len(tracks))
	}
	track := tracks[0].(map[string]any)
	if track["name"] != "Uganda CBC" {
		t.Errorf("the curriculum is called by its own name, not its body's: %v", track["name"])
	}

	var levels []string
	classes := map[string]map[string]any{}
	for _, l := range track["levels"].([]any) {
		level := l.(map[string]any)
		levels = append(levels, level["name"].(string))
		for _, c := range level["classes"].([]any) {
			class := c.(map[string]any)
			classes[class["name"].(string)] = class
		}
	}
	// Maple teaches P4 to S6 (migration 00073): Nursery and P1–P3 are not offered.
	if want := []string{"Primary", "Lower Secondary", "Advanced Secondary"}; !slices.Equal(levels, want) {
		t.Fatalf("levels in grade order: want %v, got %v", want, levels)
	}
	for _, name := range []string{"P4", "P5", "P6", "P7", "S1", "S2", "S3", "S4", "S5", "S6"} {
		if classes[name] == nil {
			t.Errorf("class %s missing", name)
		}
	}
	for _, name := range []string{"Baby Class", "Middle Class", "Top Class", "P1", "P2", "P3"} {
		if classes[name] != nil {
			t.Errorf("class %s is not offered but is listed", name)
		}
	}

	cases := []struct {
		class          string
		offered, core  int
		mustBeCore     []string
		mustBeElective []string
	}{
		{"P4", 7, 7, []string{"Integrated Science", "Creative Arts and Physical Education"}, nil},
		{"S1", 26, 11, []string{"Kiswahili", "Entrepreneurship", "Physics"}, []string{"French", "General Science", "Technology and Design"}},
		{"S3", 26, 7, []string{"History and Political Education"}, []string{"Kiswahili", "Information and Communication Technology"}},
		{"S5", 29, 1, []string{"General Paper"}, []string{"Principal Mathematics", "Subsidiary ICT"}},
	}
	for _, tc := range cases {
		subjects := classes[tc.class]["subjects"].([]any)
		core := map[string]bool{}
		for _, s := range subjects {
			sub := s.(map[string]any)
			core[sub["name"].(string)] = sub["compulsory"].(bool)
		}
		n := 0
		for _, c := range core {
			if c {
				n++
			}
		}
		if len(subjects) != tc.offered || n != tc.core {
			t.Errorf("%s: want %d offered / %d compulsory, got %d / %d", tc.class, tc.offered, tc.core, len(subjects), n)
		}
		for _, name := range tc.mustBeCore {
			if !core[name] {
				t.Errorf("%s: %s should be compulsory", tc.class, name)
			}
		}
		for _, name := range tc.mustBeElective {
			if c, ok := core[name]; !ok || c {
				t.Errorf("%s: %s should be offered as an elective", tc.class, name)
			}
		}
	}

	rules := map[string]map[string]any{}
	for _, r := range track["rules"].([]any) {
		rule := r.(map[string]any)
		rules[rule["key"].(string)] = rule
	}
	if rules["electives-s3-s4"]["max_electives"] != float64(2) {
		t.Errorf("S3-S4 elective limit missing: %v", rules["electives-s3-s4"])
	}
	if ple := rules["exam-ple"]; ple == nil || len(ple["subjects"].([]any)) != 4 {
		t.Errorf("PLE rule missing: %v", ple)
	}
	if combos := rules["a-level-combinations"]; combos == nil || len(combos["combinations"].([]any)) != 11 {
		t.Errorf("A-Level combinations missing: %v", combos)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/v1/curriculum/programmes/UG/", nil)
	rec := httptest.NewRecorder()
	w.Router.ServeHTTP(rec, req)
	if tags := rec.Header().Get("Cache-Tag"); !strings.HasPrefix(tags, "curr-UG, curr-UG-v") {
		t.Errorf("Uganda's programme is tagged for the edge: %q", tags)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/curriculum/programmes/ZZ/", nil); code != http.StatusNotFound {
		t.Errorf("unknown country: want 404, got %d", code)
	}
}

// Lower Secondary is a versioned competency-based curriculum with its framework, each part traceable to the NCDC
// framework's pages (migration 00051).
func TestLowerSecondaryCarriesItsCompetencyBasedFramework(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r

	_, body := w.Call(0, http.MethodGet, "/api/v1/curriculum/programmes/UG/", nil)
	track := body["tracks"].([]any)[0].(map[string]any)
	var lower, primary map[string]any
	for _, l := range track["levels"].([]any) {
		level := l.(map[string]any)
		switch level["name"] {
		case "Lower Secondary":
			lower = level
		case "Primary":
			primary = level
		}
	}
	// Primary carries Maple's competency-based adaptation of the NCDC books (migration 00072), labelled as Maple's and
	// never as an official NCDC curriculum, with the Lower Secondary framework it is written to.
	adapted, ok := primary["curriculum"].(map[string]any)
	if !ok {
		t.Fatalf("Primary carries Maple's adaptation: %v", primary["curriculum"])
	}
	if adapted["basis"] != "maple_adaptation" || adapted["curriculum_authority"] != "NCDC (adapted by Maple)" {
		t.Errorf("Primary's curriculum must read as Maple's adaptation: %v", adapted)
	}
	if n := len(adapted["elements"].([]any)); n != 25 {
		t.Errorf("Primary is written to the Lower Secondary framework's 25 elements, got %d", n)
	}
	cur, ok := lower["curriculum"].(map[string]any)
	if !ok {
		t.Fatalf("Lower Secondary names its curriculum (CBC-01): %v", lower["curriculum"])
	}
	if cur["basis"] != "official" {
		t.Errorf("Lower Secondary is NCDC's own curriculum: basis %v", cur["basis"])
	}
	for field, want := range map[string]any{
		"name": "Uganda Lower Secondary — Competency-Based Curriculum (CBC)", "curriculum_authority": "NCDC",
		"exam_authority": "UNEB", "qualification": "Uganda Certificate of Education (UCE)", "status": "active", "effective_date": nil,
	} {
		if cur[field] != want {
			t.Errorf("%s: want %v, got %v", field, want, cur[field])
		}
	}
	source := cur["source"].(map[string]any)
	if source["authority"] != "NCDC" || source["year"] != float64(2019) || source["isbn"] != "978-9970-00-130-9" {
		t.Errorf("the framework is its source (CBC-10): %v", source)
	}

	counts := map[string]int{}
	for _, e := range cur["elements"].([]any) {
		el := e.(map[string]any)
		counts[el["kind"].(string)]++
		if el["pages"] == "" || el["name"] == "" {
			t.Errorf("every element names its page: %v", el)
		}
		if id, _ := el["id"].(float64); id <= 0 {
			t.Errorf("every element has its id, for mapping resources to it: %v", el)
		}
		if el["kind"] == "value" && el["assessed"] != false {
			t.Errorf("values shape learning and are never assessed (p. 7): %v", el)
		}
		if el["kind"] == "generic_skill" && len(el["indicators"].([]any)) != 5 {
			t.Errorf("each generic skill has the framework's five indicators (p. 8): %v", el)
		}
	}
	want := map[string]int{"key_learning_outcome": 4, "generic_skill": 5, "value": 10, "cross_cutting_issue": 6}
	for kind, n := range want {
		if counts[kind] != n {
			t.Errorf("%s: want %d, got %d", kind, n, counts[kind])
		}
	}

	rules := map[string]map[string]any{}
	for _, r := range track["rules"].([]any) {
		rule := r.(map[string]any)
		rules[rule["key"].(string)] = rule
	}
	if r := rules["electives-s1-s2"]; r == nil || r["min_electives"] != float64(1) || r["max_electives"] != float64(1) {
		t.Errorf("S1–S2 take one elective: %v", r)
	}
	if r := rules["electives-s3-s4"]; r["min_electives"] != float64(1) || r["max_electives"] != float64(2) {
		t.Errorf("S3–S4 take one or two electives: %v", r)
	}
	if r := rules["alt-general-science"]; r["requires"] != "approved_accommodation" {
		t.Errorf("General Science needs an approved accommodation: %v", r)
	}
	periods := rules["periods-s1-s2"]
	if periods == nil || periods["total"] != float64(40) || periods["minutes"] != float64(40) {
		t.Errorf("S1–S2 time allocation is forty 40-minute periods (p. 13): %v", periods)
	}
	for _, key := range []string{"electives-s1-s2", "electives-s3-s4", "periods-s1-s2", "periods-s3-s4", "groups-s3-s4"} {
		if src, _ := rules[key]["source"].(map[string]any); src == nil || src["pages"] == "" {
			t.Errorf("%s names its source pages: %v", key, rules[key])
		}
	}
}
