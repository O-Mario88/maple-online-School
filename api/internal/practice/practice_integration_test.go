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
		_, _ = w.Pool.Exec(c, `DELETE FROM curriculum_board_links WHERE board LIKE 'test-%'`)
	}
	clear()
	t.Cleanup(clear)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_assets (key, content_type, bytes) VALUES ('testpractice/triangle.png', 'image/png', '\x89')`); err != nil {
		t.Fatal(err)
	}
	// The test boards stand for Uganda's curriculum, test-kicd for Kenya's and test-any for any curriculum.
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO curriculum_board_links (board, track_id, neutral)
		SELECT b, CASE WHEN b = 'test-any' THEN NULL ELSE t.id END, b = 'test-any' FROM curriculum_curriculumtrack t,
		  unnest(ARRAY['test-uce', 'test-hidden', 'test-empty', 'test-labelled', 'test-plain', 'test-any']) AS b WHERE t.code = 'UG_CBC'
		UNION ALL SELECT 'test-kicd', t.id, false FROM curriculum_curriculumtrack t WHERE t.code = 'KE_KICD_CBE'`); err != nil {
		t.Fatal(err)
	}
	p := practiceWorld{w: w}
	p.learner = p.student("student", w.School("Practice School"))
	return p
}

// student is a learner at the school who studies Uganda's curriculum in S4.
func (p practiceWorld) student(role string, school int64) int64 {
	p.w.T.Helper()
	id := p.w.Person(role, "student", school)
	p.studies(id, "UG_CBC", "S4")
	return id
}

