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
	h := NewHandler(NewPostgresStore(w.Pool))
	h.Mount(r)
	h.MountLearner(r, w.Auth.RequireUser)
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

// boardItem adds a published catalogue item set by board.
func boardItem(t *testing.T, w *testkit.World, slug, board string) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), `INSERT INTO catalogue_items (slug, kind, title, board, level, subject, teacher_name, meta, popularity, published)
		VALUES ($1, 'course', 'Test ' || $1, $2, 'Any level', 'Mathematics', 'Mr. Kato', $2, 50, true) RETURNING id`, slug, board).Scan(&id); err != nil {
		t.Fatalf("catalogue item %s: %v", slug, err)
	}
	return id
}

// Every catalogue item is tied to the curriculum its board stands for (docs/global-curriculum.md, G4): Uganda's for
// UNEB, Kenya's competency-based curriculum for KICD, none for a board Maple has no curriculum for (KCSE, the legacy
// Kenyan system, stays apart from it), and no curriculum on purpose for an item for any curriculum.
func TestACatalogueItemIsTiedToItsBoardsCurriculum(t *testing.T) {
	w := newWorld(t)
	for slug, board := range map[string]string{"test-ug": "UNEB", "test-uce": "uneb-uce", "test-ke": "KICD", "test-kcse": "KCSE", "test-any": "Any"} {
		boardItem(t, w, slug, board)
	}
	want := map[string]string{"test-ug": "UG_CBC", "test-uce": "UG_CBC", "test-ke": "KE_KICD_CBE", "test-kcse": "", "test-any": "any"}
	rows, err := w.Pool.Query(context.Background(), `SELECT i.slug, CASE WHEN i.curriculum_neutral THEN 'any' ELSE COALESCE(t.code, '') END
		FROM catalogue_items i LEFT JOIN curriculum_curriculumtrack t ON t.id = i.curriculum_id WHERE i.slug LIKE 'test-%'`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var slug, code string
		if err := rows.Scan(&slug, &code); err != nil {
			t.Fatal(err)
		}
		if want[slug] != code {
			t.Errorf("%s is tied to %q, want %q", slug, code, want[slug])
		}
	}
}

