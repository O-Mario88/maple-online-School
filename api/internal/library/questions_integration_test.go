package library

import (
	"bytes"
	"net/http"
	"testing"
)

// classBook is a school's book Maple holds, and a class whose learner may read it.
type classBook struct {
	shelf
	id    string
	class int64
}

func newClassBook(t *testing.T) classBook {
	t.Helper()
	s := newShelf(t)
	b := classBook{shelf: s, class: s.w.Class(s.school, s.teacher)}
	s.w.Enrol(b.class, s.student)
	b.id = idOf(s.add(t, s.teacher, map[string]any{"title": "Our Environment", "content_type": "textbook", "visibility_scope": "institution", "owner_institution": s.school}))
	if code, res := s.putFile(s.teacher, b.id, pdf); code != http.StatusOK {
		t.Fatalf("upload: %d %v", code, res)
	}
	return b
}

func (b classBook) forClass() string  { return itemsURL + b.id + "/questions/" + itoa(b.class) + "/" }
func (b classBook) forReader() string { return itemsURL + b.id + "/questions/" }
func answerURL(q map[string]any) string {
	n, _ := q["id"].(float64)
	return "/api/v1/library/questions/" + itoa(int64(n)) + "/answer/"
}

func questionsIn(page map[string]any) []map[string]any {
	raw, _ := page["questions"].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, q := range raw {
		m, _ := q.(map[string]any)
		out = append(out, m)
	}
	return out
}

// edition is the file the teacher has in front of them.
func (b classBook) edition(t *testing.T) string {
	t.Helper()
	code, page := b.w.Call(b.teacher, http.MethodGet, b.forClass(), nil)
	e, _ := page["edition"].(string)
	if code != http.StatusOK || e == "" {
		t.Fatalf("the teacher's questions: %d %v", code, page)
	}
	return e
}

func soilQuestion() map[string]any {
	return map[string]any{"from_page": 12, "to_page": 14, "quote": "Topsoil forms slowly.", "question": "Why does bare soil wash away faster?", "note": "Roots hold soil in place."}
}

// ask sets the class's questions and returns them.
func (b classBook) ask(t *testing.T, questions ...map[string]any) []map[string]any {
	t.Helper()
	code, page := b.w.Call(b.teacher, http.MethodPut, b.forClass(), map[string]any{"edition": b.edition(t), "questions": questions})
	if code != http.StatusOK {
		t.Fatalf("set questions: %d %v", code, page)
	}
	return questionsIn(page)
}

