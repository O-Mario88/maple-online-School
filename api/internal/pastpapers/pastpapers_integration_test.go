package pastpapers

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const pageURL = "/api/v1/site/past-papers/"

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).Mount(r)
	w.Router = r
	ctx := context.Background()
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM past_papers WHERE board LIKE 'test-%'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM site_content WHERE key = 'past-papers'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM site_assets WHERE key LIKE 'testpapers/%'`)
	}
	clear()
	t.Cleanup(clear)
	for _, key := range []string{"testpapers/crest.png", "testpapers/figure.png"} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, 'image/png', '\x89')`, key); err != nil {
			t.Fatal(err)
		}
	}
	return w
}

// paper stores a past paper the way the design seed does; only what a test changes is passed.
func paper(t *testing.T, w *testkit.World, board, subject string, year int, published bool) {
	t.Helper()
	_, err := w.Pool.Exec(context.Background(), `INSERT INTO past_papers
		(board, subject, year, title, board_label, board_name, exam, subject_name, level, crest_asset, flag,
		 total_marks, duration, questions, files, formulae, free_question, published)
		VALUES ($1, $2, $3::int, upper($1) || ' ' || initcap($2) || ' ' || $3::text, upper($1) || ' (Test)', 'Test Examinations Board',
		 'UCE (S4)', initcap($2), 'UCE (S4)', 'testpapers/crest.png', '🇺🇬', 100, '2 hours 30 minutes', 17,
		 'Paper 1, Paper 2, Marking Scheme', ARRAY['Pythagoras: c² = a² + b²'],
		 '{"marks": 10, "parts": [{"label": "(a)", "text": "Find AC."}, {"label": "(b)", "text": "Find the area."}],
		   "figure": "testpapers/figure.png", "figure_label": "Right-angled triangle ABC",
		   "expected": [{"part": "(a)", "value": 10, "marks": 5}, {"part": "(b)", "value": 24, "marks": 5}],
		   "solution": ["AC = 10 cm.", "Area = 24 cm²."], "hint": "Pythagoras applies."}', $4)`,
		board, subject, year, published)
	if err != nil {
		t.Fatalf("store paper: %v", err)
	}
}

func TestAPastPaperPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	paper(t, w, "test-uce", "mathematics", 2025, true)
	paper(t, w, "test-uce", "mathematics", 2023, true)
	paper(t, w, "test-uce", "biology", 2024, true)
	paper(t, w, "test-uce", "chemistry", 2024, false)
	paper(t, w, "test-kcse", "mathematics", 2024, true)
	paper(t, w, "test-waec", "english", 2022, true)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_content (key, body) VALUES ('past-papers', $1)`,
		`{"sub": "Real exam. Real experience. Real results.", "photo": "testpapers/figure.png",
		  "benefits": ["Interactive questions (both papers)", "Auto-marking and detailed solutions"],
		  "boards": ["test-kcse", "test-uce"]}`); err != nil {
		t.Fatal(err)
	}

	code, res := w.Call(0, http.MethodGet, pageURL+"test-uce/Mathematics/2025/", nil)
	if code != http.StatusOK {
		t.Fatalf("anyone opens a published paper, any letter case: %d %v", code, res)
	}
	p := res["paper"].(map[string]any)
	if p["title"] != "TEST-UCE Mathematics 2025" || p["year"] != float64(2025) || p["crest_url"] != "/api/v1/site/assets/testpapers/crest.png" ||
		p["total_marks"] != float64(100) || p["questions"] != float64(17) || len(p["formulae"].([]any)) != 1 {
		t.Errorf("the paper's facts: %v", p)
	}
	q := p["question"].(map[string]any)
	if q["marks"] != float64(10) || len(q["parts"].([]any)) != 2 || q["figure_url"] != "/api/v1/site/assets/testpapers/figure.png" ||
		q["figure_label"] != "Right-angled triangle ABC" || len(q["expected"].([]any)) != 2 || q["hint"] != "Pythagoras applies." {
		t.Errorf("question 1, free: %v", q)
	}
	if res["sub"] != "Real exam. Real experience. Real results." || res["hero_url"] != "/api/v1/site/assets/testpapers/figure.png" || len(res["benefits"].([]any)) != 2 {
		t.Errorf("the page's words: %v", res)
	}

	// Boards in the order Maple set, then the rest; each opens its newest paper in this subject if it has one.
	var boards []string
	for _, b := range res["boards"].([]any) {
		row := b.(map[string]any)
		boards = append(boards, row["href"].(string))
		if (row["href"] == "/past-papers/test-uce/mathematics/2025") != row["active"].(bool) {
			t.Errorf("only this paper's board is marked: %v", row)
		}
	}
	want := []string{"/past-papers/test-kcse/mathematics/2024", "/past-papers/test-uce/mathematics/2025", "/past-papers/test-waec/english/2022"}
	if len(boards) != len(want) || boards[0] != want[0] || boards[1] != want[1] || boards[2] != want[2] {
		t.Errorf("the boards: %v, want %v", boards, want)
	}
	// Subjects with a published paper on this board, each at its newest year.
	var subjects []string
	for _, s := range res["subjects"].([]any) {
		subjects = append(subjects, s.(map[string]any)["href"].(string))
	}
	if len(subjects) != 2 || subjects[0] != "/past-papers/test-uce/biology/2024" || subjects[1] != "/past-papers/test-uce/mathematics/2025" {
		t.Errorf("the board's subjects: %v", subjects)
	}

	for _, missing := range []string{"test-uce/chemistry/2024/", "test-uce/mathematics/1999/", "test-uce/mathematics/twenty/", "nope/mathematics/2025/"} {
		if code, _ := w.Call(0, http.MethodGet, pageURL+missing, nil); code != http.StatusNotFound {
			t.Errorf("%s: an unpublished, missing or malformed paper is 404, got %d", missing, code)
		}
	}
}
