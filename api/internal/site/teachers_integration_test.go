package site

import (
	"context"
	"net/http"
	"testing"
)

const teachersBody = `{
  "eyebrow": "For Teachers",
  "headline": {"lead": "Teach live, sell subjects", "pre": "and ", "accent": "get paid on Maple"},
  "sub": "Turn your teaching expertise into real impact.",
  "photo": "test/teachers.png",
  "highlights": ["Reach global learners", "Flexible teaching"],
  "cta": {"label": "Apply to Teach", "href": "/sign-up"},
  "second": {"label": "Watch How It Works", "href": "https://example.com/video"},
  "features": [{"icon": "store", "title": "Your Storefront", "body": "Showcase your expertise"}],
  "why": {"title": "Why teach on Maple?", "items": [{"icon": "globe", "title": "Bigger Reach", "body": "Teach learners from Uganda."}]},
  "steps": {"title": "How to get started", "items": [
    {"icon": "person", "title": "Apply", "body": "Tell us about your expertise."},
    {"icon": "shield", "title": "Get Verified", "body": "We review your documents."}
  ]},
  "testimonial": {"quote": "Maple has given me a global classroom.", "name": "Mr. Patrick M.", "role": "Mathematics Teacher", "photo": "test/patrick.png", "verified": true},
  "join": {"title": "Join a global community of teachers", "body": "Educators growing learners together.", "cta": {"label": "Apply to Teach Today", "href": "/sign-up"}}
}`

func TestTheTeachersPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'teachers'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/teachers/", nil); code != http.StatusNotFound {
		t.Fatalf("no teachers page written yet: want 404, got %d", code)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('teachers', $1)`, teachersBody); err != nil {
		t.Fatal(err)
	}
	code, page := w.Call(0, http.MethodGet, "/api/v1/site/teachers/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the teachers page without signing in: %d %v", code, page)
	}

	if h := page["headline"].(map[string]any); h["lead"] != "Teach live, sell subjects" || h["accent"] != "get paid on Maple" {
		t.Errorf("the headline as Maple wrote it: %v", h)
	}
	if page["photo_url"] != "/api/v1/site/assets/test/teachers.png" {
		t.Errorf("the hero photo is served by the API: %v", page["photo_url"])
	}
	if hl := page["highlights"].([]any); len(hl) != 2 || hl[0] != "Reach global learners" {
		t.Errorf("the hero's highlights: %v", hl)
	}
	if cta := page["cta"].(map[string]any); cta["label"] != "Apply to Teach" || cta["href"] != "/sign-up" {
		t.Errorf("a button that opens a Maple page is kept: %v", cta)
	}
	if page["second"] != nil {
		t.Errorf("a button only ever opens a Maple page: %v", page["second"])
	}
	if f := page["features"].([]any); len(f) != 1 || f[0].(map[string]any)["title"] != "Your Storefront" {
		t.Errorf("the feature strip: %v", f)
	}
	why := page["why"].(map[string]any)
	if why["title"] != "Why teach on Maple?" || len(why["items"].([]any)) != 1 {
		t.Errorf("why teach on Maple: %v", why)
	}
	steps := page["steps"].(map[string]any)
	if items := steps["items"].([]any); len(items) != 2 || items[1].(map[string]any)["title"] != "Get Verified" {
		t.Errorf("the steps in order: %v", steps)
	}
	q := page["testimonial"].(map[string]any)
	if q["name"] != "Mr. Patrick M." || q["photo_url"] != "/api/v1/site/assets/test/patrick.png" || q["verified"] != true {
		t.Errorf("the teacher's words with their photo: %v", q)
	}
	if j := page["join"].(map[string]any); j["cta"].(map[string]any)["href"] != "/sign-up" {
		t.Errorf("the join banner opens sign-up: %v", j)
	}
}

func TestATeachersPageWithoutATestimonialLeavesItOut(t *testing.T) {
	got := teachers(StoredTeachers{Eyebrow: "For Teachers"})
	if got.Testimonial != nil {
		t.Errorf("no testimonial stored, none shown: %+v", got.Testimonial)
	}
	if got.Highlights == nil || got.Features == nil || got.Why.Items == nil || got.Steps.Items == nil {
		t.Errorf("empty lists come back as lists, not null: %+v", got)
	}
}
