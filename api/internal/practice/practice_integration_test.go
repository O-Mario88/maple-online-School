package practice

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const listURL = "/api/v1/learner/practice-papers/"

type practiceWorld struct {
	w       *testkit.World
	learner int64
}

func newPracticeWorld(t *testing.T) practiceWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM practice_papers WHERE board LIKE 'test-%'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM site_assets WHERE key LIKE 'testpractice/%'`)
	}
	clear()
	t.Cleanup(clear)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_assets (key, content_type, bytes) VALUES ('testpractice/triangle.png', 'image/png', '\x89')`); err != nil {
		t.Fatal(err)
	}
	school := w.School("Practice School")
	return practiceWorld{w: w, learner: w.Person("student", "student", school)}
}

// paper stores a practice paper with `questions` questions (question 2 has a figure and tests skills)
// and returns its id.
func (p practiceWorld) paper(board string, year, questions int, published bool) int64 {
	p.w.T.Helper()
	ctx := context.Background()
	var id int64
	err := p.w.Pool.QueryRow(ctx, `INSERT INTO practice_papers
		(board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes, published)
		VALUES ($1, 'mathematics', $2, 'Paper 1', 'UCE', 'Mathematics', 'Math', 'Section A', 'Practise the objective section.', 90, $3)
		RETURNING id`, board, year, published).Scan(&id)
	if err != nil {
		p.w.T.Fatalf("store paper: %v", err)
	}
	for n := 1; n <= questions; n++ {
		var figure any
		label, domain := "", "knowledge"
		if n == 2 {
			figure, label, domain = "testpractice/triangle.png", "Triangle ABC", "skills"
		}
		_, err := p.w.Pool.Exec(ctx, `INSERT INTO practice_questions
			(paper_id, n, text, figure_asset, figure_label, options, answer, domain, summary, steps, scheme, topic)
			VALUES ($1, $2, $3, $4, $5, ARRAY['7 cm', '8 cm', '10 cm', '12 cm'], 2, $6, 'AC is 10 cm.',
			 '[{"label": "Use Pythagoras:", "math": "AC² = AB² + BC²"}]',
			 '{"award": "B1", "answer": "AC = 10 cm", "notes": ["Units required."]}',
			 '{"title": "Pythagoras’ Theorem", "meta": "S2 Mathematics"}')`,
			id, n, fmt.Sprintf("Question %d: find AC.", n), figure, label, domain)
		if err != nil {
			p.w.T.Fatalf("store question: %v", err)
		}
	}
	return id
}

// testPapers is the listed papers this test stored (the database may hold others).
func testPapers(t *testing.T, body map[string]any) []map[string]any {
	t.Helper()
	raw, ok := body["papers"].([]any)
	if !ok {
		t.Fatalf("no papers in %v", body)
	}
	var out []map[string]any
	for _, r := range raw {
		p := r.(map[string]any)
		if b, _ := p["board"].(string); strings.HasPrefix(b, "test-") {
			out = append(out, p)
		}
	}
	return out
}

func TestALearnerIsOfferedThePublishedPapersThatHaveQuestions(t *testing.T) {
	p := newPracticeWorld(t)
	newer := p.paper("test-uce", 2023, 3, true)
	p.paper("test-uce", 2021, 2, true)
	p.paper("test-hidden", 2024, 2, false)
	p.paper("test-empty", 2025, 0, true)

	code, body := p.w.Call(p.learner, http.MethodGet, listURL, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, body)
	}
	papers := testPapers(t, body)
	if len(papers) != 2 {
		t.Fatalf("the two published papers with questions, newest first: %v", papers)
	}
	first := papers[0]
	if first["id"] != float64(newer) || first["year"] != float64(2023) || first["questions"] != float64(3) ||
		first["title"] != "UCE Mathematics - 2023 Paper 1" || first["section"] != "Section A" || first["minutes"] != float64(90) {
		t.Errorf("a paper's facts: %v", first)
	}
}

