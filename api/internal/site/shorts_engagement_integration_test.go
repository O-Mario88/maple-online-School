package site

import (
	"context"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/safety"
)

const engagementBody = `{
  "topics": ["For You"], "promises": [], "hero_photo": null, "course_slug": "testshort-course",
  "clips": [
    {"id": "testshort-1", "title": "Multiply Fractions Easily", "topic": "Mathematics", "board": "UNEB", "level": "Primary",
     "subject": "Mathematics", "type": "Revision tip", "language": "English", "teacher": "Mr. James Kato",
     "teacher_title": "Mathematics Teacher", "meta": "UNEB · P7", "caption": {"lead": "", "highlight": "", "tail": ""},
     "tint": "#1E3A5F", "emoji": "", "description": "", "tags": []},
    {"id": "testshort-2", "title": "Parts of a Human Cell", "topic": "Science", "board": "IGCSE", "level": "Lower secondary",
     "subject": "Biology", "type": "Concept explanation", "language": "English", "teacher": "Dr. Grace Njeri",
     "teacher_title": "Biology Teacher", "meta": "IGCSE · Grade 9", "caption": {"lead": "", "highlight": "", "tail": ""},
     "tint": "#0E7490", "emoji": "", "description": "", "tags": []}
  ]
}`

// clip finds one short on the Shorts page by id.
func clip(t *testing.T, w interface {
	Call(int64, string, string, any) (int, map[string]any)
}, id string) map[string]any {
	t.Helper()
	code, page := w.Call(0, http.MethodGet, "/api/v1/site/shorts/", nil)
	if code != http.StatusOK {
		t.Fatalf("shorts page: %d %v", code, page)
	}
	for _, c := range page["clips"].([]any) {
		if m := c.(map[string]any); m["id"] == id {
			return m
		}
	}
	t.Fatalf("no short %s on the page", id)
	return nil
}

