package curriculum

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// programmeLevels fetches the Uganda programme and returns its track and each level by name.
func programmeLevels(t *testing.T) (map[string]any, map[string]map[string]any) {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	code, body := w.Call(0, http.MethodGet, "/api/v1/curriculum/programmes/UG/", nil)
	if code != http.StatusOK {
		t.Fatalf("programme: %d %v", code, body)
	}
	track := body["tracks"].([]any)[0].(map[string]any)
	levels := map[string]map[string]any{}
	for _, l := range track["levels"].([]any) {
		level := l.(map[string]any)
		levels[level["name"].(string)] = level
	}
	return track, levels
}

// sourcesOf lists a level's (or the track's) source documents.
func sourcesOf(t *testing.T, holder map[string]any) []map[string]any {
	t.Helper()
	list, ok := holder["sources"].([]any)
	if !ok {
		t.Fatalf("sources missing: %v", holder["sources"])
	}
	out := make([]map[string]any, 0, len(list))
	for _, s := range list {
		out = append(out, s.(map[string]any))
	}
	return out
}

// subjectsWith collects the subject codes of the sources of a kind and status.
func subjectsWith(sources []map[string]any, kind, status string) []string {
	var codes []string
	for _, s := range sources {
		if s["kind"] == kind && s["status"] == status {
			codes = append(codes, s["subject"].(string))
		}
	}
	slices.Sort(codes)
	return codes
}

func countWith(sources []map[string]any, kind, status string) int {
	return len(subjectsWith(sources, kind, status))
}

