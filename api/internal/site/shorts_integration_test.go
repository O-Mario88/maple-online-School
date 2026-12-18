package site

import (
	"context"
	"net/http"
	"testing"
)

const shortsBody = `{
  "topics": ["For You", "Mathematics", "Science"],
  "promises": ["Bite-sized learning", "Real teachers"],
  "hero_photo": "shorts/hero.jpg",
  "clips": [
    {"id": "s1", "title": "Multiply Fractions Easily", "topic": "Mathematics", "board": "UNEB", "level": "Primary",
     "subject": "Mathematics", "type": "Revision tip", "language": "English", "teacher": "Mr. James Kato",
     "teacher_title": "Mathematics Teacher", "meta": "UNEB · P7",
     "caption": {"lead": "Multiply", "highlight": "Fractions", "tail": "in 60 Seconds"},
     "tint": "#1E3A5F", "emoji": "👨🏾‍🏫", "description": "A quick method.", "tags": ["UNEB", "Fractions"],
     "photo": "shorts/s1.jpg"},
    {"id": "s2", "title": "Parts of a Human Cell", "topic": "Science", "board": "IGCSE", "level": "Lower secondary",
     "subject": "Biology", "type": "Concept explanation", "language": "English", "teacher": "Dr. Grace Njeri",
     "teacher_title": "Biology Teacher", "meta": "IGCSE · Grade 9",
     "caption": {"lead": "The", "highlight": "Human Cell", "tail": "in 60 Seconds"},
     "tint": "url(javascript:alert(1))", "emoji": "🧫", "description": "Every organelle.", "tags": null}
  ]
}`

func TestMapleShortsComeFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'shorts'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/shorts/", nil); code != http.StatusNotFound {
		t.Fatalf("no shorts written yet: want 404, got %d", code)
	}

	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('shorts', $1)`, shortsBody); err != nil {
		t.Fatal(err)
	}
	code, page := w.Call(0, http.MethodGet, "/api/v1/site/shorts/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads Maple Shorts without signing in: %d %v", code, page)
	}
	if topics := page["topics"].([]any); len(topics) != 3 || topics[0] != "For You" {
		t.Errorf("the topics in Maple's order: %v", topics)
	}
	if p := page["promises"].([]any); len(p) != 2 || p[1] != "Real teachers" {
		t.Errorf("the promises: %v", p)
	}
	if page["hero_photo_url"] != "/api/v1/site/assets/shorts/hero.jpg" {
		t.Errorf("the hero picture is served from the site images: %v", page["hero_photo_url"])
	}
	clips := page["clips"].([]any)
	if len(clips) != 2 {
		t.Fatalf("both clips, in order: %v", clips)
	}
	first := clips[0].(map[string]any)
	if first["id"] != "s1" || first["title"] != "Multiply Fractions Easily" || first["teacher"] != "Mr. James Kato" ||
		first["teacher_title"] != "Mathematics Teacher" || first["type"] != "Revision tip" || first["tint"] != "#1E3A5F" {
		t.Errorf("a clip's details: %v", first)
	}
	if first["photo_url"] != "/api/v1/site/assets/shorts/s1.jpg" {
		t.Errorf("a clip's picture is served from the site images: %v", first["photo_url"])
	}
	if c := first["caption"].(map[string]any); c["highlight"] != "Fractions" {
		t.Errorf("the caption painted on the clip: %v", c)
	}
	for _, counted := range []string{"views", "likes", "comments"} {
		if first[counted] != 0.0 {
			t.Errorf("a short nobody has watched, rated or commented on yet has no %s: %v", counted, first)
		}
	}
	if _, ok := first["shares"]; ok {
		t.Errorf("nothing counts shares, so none are sent: %v", first)
	}
	second := clips[1].(map[string]any)
	if second["tint"] != "" {
		t.Errorf("a tint that isn't a colour is dropped: %v", second["tint"])
	}
	if second["photo_url"] != nil {
		t.Errorf("a clip with no picture: %v", second["photo_url"])
	}
	if tags, ok := second["tags"].([]any); !ok || len(tags) != 0 {
		t.Errorf("a clip with no tags gets an empty list: %v", second["tags"])
	}
}
