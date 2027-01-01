package compass

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A small directory: two careers, a scholarship and two events, with their pictures as site keys.
const compassBody = `{
  "photos": {"hero": "cc/hero.png", "hero_phone": "cc/hero-phone.png", "assessment": "cc/assessment.png",
    "interests_hero": "cc/interests.png", "directory_hero": "cc/directory.png",
    "journey": {"interests": "cc/j-interests.png"}, "heroes": {"events": "cc/h-events.png"}, "art": {"calendar": "cc/a-calendar.png"}, "interests": {"science": "cc/i-science.png"}},
  "tiles": [{"key": "science", "label": "Science & Experimentation", "photo": "cc/t-science.png"}],
  "areas": [{"id": "health", "label": "Health & Life Sciences", "icon": "pulse"}],
  "options": {"interests": ["science", "working with people"], "strengths": ["Biology", "Chemistry"], "environments": ["hospital", "lab"]},
  "careers": [
    {"id": "nurse", "title": "Nurse", "field": "Health", "area": "health", "photo": "cc/nurse.png", "icon": "pulse",
     "overview": "Nurses care for patients.", "responsibilities": ["Monitor patients"], "interests": ["working with people"],
     "strengths": ["Biology"], "environments": ["hospital"], "essentials": ["Biology"], "o_level": "Do well in Biology.", "program_ids": ["klu-bns"],
     "pathways": [{"level": "Diploma", "title": "Diploma in Nursing", "years": "3 years"}], "progression": ["Registered nurse"],
     "related": ["Midwife"], "market": {"note": "Needed in hospitals.", "source": "Sample", "date": "Nov 2026"},
     "advice": {"by": "A nurse", "text": "Volunteer."}},
    {"id": "doctor", "title": "Medical Doctor", "field": "Health", "area": "health", "photo": null, "icon": "pulse",
     "overview": "Doctors diagnose.", "responsibilities": [], "interests": ["science"], "strengths": ["Chemistry"],
     "environments": ["hospital"], "essentials": [], "o_level": "", "pathways": [], "progression": [], "related": [],
     "market": {"note": "", "source": "", "date": ""}, "advice": {"by": "", "text": ""}}
  ],
  "scholarships": [{"id": "health-futures", "title": "Health Futures Scholarship", "provider": "Kampala Lakes University",
    "amount": "Full tuition", "type": "Full tuition", "eligibility": "UACE with Biology.", "deadline": "2027-01-31",
    "level": "Undergraduate", "area": "health", "icon": "cap", "tint": "#EAF0F8", "color": "#2D4A6E"}],
  "events": [
    {"id": "e1", "title": "Virtual Open Day", "host": "Kampala Lakes University", "host_kind": "institution",
     "when": "Sat, Dec 5, 2026", "date": "2026-12-05", "time": "10:00 AM", "place": "Online", "format": "Virtual",
     "kind": "Open Day", "area": "health", "levels": ["S.5"], "about": "Health programs.", "photo": "cc/e1.png", "sponsored": true},
    {"id": "e2", "title": "Choosing A-Level Subjects", "host": "Maple Career Guidance", "host_kind": "maple",
     "when": "Wed, Nov 18, 2026", "date": "2026-11-18", "time": "4:00 PM", "place": "Online", "format": "Virtual",
     "kind": "Group Guidance", "area": null, "levels": ["S.3"], "about": "Subject choice.", "photo": null, "sponsored": false}
  ]
}`

func compassWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'career-compass'`)
	}
	clear()
	t.Cleanup(clear)
	return w
}

func writeDirectory(t *testing.T, w *testkit.World) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_content (key, body) VALUES ('career-compass', $1)`, compassBody); err != nil {
		t.Fatal(err)
	}
}

func emptyMine() map[string]any {
	return map[string]any{
		"answers":            map[string]any{"interests": []string{}, "strengths": []string{}, "environments": []string{}},
		"preferences":        map[string]any{},
		"saved_careers":      []string{},
		"saved_scholarships": []string{},
		"saved_programs":     []string{},
		"communities":        []string{},
		"scholarship_plans":  []string{},
		"viewed":             []string{},
		"actions":            []any{},
		"registrations":      map[string]any{},
	}
}

