package compass

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The directory above with two institutions and three programs, one of them naming no listed institution.
var withUniversities = strings.TrimSuffix(strings.TrimSpace(compassBody), "}") + `,
  "universities": [
    {"id": "kampala-lakes-university", "name": "Kampala Lakes University", "type": "University", "ownership": "Private",
     "students": 18400, "faculties": 7, "town": "Kampala", "photo": "cc/klu.jpg", "crest": "cc/klu-crest.png",
     "about": "Health sciences, engineering and business.", "campuses": ["Main campus, Kampala"], "facilities": ["Library"],
     "verification": {"status": "verified", "source": "NCHE recognised institutions directory", "on": "2026-06-10"}},
    {"id": "nile-technical-institute", "name": "Nile Technical Institute", "type": "Technical Institute", "ownership": "Public",
     "students": 3600, "faculties": 4, "town": "Jinja", "photo": null, "crest": null,
     "about": "Practical diplomas.", "campuses": ["Jinja"], "facilities": [],
     "verification": {"status": "pending", "source": "NCHE recognised institutions directory", "on": "2026-02-15"}}
  ],
  "programs": [
    {"id": "klu-bns", "university_id": "kampala-lakes-university", "title": "Bachelor of Nursing Science", "award": "Bachelor",
     "faculty": "Health Sciences", "campus": "Main campus, Kampala", "years": "4 years", "mode": "Full-time",
     "essentials": ["Biology", "Chemistry"], "minimum": "Two principal passes at UACE", "fees_minor": 210000000, "currency": "UGX",
     "accreditation": {"status": "accredited", "verified_on": "2026-03-01", "evidence": "NCHE program accreditation"},
     "deadline": "2027-02-28", "scholarship_ids": ["health-futures"]},
    {"id": "nti-dee", "university_id": "nile-technical-institute", "title": "Diploma in Electrical Engineering", "award": "Diploma",
     "faculty": "Engineering", "campus": "Jinja", "years": "2 years", "mode": "Full-time",
     "essentials": ["Physics"], "minimum": "One principal pass", "fees_minor": 120000000, "currency": "UGX",
     "accreditation": {"status": "pending", "verified_on": null, "evidence": "Awaiting NCHE accreditation"},
     "deadline": "2027-02-28", "scholarship_ids": []},
    {"id": "gone", "university_id": "no-such-place", "title": "A program with no institution", "award": "Certificate",
     "faculty": "", "campus": "", "years": "1 year", "mode": "Full-time", "essentials": [], "minimum": "", "fees_minor": 0, "currency": "UGX",
     "accreditation": {"status": "pending", "verified_on": null, "evidence": ""}, "deadline": "", "scholarship_ids": []}
  ]
}`

func writeBody(t *testing.T, w *testkit.World, body string) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_content (key, body) VALUES ('career-compass', $1)
		ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`, body); err != nil {
		t.Fatal(err)
	}
}

func TestAnyoneReadsTheUniversitiesDirectoryFromTheDatabase(t *testing.T) {
	w := compassWorld(t)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/universities/", nil); code != http.StatusNotFound {
		t.Fatalf("nothing written yet: want 404, got %d", code)
	}
	writeDirectory(t, w)
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/universities/", nil); code != http.StatusNotFound {
		t.Fatalf("a directory with no institutions: want 404, got %d", code)
	}

	writeBody(t, w, withUniversities)
	code, got := w.Call(0, http.MethodGet, "/api/v1/universities/", nil)
	if code != http.StatusOK {
		t.Fatalf("signed out, anyone reads the directory: %d %v", code, got)
	}
	if got["directory_hero"] != "/api/v1/site/assets/cc/directory.png" {
		t.Errorf("the directory's picture: %v", got["directory_hero"])
	}
	unis := got["universities"].([]any)
	klu := unis[0].(map[string]any)
	if len(unis) != 2 || klu["id"] != "kampala-lakes-university" || klu["students"] != float64(18400) {
		t.Fatalf("the institutions in the order Maple wrote them: %v", unis)
	}
	if klu["photo"] != "/api/v1/site/assets/cc/klu.jpg" || klu["crest"] != "/api/v1/site/assets/cc/klu-crest.png" || unis[1].(map[string]any)["photo"] != nil {
		t.Errorf("an institution's pictures, or none: %v / %v", klu, unis[1])
	}
	if v := klu["verification"].(map[string]any); v["status"] != "verified" || v["on"] != "2026-06-10" {
		t.Errorf("an institution's recognition check: %v", v)
	}
	programs := got["programs"].([]any)
	if len(programs) != 2 {
		t.Fatalf("a program naming no listed institution is left out: %v", programs)
	}
	bns := programs[0].(map[string]any)
	if bns["fees_minor"] != float64(210000000) || bns["currency"] != "UGX" || bns["university_id"] != "kampala-lakes-university" {
		t.Errorf("a program's fees in minor units: %v", bns)
	}
	if a := programs[1].(map[string]any)["accreditation"].(map[string]any); a["status"] != "pending" || a["verified_on"] != nil {
		t.Errorf("a program waiting for accreditation says so: %v", a)
	}
	if s := got["scholarships"].([]any); len(s) != 1 || s[0].(map[string]any)["id"] != "health-futures" {
		t.Errorf("the scholarships programs point to: %v", s)
	}
	if e := got["events"].([]any); len(e) != 2 || e[0].(map[string]any)["photo"] != "/api/v1/site/assets/cc/e1.png" {
		t.Errorf("the career events, with their pictures: %v", e)
	}
}