// Every NCDC document Maple holds is a source of its level with its kind, and what Maple still needs is listed as
// awaited (docs/curriculum-ncdc.md, N2).
func TestEachLevelListsTheNCDCDocumentsItHoldsAndAwaits(t *testing.T) {
	track, levels := programmeLevels(t)

	for name, level := range levels {
		for _, s := range sourcesOf(t, level) {
			if s["kind"] == "" || s["title"] == "" || s["code"] == "" || s["authority"] == "" {
				t.Errorf("%s: every source has a code, title, authority and kind: %v", name, s)
			}
			switch s["status"] {
			case "verified", "reference":
			case "awaiting":
				if s["isbn"] != "" || s["year"] != nil {
					t.Errorf("%s: an awaited document is not held, so it has no year or ISBN yet: %v", name, s)
				}
			default:
				t.Errorf("%s: unknown status: %v", name, s)
			}
		}
	}

	lower := sourcesOf(t, levels["Lower Secondary"])
	if got := subjectsWith(lower, "framework", "verified"); len(got) != 1 {
		t.Errorf("the 2019 framework is Lower Secondary's framework: %v", got)
	}
	if want, got := []string{"AGR", "ARA", "ART", "BIO", "CHE", "GSC", "HPE", "ICT", "MATH", "NFT", "PE", "PHY", "TD"}, subjectsWith(lower, "syllabus", "verified"); !slices.Equal(got, want) {
		t.Errorf("the thirteen mainstream 2019 syllabuses held, Mathematics since 24 Dec 2026: want %v, got %v", want, got)
	}
	for _, s := range lower {
		if s["code"] == "ncdc-lsc-mathematics-2019" && (s["isbn"] != "978-9970-00-111-8" || s["year"] != float64(2019)) {
			t.Errorf("the Mathematics syllabus carries its year and ISBN: %v", s)
		}
	}
	for _, code := range []string{"ENG", "GEO", "ENT", "KIS", "LIT", "PA", "LL"} {
		if !slices.Contains(subjectsWith(lower, "syllabus", "awaiting"), code) {
			t.Errorf("the mainstream %s syllabus is awaited", code)
		}
	}
	if n := countWith(lower, "syllabus", "reference"); n != 18 {
		t.Errorf("the 2019 and 2023 Accelerated Education Programme syllabuses are reference only (NR1): want 18, got %d", n)
	}
	for _, s := range lower {
		if s["status"] == "reference" && s["kind"] == "syllabus" && !strings.Contains(s["note"].(string), "NR1") {
			t.Errorf("an Accelerated Education Programme syllabus says why it is not the S1–S4 syllabus: %v", s)
		}
	}
	for kind, want := range map[string]int{"sample_items": 11, "prototype": 7, "teachers_guide": 3, "learners_book": 1} {
		if n := countWith(lower, kind, "verified"); n != want {
			t.Errorf("Lower Secondary %s held: want %d, got %d", kind, want, n)
		}
	}

	advanced := sourcesOf(t, levels["Advanced Secondary"])
	if want, got := []string{"AGR", "BIO", "CHE", "CRE", "CT", "ECO", "ENTED", "FN", "GEO", "GP"}, subjectsWith(advanced, "syllabus", "verified"); !slices.Equal(got, want) {
		t.Errorf("the ten 2025 syllabuses held: want %v, got %v", want, got)
	}
	if n := countWith(advanced, "syllabus", "awaiting"); n != 19 {
		t.Errorf("the 2025 syllabuses of the other 19 subjects are awaited: got %d", n)
	}
	if n, m := countWith(advanced, "assessment_guidelines", "verified"), countWith(advanced, "assessment_guidelines", "awaiting"); n != 10 || m != 19 {
		t.Errorf("subject assessment guidelines: want 10 held and 19 awaited, got %d and %d", n, m)
	}
	if n := countWith(advanced, "assessment_framework", "verified"); n != 1 {
		t.Errorf("the 2026 Assessment Framework is held: got %d", n)
	}
	for _, s := range advanced {
		if s["status"] == "reference" && !strings.Contains(s["note"].(string), "NR5") {
			t.Errorf("an earlier A-level document is reference only, superseded by the 2025 curriculum (NR5): %v", s)
		}
	}

	primary := sourcesOf(t, levels["Primary"])
	var maths map[string]any
	for _, s := range primary {
		if s["code"] == "ncdc-p4-maths-2010" {
			maths = s
		}
	}
	if maths == nil || maths["status"] != "verified" || maths["isbn"] != "978-9970-117-40-6" || maths["year"] != float64(2010) || maths["subject"] != "MATH" {
		t.Errorf("P4 Mathematics joins the Primary sources: %v", maths)
	}

	shared := sourcesOf(t, track)
	if len(shared) != 3 {
		t.Errorf("NCDC's translation, terminology and quality assurance guides serve every level: %v", shared)
	}
}