func TestATeacherAsksTheirClassAboutPagesOfABook(t *testing.T) {
	b := newClassBook(t)
	edition := b.edition(t)
	for who, user := range map[string]int64{"a colleague who doesn't teach the class": b.colleague, "a learner": b.student} {
		if code, _ := b.w.Call(user, http.MethodGet, b.forClass(), nil); code != http.StatusForbidden {
			t.Errorf("%s: %d", who, code)
		}
	}
	if code, _ := b.w.Call(b.outsider, http.MethodGet, b.forClass(), nil); code == http.StatusOK {
		t.Error("another school's teacher reads nothing")
	}
	with := func(key string, v any) map[string]any { q := soilQuestion(); q[key] = v; return q }
	for name, q := range map[string]map[string]any{
		"no words":             with("question", "  "),
		"no page":              with("from_page", 0),
		"pages back to front":  with("to_page", 3),
		"a question not there": with("id", 999999999),
	} {
		if code, _ := b.w.Call(b.teacher, http.MethodPut, b.forClass(), map[string]any{"edition": edition, "questions": []any{q}}); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	later := map[string]any{"from_page": 20, "to_page": 22, "quote": "", "question": "What would you plant first?", "note": ""}
	got := b.ask(t, later, soilQuestion())
	if len(got) != 2 || got[0]["to_page"] != float64(14) || got[0]["quote"] != "Topsoil forms slowly." || got[1]["to_page"] != float64(22) {
		t.Fatalf("in the order of the book: %v", got)
	}

	code, page := b.w.Call(b.student, http.MethodGet, b.forReader(), nil)
	seen := questionsIn(page)
	if code != http.StatusOK || len(seen) != 2 || seen[0]["question"] != "Why does bare soil wash away faster?" || seen[0]["from_page"] != float64(12) || seen[0]["class_title"] == "" {
		t.Fatalf("the class's learner: %d %v", code, page)
	}
	if _, told := seen[0]["note"]; told {
		t.Error("the teacher's note waits for an answer")
	}
	other := b.w.Person("student", "student", b.school)
	if _, page := b.w.Call(other, http.MethodGet, b.forReader(), nil); len(questionsIn(page)) != 0 {
		t.Errorf("a learner of the school outside the class is asked nothing: %v", page)
	}
	if code, _ := b.w.Call(other, http.MethodPut, answerURL(seen[0]), map[string]any{"answer": "Rain"}); code != http.StatusNotFound {
		t.Errorf("nor may they answer: %d", code)
	}
}

func TestAReadersFirstAnswerStandsAndOnlyThenShowsTheNote(t *testing.T) {
	b := newClassBook(t)
	q := b.ask(t, soilQuestion())[0]
	if code, _ := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"answer": "   "}); code != http.StatusBadRequest {
		t.Errorf("an empty answer: %d", code)
	}
	code, left := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"skip": true})
	if code != http.StatusOK || left["skipped"] != true || left["note"] != nil {
		t.Fatalf("leave it for now: %d %v", code, left)
	}
	code, mine := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"answer": " No roots hold it. "})
	if code != http.StatusOK || mine["answer"] != "No roots hold it." || mine["note"] != "Roots hold soil in place." || mine["skipped"] != false {
		t.Fatalf("answer it later: %d %v", code, mine)
	}
	if code, _ := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"answer": "Roots hold it."}); code != http.StatusConflict {
		t.Errorf("a first answer stands: %d", code)
	}
	if code, _ := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"skip": true}); code != http.StatusConflict {
		t.Errorf("nor is it taken back: %d", code)
	}

	_, page := b.w.Call(b.teacher, http.MethodGet, b.forClass(), nil)
	answers, _ := questionsIn(page)[0]["answers"].([]any)
	if len(answers) != 1 {
		t.Fatalf("the teacher reads it: %v", page)
	}
	changed := soilQuestion()
	changed["id"], changed["question"] = q["id"], "Something else?"
	if code, _ := b.w.Call(b.teacher, http.MethodPut, b.forClass(), map[string]any{"edition": b.edition(t), "questions": []any{changed}}); code != http.StatusConflict {
		t.Errorf("an answered question keeps its words: %d", code)
	}
	if left := b.ask(t); len(left) != 0 {
		t.Errorf("it can be taken off: %v", left)
	}
	var kept int
	if err := b.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM library_question_answers WHERE user_id = $1 AND NOT skipped`, b.student).Scan(&kept); err != nil || kept != 1 {
		t.Errorf("and the answer is kept: %d %v", kept, err)
	}
}

func TestANewEditionHoldsQuestionsUntilTheTeacherChecksThem(t *testing.T) {
	b := newClassBook(t)
	q := b.ask(t, soilQuestion())[0]
	old := b.edition(t)
	if code, _ := b.putFile(b.teacher, b.id, bytes.Replace(pdf, []byte("Catalog"), []byte("Catalog /V 2"), 1)); code != http.StatusOK {
		t.Fatalf("replace the file: %d", code)
	}

	if _, page := b.w.Call(b.student, http.MethodGet, b.forReader(), nil); len(questionsIn(page)) != 0 {
		t.Errorf("its pages may have moved, so learners aren't asked yet: %v", page)
	}
	if code, _ := b.w.Call(b.student, http.MethodPut, answerURL(q), map[string]any{"answer": "Rain"}); code != http.StatusNotFound {
		t.Errorf("nor answer: %d", code)
	}
	if code, _ := b.w.Call(b.teacher, http.MethodPut, b.forClass(), map[string]any{"edition": old, "questions": []any{}}); code != http.StatusConflict {
		t.Errorf("a teacher with the old file open: %d", code)
	}
	_, page := b.w.Call(b.teacher, http.MethodGet, b.forClass(), nil)
	if got := questionsIn(page); len(got) != 1 || got[0]["to_check"] != true {
		t.Fatalf("the teacher is told to check it: %v", page)
	}

	same := soilQuestion()
	same["id"] = q["id"]
	if got := b.ask(t, same); got[0]["to_check"] != true {
		t.Errorf("saving something else doesn't check it for them: %v", got)
	}
	same["from_page"], same["to_page"], same["checked"] = 15, 17, true
	if got := b.ask(t, same); got[0]["to_check"] != false || got[0]["to_page"] != float64(17) {
		t.Fatalf("checked on its new pages: %v", got)
	}
	if _, page := b.w.Call(b.student, http.MethodGet, b.forReader(), nil); len(questionsIn(page)) != 1 {
		t.Errorf("learners are asked again: %v", page)
	}
}

func TestOnlyABookMapleHoldsTakesQuestions(t *testing.T) {
	s := newShelf(t)
	class := s.w.Class(s.school, s.teacher)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Soil on the web", "content_type": "textbook", "external_url": "https://example.org/soil", "visibility_scope": "institution", "owner_institution": s.school}))
	if code, _ := s.w.Call(s.teacher, http.MethodGet, itemsURL+id+"/questions/"+itoa(class)+"/", nil); code != http.StatusConflict {
		t.Errorf("a web address has no pages to point at: %d", code)
	}
}