// studies sets the learner up in the curriculum's class.
func (p practiceWorld) studies(learner int64, curriculum, class string) {
	p.w.T.Helper()
	if _, err := p.w.Pool.Exec(context.Background(), `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE t.code = $2 AND cl.name = $3 ORDER BY cl.id LIMIT 1
		ON CONFLICT (account_id) DO UPDATE SET track_id = EXCLUDED.track_id, class_level_id = EXCLUDED.class_level_id`,
		learner, curriculum, class); err != nil {
		p.w.T.Fatalf("set up %s %s: %v", curriculum, class, err)
	}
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

// Acceptance audit A45: a paper of four questions was listed as out of 100 marks.
func TestAPaperIsOutOfTheMarksOfTheQuestionsItHas(t *testing.T) {
	p := newPracticeWorld(t)
	full := p.paper("test-uce", 2025, 4, true)
	plain := p.paper("test-plain", 2024, 3, true)
	if _, err := p.w.Pool.Exec(context.Background(), `UPDATE practice_papers SET total_marks = 100 WHERE id = $1`, full); err != nil {
		t.Fatal(err)
	}
	_, body := p.w.Call(p.learner, http.MethodGet, listURL, nil)
	marks := map[float64]any{}
	for _, paper := range testPapers(t, body) {
		marks[paper["id"].(float64)] = paper["marks"]
	}
	if marks[float64(full)] != float64(4) || marks[float64(plain)] != float64(3) {
		t.Errorf("the marks of the questions each has: %v", marks)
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
	if q2["n"] != float64(2) || q2["text"] != "Question 2: find AC." || q2["domain"] != "skills" || q2["solution"] != nil {
		t.Errorf("question 2: %v", q2)
	}
	if url, _ := q2["figure_url"].(string); !strings.HasSuffix(url, "testpractice/triangle.png") || q2["figure_label"] != "Triangle ABC" {
		t.Errorf("question 2's figure as a site image: %v %v", q2["figure_url"], q2["figure_label"])
	}
	if opts := q2["options"].([]any); len(opts) != 4 || opts[2] != "10 cm" {
		t.Errorf("options: %v", opts)
	}
	topic := q2["topic"].(map[string]any)
	if topic["title"] != "Pythagoras’ Theorem" {
		t.Errorf("topic: %v", topic)
	}
	// The solution opens once the learner has answered the question.
	p.w.Call(p.learner, http.MethodPost, fmt.Sprintf("%s%d/answers/", listURL, id), map[string]any{"n": 2, "option": 2})
	_, body = p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	solution := body["questions"].([]any)[1].(map[string]any)["solution"].(map[string]any)
	steps := solution["steps"].([]any)
	scheme := solution["scheme"].(map[string]any)
	if solution["answer"] != float64(2) || solution["summary"] != "AC is 10 cm." || steps[0].(map[string]any)["math"] != "AC² = AB² + BC²" ||
		scheme["award"] != "B1" || scheme["notes"].([]any)[0] != "Units required." {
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
	unsourced := p.paper("test-labelled", 2021, 1, true)
	plain := p.paper("test-plain", 2022, 1, true)
	ctx := context.Background()
	if _, err := p.w.Pool.Exec(ctx, `INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, flag,
		total_marks, duration, questions, files, formulae, free_question, published, updated_at, paper_label)
		SELECT 'test-labelled', 'mathematics', y, 'Mathematics ' || y, 'UNEB', 'UCE', 'Mathematics', 'UCE', '', 100, '2 hours', 10,
		'', '{}', '{}', true, now(), 'official_uneb' FROM unnest(ARRAY[2021, 2022]) y`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = p.w.Pool.Exec(ctx, `DELETE FROM past_papers WHERE board = 'test-labelled'`) })
	if _, err := p.w.Pool.Exec(ctx, `UPDATE practice_papers SET source = 'From the board', permitted_use = 'permission' WHERE id = $1`, labelled); err != nil {
		t.Fatal(err)
	}

	_, body := p.w.Call(p.learner, http.MethodGet, listURL, nil)
	labels := map[float64]any{}
	for _, paper := range testPapers(t, body) {
		labels[paper["id"].(float64)] = paper["label"]
	}
	if labels[float64(labelled)] != "official_uneb" {
		t.Errorf("the label the curriculum review gave the sitting's past paper: %v", labels)
	}
	if labels[float64(unsourced)] != "unclassified" {
		t.Errorf("a paper with no source is called official: %v", labels)
	}
	if labels[float64(plain)] != "unclassified" {
		t.Errorf("a paper whose sitting nobody has labelled is unclassified: %v", labels)
	}
}

// A learner is offered only their own curriculum's practice papers and those for any curriculum, and can neither
// open nor save another curriculum's paper (docs/global-curriculum.md, G4).
func TestALearnerPractisesOnlyTheirCurriculumsPapers(t *testing.T) {
	p := newPracticeWorld(t)
	uganda := p.paper("test-uce", 2023, 2, true)
	kenya := p.paper("test-kicd", 2023, 2, true)
	anyone := p.paper("test-any", 2022, 2, true)
	boards := func(user int64, url string) []string {
		code, body := p.w.Call(user, http.MethodGet, url, nil)
		if code != http.StatusOK {
			t.Fatalf("list %s: %d %v", url, code, body)
		}
		var out []string
		for _, x := range testPapers(t, body) {
			out = append(out, x["board"].(string))
		}
		return out
	}

	if got := boards(p.learner, listURL); fmt.Sprint(got) != "[test-uce test-any]" {
		t.Errorf("Uganda's paper and the one for any curriculum: %v", got)
	}
	if code, _ := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, kenya), nil); code != http.StatusNotFound {
		t.Errorf("another curriculum's paper is not there for them: %d", code)
	}
	if code, _ := p.w.Call(p.learner, http.MethodPut, saveURL(kenya), nil); code != http.StatusNotFound {
		t.Errorf("nor can they save it: %d", code)
	}
	if code, _ := p.w.Call(p.learner, http.MethodGet, listURL+"?curriculum=KE_KICD_CBE", nil); code != http.StatusForbidden {
		t.Errorf("a curriculum they don't study is refused: %d", code)
	}

	kenyan := p.w.Person("student", "", 0)
	p.studies(kenyan, "KE_KICD_CBE", "Grade 9")
	if got := boards(kenyan, listURL); fmt.Sprint(got) != "[test-kicd test-any]" {
		t.Errorf("a Kenyan learner sees Kenya's paper: %v", got)
	}
	if code, _ := p.w.Call(kenyan, http.MethodGet, fmt.Sprintf("%s%d/", listURL, uganda), nil); code != http.StatusNotFound {
		t.Errorf("and not Uganda's: %d", code)
	}
	newcomer := p.w.Person("student", "", 0)
	if got := boards(newcomer, listURL); fmt.Sprint(got) != "[test-any]" {
		t.Errorf("with no curriculum yet, only what is for any curriculum: %v", got)
	}
	if code, _ := p.w.Call(newcomer, http.MethodGet, fmt.Sprintf("%s%d/", listURL, anyone), nil); code != http.StatusOK {
		t.Errorf("which they can open: %d", code)
	}
}

// A learner is shown the papers for the exam at the end of their own level first, whatever their year (audit A47).
func TestTheLearnersOwnExamComesFirst(t *testing.T) {
	p := newPracticeWorld(t)
	add := func(exam string, year int) {
		t.Helper()
		if _, err := p.w.Pool.Exec(context.Background(), `WITH added AS (INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
			VALUES ('test-uce', $1, $2, 'Paper 1', $3, 'Mathematics', 'Maths', 'Section A', 60) RETURNING id)
			INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic) SELECT id, 1, 'Add 2 and 2.', '{3,4}', 1, 'skills', '{}', '{}' FROM added`,
			strings.ToLower(exam)+"-maths", year, exam); err != nil {
			t.Fatal(err)
		}
	}
	add("UACE", 2099)
	add("UCE", 2098)
	first := func(learner int64) any {
		t.Helper()
		_, body := p.w.Call(learner, http.MethodGet, listURL, nil)
		for _, row := range body["papers"].([]any) {
			if paper := row.(map[string]any); paper["board"] == "test-uce" {
				return paper["exam"]
			}
		}
		return nil
	}
	if got := first(p.learner); got != "UCE" {
		t.Errorf("a Senior 4 learner sees %v first", got)
	}
	advanced := p.w.Person("student", "student", p.w.School("Advanced School"))
	p.studies(advanced, "UG_CBC", "S5")
	if got := first(advanced); got != "UACE" {
		t.Errorf("a Senior 5 learner sees %v first", got)
	}
}