func TestAPracticePaperComesWithItsQuestionsInOrder(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)

	code, body := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	if code != http.StatusOK {
		t.Fatalf("paper: %d %v", code, body)
	}
	if body["title"] != "UCE Mathematics - 2023 Paper 1" || body["short_title"] != "UCE Math - 2023 Paper 1" || body["section"] != "Section A" ||
		body["sub"] != "Practise the objective section." || body["minutes"] != float64(90) || body["exam"] != "UCE" ||
		body["subject_name"] != "Mathematics" || body["subject_short"] != "Math" || body["paper"] != "Paper 1" {
		t.Errorf("the paper's facts: %v", body)
	}
	questions := body["questions"].([]any)
	if len(questions) != 3 {
		t.Fatalf("three questions: %v", questions)
	}
	q2 := questions[1].(map[string]any)
	if q2["n"] != float64(2) || q2["text"] != "Question 2: find AC." || q2["answer"] != float64(2) || q2["domain"] != "skills" || q2["summary"] != "AC is 10 cm." {
		t.Errorf("question 2: %v", q2)
	}
	if url, _ := q2["figure_url"].(string); !strings.HasSuffix(url, "testpractice/triangle.png") || q2["figure_label"] != "Triangle ABC" {
		t.Errorf("question 2's figure as a site image: %v %v", q2["figure_url"], q2["figure_label"])
	}
	if opts := q2["options"].([]any); len(opts) != 4 || opts[2] != "10 cm" {
		t.Errorf("options: %v", opts)
	}
	steps := q2["steps"].([]any)
	scheme := q2["scheme"].(map[string]any)
	topic := q2["topic"].(map[string]any)
	if steps[0].(map[string]any)["math"] != "AC² = AB² + BC²" || scheme["award"] != "B1" || scheme["notes"].([]any)[0] != "Units required." || topic["title"] != "Pythagoras’ Theorem" {
		t.Errorf("steps, scheme and topic: %v %v %v", steps, scheme, topic)
	}
	if q1 := questions[0].(map[string]any); q1["figure_url"] != nil {
		t.Errorf("a question with no figure has none: %v", q1["figure_url"])
	}
}

func TestAPaperThatIsNotPublishedIsNotFound(t *testing.T) {
	p := newPracticeWorld(t)
	hidden := p.paper("test-hidden", 2024, 2, false)
	for _, path := range []string{fmt.Sprintf("%s%d/", listURL, hidden), listURL + "999999999/", listURL + "abc/"} {
		if code, body := p.w.Call(p.learner, http.MethodGet, path, nil); code != http.StatusNotFound {
			t.Errorf("%s: %d %v", path, code, body)
		}
	}
}

func TestPracticePapersNeedSignIn(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 1, true)
	for _, path := range []string{listURL, fmt.Sprintf("%s%d/", listURL, id)} {
		if code, _ := p.w.Call(0, http.MethodGet, path, nil); code != http.StatusUnauthorized {
			t.Errorf("%s anonymous: %d", path, code)
		}
	}
}

func TestAPracticePaperCarriesItsPastPapersLabel(t *testing.T) {
	p := newPracticeWorld(t)
	labelled := p.paper("test-labelled", 2022, 1, true)
	plain := p.paper("test-plain", 2022, 1, true)
	ctx := context.Background()
	if _, err := p.w.Pool.Exec(ctx, `INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, flag,
		total_marks, duration, questions, files, formulae, free_question, published, updated_at, paper_label)
		VALUES ('test-labelled', 'mathematics', 2022, 'Mathematics 2022', 'UNEB', 'UCE', 'Mathematics', 'UCE', '', 100, '2 hours', 10,
		'', '{}', '{}', true, now(), 'official_uneb')`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = p.w.Pool.Exec(ctx, `DELETE FROM past_papers WHERE board = 'test-labelled'`) })

	_, body := p.w.Call(p.learner, http.MethodGet, listURL, nil)
	labels := map[float64]any{}
	for _, paper := range testPapers(t, body) {
		labels[paper["id"].(float64)] = paper["label"]
	}
	if labels[float64(labelled)] != "official_uneb" {
		t.Errorf("the label the curriculum review gave the sitting's past paper: %v", labels)
	}
	if labels[float64(plain)] != "unclassified" {
		t.Errorf("a paper whose sitting nobody has labelled is unclassified: %v", labels)
	}
}
