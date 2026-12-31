package livesessions

import (
	"fmt"
	"net/http"
	"testing"
)

// questionsOf calls a class's questions as someone, with the path after /questions/.
func (w world) questionsOf(who, sess int64, method, path string, body any) (int, map[string]any) {
	return w.w.Call(who, method, sessionsURL+itoa(sess)+"/questions/"+path, body)
}

// put writes a question as the class's teacher and gives its id.
func (w world) put(t *testing.T, sess int64, body map[string]any) string {
	t.Helper()
	code, out := w.questionsOf(w.teacher, sess, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("write a question: %d %v", code, out)
	}
	qs := out["questions"].([]any)
	return fmt.Sprintf("%.0f", qs[len(qs)-1].(map[string]any)["id"].(float64))
}

func (w world) answers(t *testing.T, question string, learner int64, choice any, answer string) {
	t.Helper()
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO live_class_answers (question_id, user_id, choice, answer) VALUES ($1::text::bigint, $2, $3, $4)`,
		question, learner, choice, answer); err != nil {
		t.Fatalf("answer: %v", err)
	}
}

func theQuestion(t *testing.T, body map[string]any, id string) map[string]any {
	t.Helper()
	for _, q := range body["questions"].([]any) {
		if q := q.(map[string]any); fmt.Sprintf("%.0f", q["id"].(float64)) == id {
			return q
		}
	}
	t.Fatalf("question %s isn't in %v", id, body)
	return nil
}

var roots = map[string]any{"kind": "vote", "question": " Which equation has roots 2 and 3? ", "options": []string{"x² + 5x + 6 = 0", "x² − 5x + 6 = 0"}, "correct": 1}

func TestAVotesAnswersStayShutUntilItCloses(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	id := w.put(t, sess, roots)

	code, body := w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{"seconds": 15})
	q := theQuestion(t, body, id)
	if code != http.StatusOK || q["state"] != "open" || q["closes_in"] != float64(15) || q["question"] != "Which equation has roots 2 and 3?" {
		t.Fatalf("open: %d %v", code, body)
	}
	w.answers(t, id, w.student, 1, "")
	w.answers(t, id, w.classmate, 0, "")
	_, body = w.questionsOf(w.teacher, sess, http.MethodGet, "", nil)
	q = theQuestion(t, body, id)
	if q["answered"] != float64(2) || len(q["answers"].([]any)) != 0 || len(q["totals"].([]any)) != 0 || body["learners"] != float64(2) {
		t.Errorf("while a vote is open its teacher sees how many, not what: %v", q)
	}
	_, body = w.questionsOf(w.teacher, sess, http.MethodPost, id+"/close/", nil)
	q = theQuestion(t, body, id)
	if q["state"] != "closed" || fmt.Sprint(q["totals"]) != "[1 1]" || len(q["answers"].([]any)) != 2 {
		t.Errorf("closed: %v", q)
	}
	if code, _ = w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{}); code != http.StatusConflict {
		t.Errorf("a question the class has had isn't opened again: %d", code)
	}
	if code, _ = w.questionsOf(w.teacher, sess, http.MethodDelete, id+"/", nil); code != http.StatusConflict {
		t.Errorf("one learners answered stays: %d", code)
	}
}

func TestATimedVoteClosesByItselfAfterALittleGrace(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	id := w.put(t, sess, roots)
	w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{"seconds": 15})
	for _, c := range []struct{ ago, state string }{{"5 seconds", "open"}, {"11 seconds", "closed"}} {
		if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_class_questions SET closes_at = now() - $2::text::interval WHERE id = $1::text::bigint`, id, c.ago); err != nil {
			t.Fatal(err)
		}
		_, body := w.questionsOf(w.teacher, sess, http.MethodGet, "", nil)
		if q := theQuestion(t, body, id); q["state"] != c.state {
			t.Errorf("%s after its time = %v, want %s", c.ago, q["state"], c.state)
		}
	}
}

func TestAClassHasOneQuestionAtATimeBesideItsEndTask(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	vote := w.put(t, sess, roots)
	solve := w.put(t, sess, map[string]any{"kind": "compare", "question": "Factorise x² + 7x + 12."})
	exit := w.put(t, sess, map[string]any{"kind": "exit", "question": "What is still unclear?"})
	var body map[string]any
	for _, id := range []string{exit, vote, solve} {
		var code int
		if code, body = w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{}); code != http.StatusOK {
			t.Fatalf("open %s: %d %v", id, code, body)
		}
	}
	got := fmt.Sprint(theQuestion(t, body, exit)["state"], theQuestion(t, body, vote)["state"], theQuestion(t, body, solve)["state"])
	if got != "openclosedopen" && got != "open closed open" {
		t.Errorf("end task, vote, problem = %s", got)
	}
}

