package site

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A 1×1 transparent PNG.
var pixel = []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82}

const homeBody = `{
  "eyebrow": "Learning without borders",
  "headline": {"lead": "A global online school", "pre": "for a ", "accent": "brighter future."},
  "sub": "Live classes and self-paced subjects.",
  "hero": {"asset": "test/hero.png", "frame": {"w": 916, "h": 513, "left": 620, "phone_x": 150, "phone_w": 528}},
  "sticky_note": "test/hero.png",
  "curricula": [{"code": "UNEB", "region": "Uganda", "badge": "test/badge.png"}],
  "trust": [{"label": "Live & recorded classes", "icon": "check", "color": "#0F7A38"}],
  "stats": [
    {"metric": "learners", "label": "Active Learners", "icon": "person", "color": "#159947"},
    {"metric": "countries", "label": "Countries", "icon": "globe", "color": "#2D4A6E"}
  ],
  "lesson": {
    "title": "The Pythagorean theorem",
    "questions": [{"text": "If a = 3 and b = 4, what is c?", "options": ["5", "6"], "answer": 0}],
    "trophy": "test/badge.png",
    "results": ["See your score"],
    "first_picked": true,
    "copy": {"heading": "Try it", "intro": "Three questions.", "points": [{"label": "Instant score", "icon": "check", "color": "#3E7A97"}],
             "perfect": "All right.", "partial": "Good start.", "finish": "Create a free account"}
  }
}`

const activeLearners = `SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active`

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).Mount(r)
	NewEngagementHandler(NewPostgresStore(w.Pool)).Mount(r, w.Auth.RequireUser)
	w.Router = r
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = 'home'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_assets WHERE key LIKE 'test/%'`)
	})
	return w
}

func count(t *testing.T, w *testkit.World, query string) float64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(context.Background(), query).Scan(&n); err != nil {
		t.Fatalf("count: %v", err)
	}
	return float64(n)
}

func TestTheHomepageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	if _, err := w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = 'home'`); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/home/", nil); code != http.StatusNotFound {
		t.Fatalf("no homepage content yet: want 404, got %d", code)
	}

	for _, key := range []string{"test/hero.png", "test/badge.png"} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, 'image/png', $2)`, key, pixel); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('home', $1)`, homeBody); err != nil {
		t.Fatal(err)
	}

	w.Person("student", "", 0) // someone in a country, so there is a country to count even on an empty database

	code, home := w.Call(0, http.MethodGet, "/api/v1/site/home/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the homepage: %d %v", code, home)
	}
	hero := home["hero"].(map[string]any)
	if hero["photo_url"] != "/api/v1/site/assets/test/hero.png" || hero["frame"].(map[string]any)["phone_x"] != float64(150) {
		t.Errorf("the hero photo is served by the API, with its frame: %v", hero)
	}
	if c := home["curricula"].([]any)[0].(map[string]any); c["code"] != "UNEB" || c["badge_url"] != "/api/v1/site/assets/test/badge.png" {
		t.Errorf("curricula with their badges: %v", c)
	}
	if home["story_video_url"] != nil {
		t.Errorf("no film until one is stored: %v", home["story_video_url"])
	}
	// The figures are counted, never stored.
	stats := home["stats"].([]any)
	learners := count(t, w, activeLearners)
	// Other tests add and remove learners in the same database, so a count that moved between the two is read again.
	for try := 0; try < 20 && stats[0].(map[string]any)["value"] != learners; try++ {
		_, again := w.Call(0, http.MethodGet, "/api/v1/site/home/", nil)
		stats, learners = again["stats"].([]any), count(t, w, activeLearners)
	}
	if got := stats[0].(map[string]any); got["value"] != learners || got["label"] != "Active Learners" {
		t.Errorf("learners are counted: got %v, want %v", got, learners)
	}
	if got := stats[1].(map[string]any)["value"].(float64); got < 1 {
		t.Errorf("countries are counted: %v", got)
	}
	lesson := home["lesson"].(map[string]any)
	if lesson["trophy_url"] != "/api/v1/site/assets/test/badge.png" || lesson["first_picked"] != true || lesson["poster_url"] != nil || lesson["video_url"] != nil {
		t.Errorf("the sample lesson, with no poster or video until there is a video: %v", lesson)
	}

	rec := httptest.NewRecorder()
	w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/site/assets/test/hero.png", nil))
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" || rec.Body.Len() != len(pixel) || rec.Header().Get("Cache-Control") == "" {
		t.Errorf("an image is served with its type and caching: %d %v %d", rec.Code, rec.Header(), rec.Body.Len())
	}
	for _, path := range []string{"/api/v1/site/assets/test/missing.png", "/api/v1/site/assets/../secret"} {
		rec := httptest.NewRecorder()
		w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", path, rec.Code)
		}
	}
}