func TestALearnerReadsCareerCompassFromTheDatabase(t *testing.T) {
	w := compassWorld(t)
	learner := w.Person("student", "", 0)

	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil); code != http.StatusNotFound {
		t.Fatalf("nothing written yet: want 404, got %d", code)
	}

	writeDirectory(t, w)
	code, got := w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil)
	if code != http.StatusOK {
		t.Fatalf("a learner reads Career Compass: %d %v", code, got)
	}
	dir := got["compass"].(map[string]any)
	careers := dir["careers"].([]any)
	nurse := careers[0].(map[string]any)
	if len(careers) != 2 || nurse["id"] != "nurse" || nurse["o_level"] != "Do well in Biology." {
		t.Fatalf("the careers in the order Maple wrote them: %v", careers)
	}
	// Pictures are served from the site's images.
	if nurse["photo"] != "/api/v1/site/assets/cc/nurse.png" || careers[1].(map[string]any)["photo"] != nil {
		t.Errorf("a career's picture, or none: %v / %v", nurse["photo"], careers[1].(map[string]any)["photo"])
	}
	photos := dir["photos"].(map[string]any)
	if photos["hero"] != "/api/v1/site/assets/cc/hero.png" || photos["heroes"].(map[string]any)["events"] != "/api/v1/site/assets/cc/h-events.png" {
		t.Errorf("the page's pictures: %v", photos)
	}
	if photos["interests"].(map[string]any)["science"] != "/api/v1/site/assets/cc/i-science.png" {
		t.Errorf("the interest pictures: %v", photos["interests"])
	}
	if tile := dir["tiles"].([]any)[0].(map[string]any); tile["photo"] != "/api/v1/site/assets/cc/t-science.png" {
		t.Errorf("an interest tile's picture: %v", tile)
	}
	if ev := dir["events"].([]any)[0].(map[string]any); ev["photo"] != "/api/v1/site/assets/cc/e1.png" || ev["sponsored"] != true {
		t.Errorf("a sponsored event says so: %v", ev)
	}

	// A learner who hasn't started has nothing saved.
	mine := got["mine"].(map[string]any)
	if len(mine["saved_careers"].([]any)) != 0 || len(mine["actions"].([]any)) != 0 || len(mine["registrations"].(map[string]any)) != 0 {
		t.Errorf("a new learner's Career Compass is empty: %v", mine)
	}
}

func TestOnlyLearnersOpenCareerCompass(t *testing.T) {
	w := compassWorld(t)
	writeDirectory(t, w)
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, "/api/v1/learner/careers/", nil); code != http.StatusForbidden {
		t.Errorf("a teacher reads: want 403, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodPut, "/api/v1/learner/careers/mine/", emptyMine()); code != http.StatusForbidden {
		t.Errorf("a teacher saves: want 403, got %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/learner/careers/", nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: want 401, got %d", code)
	}
}

func TestALearnerSavesTheirCareerCompass(t *testing.T) {
	w := compassWorld(t)
	writeDirectory(t, w)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)

	mine := emptyMine()
	mine["answers"] = map[string]any{"interests": []string{"science"}, "strengths": []string{"Biology"}, "environments": []string{"hospital"}}
	mine["preferences"] = map[string]any{"real-world": 3, "helping": 0}
	mine["saved_careers"] = []string{"nurse"}
	mine["saved_scholarships"] = []string{"health-futures"}
	mine["scholarship_plans"] = []string{"health-futures"}
	mine["viewed"] = []string{"nurse", "doctor"}
	// Two programs can share a title, so what each step is for tells them apart.
	apply := func(id, program string) map[string]any {
		return map[string]any{"id": id, "text": "Apply: Bachelor of Medicine", "due": "2027-02-28", "done": false, "source": map[string]any{"kind": "program", "id": program}}
	}
	mine["actions"] = []any{map[string]any{"id": "a1", "text": "Visit a health centre", "due": "2026-12-20", "done": false}, apply("a2", "north-medicine"), apply("a3", "lake-medicine")}
	mine["registrations"] = map[string]any{"e1": "registered", "e2": "interested"}

	code, saved := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", mine)
	if code != http.StatusOK || saved["saved_careers"].([]any)[0] != "nurse" {
		t.Fatalf("the learner saves and gets it back: %d %v", code, saved)
	}
	_, got := w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil)
	back := got["mine"].(map[string]any)
	if back["saved_careers"].([]any)[0] != "nurse" || back["registrations"].(map[string]any)["e1"] != "registered" {
		t.Errorf("what was saved is read back: %v", back)
	}
	if a := back["actions"].([]any)[0].(map[string]any); a["text"] != "Visit a health centre" || a["due"] != "2026-12-20" || a["done"] != false || a["source"] != nil {
		t.Errorf("the learner's own step: %v", a)
	}
	for i, program := range []string{"north-medicine", "lake-medicine"} {
		from, ok := back["actions"].([]any)[i+1].(map[string]any)["source"].(map[string]any)
		if !ok || from["kind"] != "program" || from["id"] != program {
			t.Fatalf("step %d is for %v, want program %s", i+2, from, program)
		}
	}

	if back["preferences"].(map[string]any)["real-world"] != float64(3) {
		t.Errorf("the agree/disagree answers: %v", back["preferences"])
	}

	// Saving again replaces what was there.
	mine["saved_careers"] = []string{}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", mine); code != http.StatusOK {
		t.Fatalf("saving again: %d", code)
	}
	_, got = w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil)
	if n := len(got["mine"].(map[string]any)["saved_careers"].([]any)); n != 0 {
		t.Errorf("an unsaved career is gone: %d left", n)
	}

	// Another learner sees none of it.
	_, theirs := w.Call(other, http.MethodGet, "/api/v1/learner/careers/", nil)
	if n := len(theirs["mine"].(map[string]any)["viewed"].([]any)); n != 0 {
		t.Errorf("each learner's Career Compass is their own: %d viewed", n)
	}
}

