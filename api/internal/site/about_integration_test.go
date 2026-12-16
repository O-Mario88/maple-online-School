package site

import (
	"context"
	"net/http"
	"testing"
)

const aboutBody = `{
  "eyebrow": "About Maple Online School",
  "headline": {"lead": "Quality education.", "pre": "Real progress. ", "accent": "A brighter future."},
  "sub": "Great teachers and exam-ready lessons for every learner.",
  "photo": "test/about.png",
  "cta": {"label": "Start Free Trial", "href": "/sign-up"},
  "second": {"label": "Contact Sales", "href": "javascript:alert(1)"},
  "stats": [
    {"metric": "learners", "label": "Learners", "icon": "graduation"},
    {"metric": "resources", "label": "Books and resources", "icon": "book"},
    {"metric": "satisfaction", "label": "Learner satisfaction", "icon": "award"}
  ],
  "mission": {"title": "Our Mission", "body": "Accessible, exam-ready learning."},
  "vision": {"title": "Our Vision", "body": "Every learner can succeed."},
  "values": {"title": "Our Values", "items": [{"label": "Learner First", "icon": "people"}, {"label": "Safety & Trust", "icon": "shield"}]},
  "impact": {"eyebrow": "Our Impact & Reach", "title": "Expanding access", "body": "Across Africa and beyond.", "map": "test/globe.png", "link": {"label": "View Our Global Reach", "href": "//example.com"}},
  "why": {"eyebrow": "Why Maple Online School", "cards": [{"icon": "laptop", "title": "Flexible & Accessible", "body": "Learn anytime."}]},
  "partners": {"title": "Trusted by leading education partners", "items": [
    {"name": "UNEB", "detail": "Uganda National Examinations Board", "logo": "test/uneb.png"},
    {"name": "Cambridge", "detail": "International Education", "logo": "test/cambridge.png", "wordmark": true},
    {"name": "A board with no logo", "detail": "Somewhere"}
  ], "link": null},
  "join": {"title": "Join a growing learning community", "body": "Be part of it.", "cta": {"label": "Get Started Today", "href": "/sign-up"}}
}`

func TestTheAboutPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'about'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/about/", nil); code != http.StatusNotFound {
		t.Fatalf("no about page written yet: want 404, got %d", code)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('about', $1)`, aboutBody); err != nil {
		t.Fatal(err)
	}
	code, about := w.Call(0, http.MethodGet, "/api/v1/site/about/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the about page without signing in: %d %v", code, about)
	}

	if h := about["headline"].(map[string]any); h["lead"] != "Quality education." || h["accent"] != "A brighter future." {
		t.Errorf("the headline as Maple wrote it: %v", h)
	}
	if about["photo_url"] != "/api/v1/site/assets/test/about.png" {
		t.Errorf("the hero photo is served by the API: %v", about["photo_url"])
	}
	if cta := about["cta"].(map[string]any); cta["label"] != "Start Free Trial" || cta["href"] != "/sign-up" {
		t.Errorf("a button that opens a Maple page is kept: %v", cta)
	}
	if about["second"] != nil {
		t.Errorf("a button only ever opens a Maple page: %v", about["second"])
	}

	// The figures are counted, never stored; a figure Maple has no record of is left out.
	stats := about["stats"].([]any)
	if len(stats) != 2 {
		t.Fatalf("learners and resources, without the satisfaction figure: %v", stats)
	}
	learners := count(t, w, `SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active`)
	if s := stats[0].(map[string]any); s["metric"] != "learners" || s["value"] != learners || s["label"] != "Learners" || s["icon"] != "graduation" {
		t.Errorf("learners are counted: got %v, want %v", s, learners)
	}
	resources := reach(t, w)["resources"]
	if s := stats[1].(map[string]any); s["metric"] != "resources" || s["value"] != resources {
		t.Errorf("books and resources are counted as the sign-in panel counts them: got %v, want %v", s, resources)
	}

	if m := about["mission"].(map[string]any); m["title"] != "Our Mission" || m["body"] != "Accessible, exam-ready learning." {
		t.Errorf("the mission: %v", m)
	}
	if v := about["values"].(map[string]any); len(v["items"].([]any)) != 2 || v["items"].([]any)[1].(map[string]any)["label"] != "Safety & Trust" {
		t.Errorf("the values, in order: %v", v)
	}
	impact := about["impact"].(map[string]any)
	if impact["map_url"] != "/api/v1/site/assets/test/globe.png" || impact["link"] != nil {
		t.Errorf("the reach panel's map is served, and a link to another site is dropped: %v", impact)
	}
	if c := about["why"].(map[string]any)["cards"].([]any)[0].(map[string]any); c["title"] != "Flexible & Accessible" || c["icon"] != "laptop" {
		t.Errorf("the reasons: %v", c)
	}
	partners := about["partners"].(map[string]any)
	items := partners["items"].([]any)
	if p := items[0].(map[string]any); p["name"] != "UNEB" || p["logo_url"] != "/api/v1/site/assets/test/uneb.png" || p["wordmark"] != false {
		t.Errorf("a partner with its logo: %v", p)
	}
	if p := items[1].(map[string]any); p["wordmark"] != true {
		t.Errorf("a partner whose logo spells its name: %v", p)
	}
	if p := items[2].(map[string]any); p["logo_url"] != nil {
		t.Errorf("a partner with no logo: %v", p)
	}
	if partners["link"] != nil {
		t.Errorf("no partners page to open: %v", partners["link"])
	}
	if j := about["join"].(map[string]any); j["cta"].(map[string]any)["href"] != "/sign-up" {
		t.Errorf("the join banner's button: %v", j)
	}
}