// reach reads the sign-in panel's figures.
func reach(t *testing.T, w *testkit.World) map[string]any {
	t.Helper()
	code, body := w.Call(0, http.MethodGet, "/api/v1/site/reach/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads Maple's reach: %d %v", code, body)
	}
	return body
}

func TestTheSignInPanelsFiguresAreCountedFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM past_papers WHERE board = 'test-reach'`) })

	figures := map[string]string{
		"learners":  `SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active`,
		"schools":   `SELECT count(*) FROM institutions_institution WHERE is_active AND verified_at IS NOT NULL`,
		"resources": `SELECT (SELECT count(*) FROM resources_contentitem WHERE publication_status = 'published' AND moderation_status = 'approved') + (SELECT count(*) FROM past_papers WHERE published)`,
	}
	counted := func(when string) {
		t.Helper()
		for key, query := range figures {
			shown, stored := countedTogether(t, w, key, query)
			if shown != stored {
				t.Errorf("%s, %s are counted: got %v, want %v", when, key, shown, stored)
			}
		}
	}
	counted("before")

	w.Person("student", "", 0)
	for i, published := range []bool{true, false} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO past_papers (board, subject, year, title, board_name, subject_name, total_marks, questions, free_question, published)
			VALUES ('test-reach', 'maths', $1, 'Mathematics', 'Test board', 'Mathematics', 100, 10, '{}', $2)`, 2000+i, published); err != nil {
			t.Fatal(err)
		}
	}
	counted("with a new learner, a published paper and an unpublished one")
}

// countedTogether reads a figure from the page and from the database. The test groups share one database, so another
// group may add or remove somebody between the two reads: it reads again, a few times, until both agree.
func countedTogether(t *testing.T, w *testkit.World, key, query string) (shown any, stored float64) {
	t.Helper()
	for range 10 {
		shown, stored = reach(t, w)[key], count(t, w, query)
		if shown == stored {
			return shown, stored
		}
		time.Sleep(50 * time.Millisecond)
	}
	return shown, stored
}

// D-14: what Maple counted before its records began is brought forward and added to what the records count, on the
// homepage, the about page and the sign-in panel alike.
func TestTheSitesFiguresAddWhatWasBroughtForward(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	for _, key := range []string{"test/hero.png", "test/badge.png"} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, 'image/png', $2) ON CONFLICT (key) DO NOTHING`, key, pixel); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('home', $1) ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`, homeBody); err != nil {
		t.Fatal(err)
	}
	forward := map[string]float64{"learners": 900_000, "schools": 400, "resources": 9_000, "teachers": 9_000, "countries": 140}
	forget := func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'site'`); err != nil {
			t.Error(err)
		}
	}
	t.Cleanup(forget)
	bringForward := func() {
		t.Helper()
		for measure, n := range forward {
			if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('site', $1, 'all', $2)
				ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, measure, n); err != nil {
				t.Fatal(err)
			}
		}
	}

	// Another test group may add or remove somebody between the two readings, so they are taken again until they agree.
	var wrong []string
	for range 10 {
		forget()
		before := siteFigures(t, w)
		bringForward()
		after := siteFigures(t, w)
		wrong = nil
		for name, was := range before {
			_, metric, _ := strings.Cut(name, " ")
			if want := was + forward[metric]; after[name] != want {
				wrong = append(wrong, fmt.Sprintf("the %s add what was brought forward: got %v, want %v", name, after[name], want))
			}
		}
		if len(wrong) == 0 {
			return
		}
	}
	t.Error(strings.Join(wrong, "\n"))
}

// siteFigures is every figure the sign-in panel and the homepage show, named "panel learners" or "homepage countries".
func siteFigures(t *testing.T, w *testkit.World) map[string]float64 {
	t.Helper()
	figures := map[string]float64{}
	panel := reach(t, w)
	for _, key := range []string{"learners", "schools", "resources"} {
		figures["panel "+key] = panel[key].(float64)
	}
	_, home := w.Call(0, http.MethodGet, "/api/v1/site/home/", nil)
	for _, s := range home["stats"].([]any) {
		stat := s.(map[string]any)
		figures["homepage "+stat["metric"].(string)] = stat["value"].(float64)
	}
	return figures
}