func TestTheTeacherShowsSolutionsWithoutNamesOnceTheProblemCloses(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	id := w.put(t, sess, map[string]any{"kind": "compare", "question": "Factorise x² + 7x + 12."})
	w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{})
	w.answers(t, id, w.student, nil, "(x + 3)(x + 4)")
	pick := map[string]any{"learners": []int64{w.student}}
	if code, _ := w.questionsOf(w.teacher, sess, http.MethodPut, id+"/shared/", pick); code != http.StatusConflict {
		t.Errorf("shown while others still answer: %d", code)
	}
	w.questionsOf(w.teacher, sess, http.MethodPost, id+"/close/", nil)
	code, body := w.questionsOf(w.teacher, sess, http.MethodPut, id+"/shared/", pick)
	if a := theQuestion(t, body, id)["answers"].([]any); code != http.StatusOK || len(a) != 1 || a[0].(map[string]any)["shared"] != true {
		t.Errorf("shown: %d %v", code, body)
	}
	_, body = w.questionsOf(w.teacher, sess, http.MethodPut, id+"/shared/", map[string]any{"learners": []int64{}})
	if a := theQuestion(t, body, id)["answers"].([]any); a[0].(map[string]any)["shared"] != false {
		t.Errorf("taken back: %v", a)
	}
	vote := w.put(t, sess, roots)
	if code, _ = w.questionsOf(w.teacher, sess, http.MethodPut, vote+"/shared/", pick); code != http.StatusBadRequest {
		t.Errorf("a vote has no solutions to show: %d", code)
	}
}

func TestOnlyWhoRunsTheClassAsksItQuestions(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	id := w.put(t, sess, roots)
	for _, who := range []int64{w.student, w.colleague, w.outsider, w.parent} {
		for _, c := range []struct{ method, path string }{{http.MethodGet, ""}, {http.MethodPost, ""}, {http.MethodPost, id + "/open/"}, {http.MethodDelete, id + "/"}} {
			if code, _ := w.questionsOf(who, sess, c.method, c.path, roots); code != http.StatusForbidden && code != http.StatusNotFound {
				t.Errorf("user %d %s %s: %d", who, c.method, c.path, code)
			}
		}
	}
	other := w.session(t, w.addLesson(t, "published"))
	if code, _ := w.questionsOf(w.teacher, other, http.MethodPost, id+"/open/", map[string]any{}); code != http.StatusNotFound {
		t.Errorf("another class's question: %d", code)
	}
	if code, body := w.questionsOf(w.teacher, sess, http.MethodDelete, id+"/", nil); code != http.StatusOK || len(body["questions"].([]any)) != 0 {
		t.Errorf("the teacher takes off one nobody answered: %d %v", code, body)
	}
}

func TestAnEndedClassTakesOnlyAnEndTask(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	vote := w.put(t, sess, roots)
	exit := w.put(t, sess, map[string]any{"kind": "exit", "question": "What is still unclear?"})
	if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_sessions_livesession SET ended_at = now() WHERE id = $1`, sess); err != nil {
		t.Fatal(err)
	}
	if code, body := w.questionsOf(w.teacher, sess, http.MethodPost, vote+"/open/", map[string]any{}); code != http.StatusConflict || body["code"] != "ended" {
		t.Errorf("a vote after the class: %d %v", code, body)
	}
	if code, body := w.questionsOf(w.teacher, sess, http.MethodPost, exit+"/open/", map[string]any{}); code != http.StatusOK || theQuestion(t, body, exit)["closes_in"] != float64(24*60*60) {
		t.Errorf("an end task after the class: %d %v", code, body)
	}
}

func TestAClassQuestionIsComplete(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	for name, body := range map[string]map[string]any{
		"no kind":               {"question": "Why?"},
		"no words":              {"kind": "exit", "question": "  "},
		"a vote on one thing":   {"kind": "vote", "question": "Which?", "options": []string{"A"}},
		"five options":          {"kind": "vote", "question": "Which?", "options": []string{"A", "B", "C", "D", "E"}},
		"the same option twice": {"kind": "vote", "question": "Which?", "options": []string{"A", "A "}},
		"an empty option":       {"kind": "vote", "question": "Which?", "options": []string{"A", " "}},
		"a right one not there": {"kind": "vote", "question": "Which?", "options": []string{"A", "B"}, "correct": 2},
		"options on a problem":  {"kind": "compare", "question": "Solve it.", "options": []string{"A", "B"}},
	} {
		if code, out := w.questionsOf(w.teacher, sess, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	id := w.put(t, sess, roots)
	for _, seconds := range []int{0, 14, 1801} {
		if code, _ := w.questionsOf(w.teacher, sess, http.MethodPost, id+"/open/", map[string]any{"seconds": seconds}); code != http.StatusBadRequest {
			t.Errorf("open for %d seconds: %d", seconds, code)
		}
	}
	for range maxQuestions - 1 {
		w.put(t, sess, map[string]any{"kind": "exit", "question": "What is still unclear?"})
	}
	if code, _ := w.questionsOf(w.teacher, sess, http.MethodPost, "", roots); code != http.StatusConflict {
		t.Errorf("one more than a class has room for: %d", code)
	}
}