// The Advanced Secondary Curriculum 2025 is the level's curriculum from N5a (docs/curriculum-ncdc.md section 11), with
// the generic skills, values and cross-cutting issues its syllabuses list, and each subject's assessment constructs
// and papers from the Assessment Framework's Table 1 (pp. 4–11).
func TestAdvancedSecondaryCarriesTheAssessmentFrameworksConstructsAndPapers(t *testing.T) {
	_, levels := programmeLevels(t)
	advanced := levels["Advanced Secondary"]
	c, ok := advanced["curriculum"].(map[string]any)
	if !ok || c["version_label"] != "Curriculum 2025" || c["status"] != "active" || c["basis"] != "official" {
		t.Fatalf("the 2025 curriculum is the level's official curriculum: %v", advanced["curriculum"])
	}
	kinds := map[string][]string{}
	for _, e := range c["elements"].([]any) {
		el := e.(map[string]any)
		kinds[el["kind"].(string)] = append(kinds[el["kind"].(string)], el["code"].(string))
		// The elements come from the syllabuses, not the Assessment Framework the version names as its source.
		if el["source"] != "Advanced Secondary Curriculum: Biology Syllabus" {
			t.Errorf("%s names the syllabus its pages are in: %v", el["code"], el["source"])
		}
	}
	lower := levels["Lower Secondary"]["curriculum"].(map[string]any)
	for _, e := range lower["elements"].([]any) {
		if el := e.(map[string]any); el["source"] != "" {
			t.Errorf("a Lower Secondary element comes from the framework itself, so names no other source: %v", el)
		}
	}
	wantSkills := []string{"critical-thinking", "cooperation", "creativity", "communication", "mathematics", "diversity", "ict"}
	if !slices.Equal(kinds["generic_skill"], wantSkills) || len(kinds["value"]) != 10 || len(kinds["cross_cutting_issue"]) != 6 {
		t.Errorf("the syllabuses list seven generic skills, ten values and six cross-cutting issues: %v", kinds)
	}
	a, ok := advanced["assessment"].(map[string]any)
	if !ok {
		t.Fatalf("Advanced Secondary names its end-of-cycle assessment: %v", advanced["assessment"])
	}
	if a["version_label"] != "Curriculum 2025" || a["status"] != "active" || a["pages"] != "4–11" {
		t.Errorf("the 2025 curriculum is assessed as Table 1 sets out: %v", a)
	}
	if src, _ := a["source"].(map[string]any); src == nil || src["year"] != float64(2026) || src["isbn"] != "978-9970-494-50-7" {
		t.Errorf("Table 1 comes from the 2026 Assessment Framework: %v", a["source"])
	}
	subjects := map[string]map[string]any{}
	for _, s := range a["subjects"].([]any) {
		subj := s.(map[string]any)
		subjects[subj["code"].(string)] = subj
	}
	if len(subjects) != 29 {
		t.Fatalf("Table 1 lists the 29 subjects on the menu: got %d", len(subjects))
	}
	for code, want := range map[string][2]float64{
		"BIO": {4, 2}, "GP": {2, 1}, "MUS": {4, 3}, "PMATH": {5, 2}, "TDR": {4, 3}, "SMATH": {4, 1}, "CRE": {5, 2}, "WW": {1, 2},
	} {
		s := subjects[code]
		if s == nil || s["constructs"] != want[0] || s["papers"] != want[1] {
			t.Errorf("%s: want %v constructs and %v papers, got %v", code, want[0], want[1], s)
		}
	}
	if _, ok := levels["Lower Secondary"]["assessment"]; !ok {
		t.Errorf("every level carries its assessment field, null when none is recorded")
	}
}

