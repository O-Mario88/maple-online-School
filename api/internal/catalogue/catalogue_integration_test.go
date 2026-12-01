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
}
