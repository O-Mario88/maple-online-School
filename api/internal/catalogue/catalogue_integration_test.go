package catalogue

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).Mount(r)
	w.Router = r
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM catalogue_items WHERE slug LIKE 'test-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_assets WHERE key LIKE 'testcat/%'`)
	})
	return w
}

// item adds a catalogue item with the given slug, popularity and publication.
func item(t *testing.T, w *testkit.World, slug string, popularity int, published bool) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), `INSERT INTO catalogue_items (slug, kind, title, board, level, subject, teacher_name, meta, popularity, published)
		VALUES ($1, 'course', 'Test ' || $1, 'UNEB', 'Primary', 'Mathematics', 'Mr. Kato', 'UNEB • P7', $2, $3) RETURNING id`, slug, popularity, published).Scan(&id); err != nil {
		t.Fatalf("catalogue item %s: %v", slug, err)
	}
	return id
}

func row(list map[string]any, id int64) map[string]any {
	for _, x := range list["results"].([]any) {
		if r := x.(map[string]any); r["id"] == float64(id) {
			return r
		}
	}
	return nil
}

func TestVisitorsBrowseTheCatalogue(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ('testcat/card.jpg', 'image/jpeg', '\x01'), ('testcat/face.png', 'image/png', '\x01')`); err != nil {
		t.Fatal(err)
	}
	top := item(t, w, "test-top", 90, true)
	low := item(t, w, "test-low", 10, true)
	hidden := item(t, w, "test-hidden", 99, false)
	if _, err := w.Pool.Exec(ctx, `UPDATE catalogue_items SET photo_asset = 'testcat/card.jpg', teacher_photo_asset = 'testcat/face.png', price_ugx = 120000, was_ugx = 160000 WHERE id = $1`, top); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO catalogue_course_pages (item_id) VALUES ($1)`, top); err != nil {
		t.Fatalf("course page: %v", err)
	}
	for _, stars := range []int{5, 4, 5} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO catalogue_reviews (item_id, learner_id, rating) VALUES ($1, $2, $3)`, top, w.Person("student", "", 0), stars); err != nil {
			t.Fatalf("review: %v", err)
		}
	}

	code, list := w.Call(0, http.MethodGet, "/api/v1/catalogue/", nil)
	if code != http.StatusOK {
		t.Fatalf("visitors browse the catalogue: %d %v", code, list)
	}
	if row(list, hidden) != nil {
		t.Errorf("an unpublished item isn't listed")
	}
	a, b := row(list, top), row(list, low)
	if a == nil || b == nil {
		t.Fatalf("published items are listed: %v", list)
	}
	// Most popular first.
	order := []float64{}
	for _, x := range list["results"].([]any) {
		if id := x.(map[string]any)["id"].(float64); id == float64(top) || id == float64(low) {
			order = append(order, id)
		}
	}
	if len(order) != 2 || order[0] != float64(top) {
		t.Errorf("most popular first: %v", order)
	}
	if a["slug"] != "test-top" || a["kind"] != "course" || a["board"] != "UNEB" || a["teacher"] != "Mr. Kato" || a["meta"] != "UNEB • P7" ||
		a["photo_url"] != "/api/v1/site/assets/testcat/card.jpg" || a["teacher_photo_url"] != "/api/v1/site/assets/testcat/face.png" ||
		a["price_ugx"] != float64(120000) || a["was_ugx"] != float64(160000) {
		t.Errorf("an item's details: %v", a)
	}
	// Counted from the three reviews: (5 + 4 + 5) / 3 = 4.7.
	if a["rating"] != 4.7 || a["reviews"] != float64(3) {
		t.Errorf("rating and reviews are counted: %v %v", a["rating"], a["reviews"])
	}
	if b["rating"] != float64(0) || b["reviews"] != float64(0) || b["photo_url"] != nil || b["was_ugx"] != nil {
		t.Errorf("an item with no reviews, picture or old price: %v", b)
	}
	// Cards open a course page only where the item has one.
	if a["has_page"] != true || b["has_page"] != false {
		t.Errorf("each item says whether it has a course page: %v %v", a["has_page"], b["has_page"])
	}
}

func TestVisitorsOpenACoursePage(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	course := item(t, w, "test-course", 50, true)
	related := item(t, w, "test-related", 40, true)
	item(t, w, "test-elsewhere", 30, true)
	exec(`UPDATE catalogue_items SET level = 'Upper secondary' WHERE slug = 'test-elsewhere'`)
	teacher := w.Person("teacher", "", 0)
	exec(`UPDATE catalogue_items SET teacher_id = $1 WHERE id = $2`, teacher, course)
	exec(`INSERT INTO catalogue_course_pages (item_id, badge, sub, tags, hours, includes, features, outcomes, outline, sample, plans)
		VALUES ($1, 'Bestseller', 'Master Primary 7 maths.', '{UNEB,Mathematics}', 9, '{"40+ video lessons"}',
		        '[{"title": "Curriculum aligned", "detail": "UNEB 2024", "icon": "map"}]',
		        '[{"title": "Problem solving", "detail": "Apply ideas.", "icon": "sparkle"}]',
		        '[{"title": "Numbers", "hours": 5, "lesson_count": 3, "lessons": [{"title": "Place value", "items": [{"title": "Video", "kind": "video", "mins": 12}]}]},
		          {"title": "Fractions", "hours": 4, "lesson_count": 4, "lessons": []}]',
		        '{"minutes": 5, "questions": [{"text": "3/4 + 2/3?", "options": ["5/7", "17/12"], "answer": 1, "why": "Use 12."}]}',
		        '[{"key": "self", "label": "Self-paced", "price_ugx": 120000, "was_ugx": 160000}]')`, course)
	for _, r := range []struct {
		stars   int
		comment string
	}{{5, "The fractions videos are so clear."}, {4, ""}, {5, "Saturday revision helped."}} {
		exec(`INSERT INTO catalogue_reviews (item_id, learner_id, rating, comment) VALUES ($1, $2, $3, $4)`, course, w.Person("student", "", 0), r.stars, r.comment)
	}

	code, c := w.Call(0, http.MethodGet, "/api/v1/catalogue/test-course/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor opens the course page: %d %v", code, c)
	}
	if it := c["item"].(map[string]any); it["slug"] != "test-course" || it["rating"] != 4.7 || it["reviews"] != float64(3) || it["has_page"] != true {
		t.Errorf("the item with its counted rating: %v", it)
	}
	p := c["page"].(map[string]any)
	if p["badge"] != "Bestseller" || p["sub"] != "Master Primary 7 maths." || len(p["outline"].([]any)) != 2 || len(p["plans"].([]any)) != 1 {
		t.Errorf("what Maple wrote about it: %v", p)
	}
	if tot := p["totals"].(map[string]any); tot["modules"] != float64(2) || tot["lessons"] != float64(7) || tot["hours"] != float64(9) {
		t.Errorf("totals counted from the outline: %v", tot)
	}
	if p["trailer_url"] != nil || p["video_url"] != nil {
		t.Errorf("no trailer until one is stored: %v", p)
	}
	if tc := c["teacher"].(map[string]any); tc["name"] == "" || tc["verified"] != true {
		t.Errorf("the teacher from their account: %v", tc)
	}
	bars := c["rating_bars"].([]any)
	if len(bars) != 5 || bars[0].(float64) < 0.66 || bars[0].(float64) > 0.67 || bars[1].(float64) < 0.33 || bars[4] != float64(0) {
		t.Errorf("the share of five, four … one stars: %v", bars)
	}
	if list := c["review_list"].([]any); len(list) != 2 {
		t.Errorf("reviews with something written: %v", list)
	}
	rel := c["related"].([]any)
	if len(rel) != 1 || rel[0].(map[string]any)["id"] != float64(related) {
		t.Errorf("related: the same curriculum and level only: %v", rel)
	}

	if code, c := w.Call(0, http.MethodGet, "/api/v1/catalogue/test-related/", nil); code != http.StatusOK || c["page"] != nil || c["teacher"] != nil {
		t.Errorf("an item without a page: %d %v", code, c)
	}
	exec(`UPDATE catalogue_items SET published = false WHERE id = $1`, course)
	for _, slug := range []string{"test-course", "test-nothing"} {
		if code, _ := w.Call(0, http.MethodGet, "/api/v1/catalogue/"+slug+"/", nil); code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", slug, code)
		}
	}
}