// Edwin, 18 Dec 2026: "Add the view counts, ratings and comments. and they should be swiped just like Youtube
// shorts or facebook reels." The design's rail rates a short with like and dislike.
func TestShortsCountViewsLikesAndComments(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = 'shorts'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'shorts' AND measure LIKE '%:testshort-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM short_views WHERE short_id LIKE 'testshort-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM short_reactions WHERE short_id LIKE 'testshort-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM short_comments WHERE short_id LIKE 'testshort-%'`)
	}
	clear()
	t.Cleanup(clear)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('shorts', $1)`, engagementBody); err != nil {
		t.Fatal(err)
	}
	// What the clip gathered before Maple kept its own records is brought forward.
	if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES
		('shorts', 'views:testshort-1', 'all', 1000), ('shorts', 'likes:testshort-1', 'all', 50),
		('shorts', 'comments:testshort-1', 'all', 7)`); err != nil {
		t.Fatal(err)
	}

	first := clip(t, w, "testshort-1")
	if first["views"] != 1000.0 || first["likes"] != 50.0 || first["comments"] != 7.0 {
		t.Errorf("the figures brought forward: %v", first)
	}
	if code, page := w.Call(0, http.MethodGet, "/api/v1/site/shorts/", nil); code != http.StatusOK || page["course_slug"] != "testshort-course" {
		t.Errorf("the page names the course its shorts link to: %v", page["course_slug"])
	}
	if second := clip(t, w, "testshort-2"); second["views"] != 0.0 || second["likes"] != 0.0 || second["comments"] != 0.0 {
		t.Errorf("a new short starts at nothing: %v", second)
	}

	// Watching counts, signed in or not.
	if code, _ := w.Call(0, http.MethodPost, "/api/v1/site/shorts/testshort-1/views/", nil); code != http.StatusNoContent {
		t.Fatalf("a visitor's view: %d", code)
	}
	if got := clip(t, w, "testshort-1")["views"]; got != 1001.0 {
		t.Errorf("the view is counted: %v", got)
	}
	if code, _ := w.Call(0, http.MethodPost, "/api/v1/site/shorts/nothing-here/views/", nil); code != http.StatusNotFound {
		t.Errorf("a short Maple doesn't list: %d", code)
	}

	// Rating needs an account; one like or dislike each, changed or taken back.
	learner := w.Person("student", "", 0)
	if code, _ := w.Call(0, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": 1}); code != http.StatusUnauthorized {
		t.Errorf("rating without signing in: %d", code)
	}
	code, got := w.Call(learner, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": 1})
	if code != http.StatusOK || got["likes"] != 51.0 || got["mine"] != 1.0 {
		t.Errorf("a like: %d %v", code, got)
	}
	if _, again := w.Call(learner, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": 1}); again["likes"] != 51.0 {
		t.Errorf("liking twice counts once: %v", again)
	}
	if _, disliked := w.Call(learner, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": -1}); disliked["likes"] != 50.0 || disliked["mine"] != -1.0 {
		t.Errorf("a like changed to a dislike: %v", disliked)
	}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": 3}); code != http.StatusBadRequest {
		t.Errorf("a rating that isn't like, dislike or none: %d", code)
	}
	if code, mine := w.Call(learner, http.MethodGet, "/api/v1/shorts/reactions/", nil); code != http.StatusOK ||
		len(mine["liked"].([]any)) != 0 || len(mine["disliked"].([]any)) != 1 || mine["disliked"].([]any)[0] != "testshort-1" {
		t.Errorf("the learner's own ratings: %d %v", code, mine)
	}
	if _, none := w.Call(learner, http.MethodPut, "/api/v1/shorts/testshort-1/reaction/", map[string]any{"value": 0}); none["mine"] != 0.0 {
		t.Errorf("a rating taken back: %v", none)
	}

	// Comments are public, written by people signed in, and held to the same safety check as messages.
	if code, _ := w.Call(0, http.MethodPost, "/api/v1/shorts/testshort-1/comments/", map[string]any{"body": "Thanks"}); code != http.StatusUnauthorized {
		t.Errorf("commenting without signing in: %d", code)
	}
	code, held := w.Call(learner, http.MethodPost, "/api/v1/shorts/testshort-1/comments/", map[string]any{"body": "Call me on 0772 123 456"})
	if code != http.StatusBadRequest || held["code"] != "held_back" || held["detail"] != safety.ContactHidden {
		t.Errorf("a phone number is held back: %d %v", code, held)
	}
	code, made := w.Call(learner, http.MethodPost, "/api/v1/shorts/testshort-1/comments/", map[string]any{"body": "  This helped me a lot  "})
	if code != http.StatusCreated || made["body"] != "This helped me a lot" || made["author"] == "" {
		t.Fatalf("a comment: %d %v", code, made)
	}
	// Only a first name and an initial are shown, since learners are children.
	var full string
	if err := w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, learner).Scan(&full); err != nil {
		t.Fatal(err)
	}
	if made["author"] == full || made["author"] != shortName(full) {
		t.Errorf("the comment's author is shown as %v (full name %q)", made["author"], full)
	}
	code, list := w.Call(0, http.MethodGet, "/api/v1/site/shorts/testshort-1/comments/", nil)
	if code != http.StatusOK || list["count"] != 8.0 {
		t.Fatalf("a visitor reads the comments: %d %v", code, list)
	}
	if items := list["comments"].([]any); len(items) != 1 || items[0].(map[string]any)["body"] != "This helped me a lot" {
		t.Errorf("the stored comments, newest first: %v", items)
	}
	if got := clip(t, w, "testshort-1")["comments"]; got != 8.0 {
		t.Errorf("the comment is counted on the page: %v", got)
	}
	if code, _ := w.Call(learner, http.MethodPost, "/api/v1/shorts/nothing-here/comments/", map[string]any{"body": "Hello"}); code != http.StatusNotFound {
		t.Errorf("a comment on a short Maple doesn't list: %d", code)
	}
}