// A learner's catalogue holds only their curriculum's items and items for any curriculum, with their curricula as
// the page's choices (Edwin, 16 Dec 2026: the chips show only the curricula the learner is enrolled in).
func TestALearnerSeesOnlyTheirCurriculumsCatalogue(t *testing.T) {
	w := newWorld(t)
	for slug, board := range map[string]string{"test-ug": "UNEB", "test-ke": "KICD", "test-kcse": "KCSE", "test-any": "Any"} {
		boardItem(t, w, slug, board)
	}
	learner := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE t.code = 'UG_CBC' AND cl.name = 'S3'`, learner); err != nil {
		t.Fatal(err)
	}
	slugs := func(body map[string]any) map[string]string {
		out := map[string]string{}
		for _, x := range body["results"].([]any) {
			r := x.(map[string]any)
			if slug := r["slug"].(string); len(slug) > 5 && slug[:5] == "test-" {
				out[slug] = r["curriculum"].(string)
			}
		}
		return out
	}

	code, b := w.Call(learner, http.MethodGet, "/api/v1/learner/catalogue/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's catalogue: %d %v", code, b)
	}
	got := slugs(b)
	if len(got) != 2 || got["test-ug"] != "Uganda CBC" || got["test-any"] != "" {
		t.Errorf("Uganda's item and the one for any curriculum, never Kenya's or KCSE's: %v", got)
	}
	curricula := b["curricula"].([]any)
	if len(curricula) != 1 || curricula[0].(map[string]any)["code"] != "UG_CBC" || curricula[0].(map[string]any)["name"] != "Uganda CBC" {
		t.Errorf("only the curriculum they study to choose from: %v", curricula)
	}
	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/learner/catalogue/?curriculum=KE_KICD_CBE", nil); code != http.StatusForbidden {
		t.Errorf("a curriculum they don't study is refused: %d", code)
	}

	newcomer := w.Person("student", "", 0)
	_, b = w.Call(newcomer, http.MethodGet, "/api/v1/learner/catalogue/", nil)
	if got := slugs(b); len(got) != 1 || len(b["curricula"].([]any)) != 0 {
		t.Errorf("with no curriculum yet, only what is for any curriculum: %v %v", got, b["curricula"])
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/learner/catalogue/", nil); code != http.StatusUnauthorized {
		t.Errorf("a learner's catalogue needs them signed in: %d", code)
	}
}

// A learner's Explore shows each item's class, stage, size and learners, how far they are through it and the teacher
// who set it them, and the stages of their curriculum with their own first; items listed only publicly stay off it and
// items only for learners stay off the public catalogue (migration 00297).
func TestALearnersExploreCarriesClassStageProgressAndAssignments(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	s3 := boardItem(t, w, "test-s3", "UNEB")
	p7 := boardItem(t, w, "test-p7", "UNEB")
	public := boardItem(t, w, "test-public", "UNEB")
	stage := `(SELECT l.id FROM curriculum_educationlevel l JOIN curriculum_curriculumtrack t ON t.id = l.track_id WHERE t.code = 'UG_CBC' AND l.name = $2)`
	exec(`UPDATE catalogue_items SET education_level_id = `+stage+`, class_level = 'S3', size_count = 36, learners_before = 100,
		added_on = '2026-10-30', listing = 'learners' WHERE id = $1`, s3, "Lower Secondary")
	exec(`UPDATE catalogue_items SET education_level_id = `+stage+`, class_level = 'P7' WHERE id = $1`, p7, "Primary")
	exec(`UPDATE catalogue_items SET listing = 'public' WHERE id = $1`, public)

	learner, other := w.Person("student", "", 0), w.Person("student", "", 0)
	for _, who := range []int64{learner, other} {
		exec(`INSERT INTO account_setups (account_id, track_id, class_level_id)
			SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
			JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE t.code = 'UG_CBC' AND cl.name = 'S3'`, who)
	}
	exec(`INSERT INTO catalogue_progress (learner_id, item_id, progress) VALUES ($1, $3, 0.42), ($2, $3, 0.1)`, learner, other, s3)
	exec(`INSERT INTO catalogue_assignments (learner_id, item_id, assigned_by) VALUES ($1, $2, 'Mr. Daniel Ssempala')`, learner, s3)

	code, b := w.Call(learner, http.MethodGet, "/api/v1/learner/catalogue/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's catalogue: %d %v", code, b)
	}
	got := row(b, s3)
	if got == nil || got["class_level"] != "S3" || got["stage"] != "Lower Secondary (S1–S4)" || got["size"] != float64(36) ||
		got["learners"] != float64(102) || got["added_on"] != "2026-10-30" || got["progress"] != 0.42 || got["assigned_by"] != "Mr. Daniel Ssempala" {
		t.Errorf("the S3 item as the learner sees it: %v", got)
	}
	if got := row(b, p7); got == nil || got["stage"] != "Primary (P4–P7 · Maple CBC)" || got["size"] != nil || got["progress"] != float64(0) ||
		got["assigned_by"] != "" || got["added_on"] != nil {
		t.Errorf("the P7 item, with nothing of the learner's: %v", got)
	}
	if row(b, public) != nil {
		t.Error("an item listed only publicly stays off the learner's Explore")
	}
	if stages := b["stages"].([]any); len(stages) != 2 || stages[0] != "Lower Secondary (S1–S4)" || stages[1] != "Primary (P4–P7 · Maple CBC)" {
		t.Errorf("their own stage first, then the stages with items: %v", stages)
	}
	if b["class"] != "S3" {
		t.Errorf("their own class: %v", b["class"])
	}
	if _, theirs := w.Call(other, http.MethodGet, "/api/v1/learner/catalogue/", nil); row(theirs, s3)["progress"] != 0.1 || row(theirs, s3)["assigned_by"] != "" {
		t.Errorf("another learner sees their own progress and no one else's teacher: %v", row(theirs, s3))
	}

	_, pub := w.Call(0, http.MethodGet, "/api/v1/catalogue/", nil)
	if row(pub, s3) != nil || row(pub, public) == nil {
		t.Error("the public catalogue lists items for everyone and public ones, never those only for learners")
	}
}

// D-14: the catalogue carries, for each kind, how many items Maple had before its records began, so Explore's totals
// can add them to what it lists.
func TestTheCatalogueCarriesWhatWasBroughtForward(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'catalogue'`)
	})
	_, list := w.Call(0, http.MethodGet, "/api/v1/catalogue/", nil)
	if bf, ok := list["brought_forward"].(map[string]any); !ok || len(bf) != 0 {
		t.Errorf("nothing is brought forward until a figure is stored: %v", list["brought_forward"])
	}
	for kind, n := range map[string]int64{"course": 1220, "paper": 975} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('catalogue', $1, 'all', $2)
			ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, "kind:"+kind, n); err != nil {
			t.Fatal(err)
		}
	}
	_, list = w.Call(0, http.MethodGet, "/api/v1/catalogue/", nil)
	bf, _ := list["brought_forward"].(map[string]any)
	if bf["course"] != float64(1220) || bf["paper"] != float64(975) || len(bf) != 2 {
		t.Errorf("each kind's figure brought forward: %v", list["brought_forward"])
	}
}