// Each subject's end-of-cycle assessment names the constructs its assessment guidelines give, each with the topics
// that count towards it, and a subject whose topics are imported before Maple holds its guidelines says its constructs
// are awaited (phase N5b of docs/curriculum-ncdc.md).
func TestEachSubjectNamesItsGuidelinesConstructsAndTheirTopics(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	construct := scalar(`SELECT k.id FROM curriculum_assessment_constructs k JOIN curriculum_subject s ON s.id = k.subject_id
		WHERE s.code = 'BIO' AND k.number = 2`)
	version := scalar(`SELECT version_id FROM curriculum_assessment_constructs WHERE id = $1`, construct)
	s5 := scalar(`SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_curriculumversion v ON v.education_level_id = cl.level_id
		WHERE v.id = $1 AND cl.name = 'S5'`, version)
	topic := func(name, subject string) int64 {
		return scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, version_id)
			VALUES ($1, 990, $2, (SELECT id FROM curriculum_subject WHERE code = $3), $4) RETURNING id`, name, s5, subject, version)
	}
	plants, weather := topic("Plant transport (constructs test)", "BIO"), topic("Weather (constructs test)", "GEO")
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, []int64{plants, weather}); err != nil {
			t.Errorf("the test topics outlive the test: %v", err)
		}
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO curriculum_topic_constructs (topic_id, construct_id) VALUES ($1, $2)`, plants, construct); err != nil {
		t.Fatal(err)
	}

	_, levels := programmeLevels(t)
	subjects := map[string]map[string]any{}
	for _, s := range levels["Advanced Secondary"]["assessment"].(map[string]any)["subjects"].([]any) {
		subj := s.(map[string]any)
		subjects[subj["code"].(string)] = subj
	}

	bio := subjects["BIO"]
	guideline, _ := bio["guideline"].(map[string]any)
	if guideline == nil || guideline["title"] != "Biology Assessment Guidelines" || bio["constructs_awaited"] != false {
		t.Fatalf("Biology names its guidelines: %v", bio)
	}
	constructs := guideline["constructs"].([]any)
	if len(constructs) != 4 {
		t.Fatalf("Biology's guidelines give four constructs: %v", constructs)
	}
	second := constructs[1].(map[string]any)
	if second["id"] != float64(construct) || second["number"] != float64(2) || second["name"] != "Plant physiology and adaptation" || second["pages"] != "1–4" ||
		second["description"] == "" || second["objective"] == "" {
		t.Errorf("a construct keeps its id, number, name, description, objective and pages: %v", second)
	}
	var named bool
	for _, x := range second["topics"].([]any) {
		tp := x.(map[string]any)
		if tp["id"] == float64(plants) {
			named = tp["name"] == "Plant transport (constructs test)" && tp["class"] == "S5"
		}
	}
	if !named {
		t.Errorf("a construct lists the topics that count towards it, with their class: %v", second["topics"])
	}
	if third := constructs[2].(map[string]any); third["other_name"] != "Organismal systems and homeostasis" {
		t.Errorf("a construct keeps the other name its guideline gives: %v", third)
	}

	if fn := subjects["FN"]; fn["constructs"] != float64(4) || len(fn["guideline"].(map[string]any)["constructs"].([]any)) != 3 {
		t.Errorf("Food and Nutrition keeps Table 1's count beside its guidelines' three constructs (NR14): %v", fn)
	}
	if geo := subjects["GEO"]; geo["guideline"] != nil || geo["constructs_awaited"] != true || geo["constructs"] != float64(4) {
		t.Errorf("Geography's topics are imported but its guidelines are not held, so its four constructs are awaited: %v", geo)
	}
	if mus := subjects["MUS"]; mus["guideline"] != nil || mus["constructs_awaited"] != false {
		t.Errorf("a subject with nothing imported awaits nothing yet: %v", mus)
	}
}

func TestEachHeldConstructDescribesItsFiveLevels(t *testing.T) {
	w := testkit.New(t)
	rows, err := w.Pool.Query(context.Background(), `
		SELECT s.code, k.number, count(d.level)::int, COALESCE(min(length(d.descriptor)), 0)::int, bool_and(d.pages <> '')
		FROM curriculum_assessment_constructs k
		JOIN curriculum_subject s ON s.id = k.subject_id
		JOIN curriculum_curriculumversion v ON v.id = k.version_id AND v.version_label = 'Curriculum 2025'
		LEFT JOIN curriculum_construct_descriptors d ON d.construct_id = k.id
		GROUP BY s.code, k.number ORDER BY s.code, k.number`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	constructs, described := 0, 0
	for rows.Next() {
		var code string
		var number int16
		var levels, shortest int
		var paged *bool
		if err := rows.Scan(&code, &number, &levels, &shortest, &paged); err != nil {
			t.Fatal(err)
		}
		constructs++
		// Clothing and Textile's guidelines describe the levels of constructs 2 and 3 only (NR15).
		if code == "CT" && number == 1 {
			if levels != 0 {
				t.Errorf("CT construct 1 has no descriptors in its guidelines, got %d", levels)
			}
			continue
		}
		if levels != 5 || shortest < 40 || paged == nil || !*paged {
			t.Errorf("%s construct %d should describe its five levels with pages: %d levels, shortest %d", code, number, levels, shortest)
		}
		described++
	}
	if constructs != 38 || described != 37 {
		t.Errorf("the ten guidelines' 38 constructs, 37 described: %d and %d", constructs, described)
	}
}