func TestCareerCompassRefusesWhatIsntInIt(t *testing.T) {
	w := compassWorld(t)
	writeDirectory(t, w)
	learner := w.Person("student", "", 0)
	cases := map[string]func(m map[string]any){
		"an unknown career":       func(m map[string]any) { m["saved_careers"] = []string{"astronaut"} },
		"an unknown viewed one":   func(m map[string]any) { m["viewed"] = []string{"astronaut"} },
		"an unknown scholarship":  func(m map[string]any) { m["scholarship_plans"] = []string{"nope"} },
		"an unknown event":        func(m map[string]any) { m["registrations"] = map[string]any{"e9": "registered"} },
		"an unknown event status": func(m map[string]any) { m["registrations"] = map[string]any{"e1": "maybe"} },
		"an unknown interest": func(m map[string]any) {
			m["answers"] = map[string]any{"interests": []string{"flying"}, "strengths": []string{}, "environments": []string{}}
		},
		"an unknown statement":   func(m map[string]any) { m["preferences"] = map[string]any{"cats": 2} },
		"an answer out of range": func(m map[string]any) { m["preferences"] = map[string]any{"helping": 4} },
		"an empty step": func(m map[string]any) {
			m["actions"] = []any{map[string]any{"id": "a1", "text": "  ", "due": "2026-12-20", "done": false}}
		},
		"a step with a bad date": func(m map[string]any) {
			m["actions"] = []any{map[string]any{"id": "a1", "text": "Visit", "due": "20 Dec", "done": false}}
		},
		"two steps with one id": func(m map[string]any) {
			step := map[string]any{"id": "a1", "text": "Visit", "due": "2026-12-20", "done": false}
			m["actions"] = []any{step, step}
		},
		"a step for something Maple doesn't have": func(m map[string]any) {
			m["actions"] = []any{map[string]any{"id": "a1", "text": "Visit", "due": "2026-12-20", "done": false, "source": map[string]any{"kind": "planet", "id": "mars"}}}
		},
		"a step for nothing named": func(m map[string]any) {
			m["actions"] = []any{map[string]any{"id": "a1", "text": "Visit", "due": "2026-12-20", "done": false, "source": map[string]any{"kind": "program", "id": ""}}}
		},
	}
	for name, spoil := range cases {
		m := emptyMine()
		spoil(m)
		if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", m); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d", name, code)
		}
	}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", emptyMine()); code != http.StatusOK {
		t.Errorf("an empty Career Compass is fine: %d", code)
	}
}

// A phone left open since the morning sends what it changed, so steps added since on a laptop stay.
func TestTwoDevicesKeepEachOthersCareerSteps(t *testing.T) {
	w := compassWorld(t)
	writeDirectory(t, w)
	learner := w.Person("student", "", 0)
	save := func(body map[string]any) map[string]any {
		t.Helper()
		code, got := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", body)
		if code != http.StatusOK {
			t.Fatalf("save: %d %v", code, got)
		}
		return got
	}
	step := func(id, text string, done bool) map[string]any {
		return map[string]any{"id": id, "text": text, "due": "2027-02-01", "done": done}
	}
	with := func(base map[string]any, steps ...any) map[string]any {
		m := emptyMine()
		m["actions"] = steps
		if base != nil {
			m["base"] = base
		}
		return m
	}
	morning := with(nil, step("a1", "Visit a clinic", false))
	save(morning)
	save(with(morning, step("a1", "Visit a clinic", false), step("a2", "Ask about fees", false)))
	got := save(with(morning, step("a1", "Visit a clinic", true)))
	steps := got["actions"].([]any)
	if len(steps) != 2 || steps[0].(map[string]any)["done"] != true || steps[1].(map[string]any)["text"] != "Ask about fees" {
		t.Fatalf("both changes are kept: %v", steps)
	}
	if _, told := got["base"]; told {
		t.Error("the answer is what was saved, not what was sent")
	}
}
