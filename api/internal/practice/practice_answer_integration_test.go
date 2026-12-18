package practice

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
)

func answerURL(id int64) string { return fmt.Sprintf("%s%d/answers/", listURL, id) }

// solutions maps each question's number to its solution, or nil where it is still locked.
func solutions(t *testing.T, paper map[string]any) map[int]map[string]any {
	t.Helper()
	out := map[int]map[string]any{}
	for _, raw := range paper["questions"].([]any) {
		q := raw.(map[string]any)
		if _, leaked := q["answer"]; leaked {
			t.Errorf("question %v carries its answer outside the solution: %v", q["n"], q)
		}
		s, _ := q["solution"].(map[string]any)
		out[int(q["n"].(float64))] = s
	}
	return out
}

func TestASolutionStaysLockedUntilTheLearnerAnswersTheQuestion(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)
	p.described(id)
	url := fmt.Sprintf("%s%d/", listURL, id)

	_, before := p.w.Call(p.learner, http.MethodGet, url, nil)
	for n, s := range solutions(t, before) {
		if s != nil {
			t.Errorf("question %d's solution before it is answered: %v", n, s)
		}
	}

	code, got := p.w.Call(p.learner, http.MethodPost, answerURL(id), map[string]any{"n": 2, "option": 1})
	if code != http.StatusOK {
		t.Fatalf("answer question 2: %d %v", code, got)
	}
	solution, _ := got["solution"].(map[string]any)
	if got["n"] != float64(2) || got["option"] != float64(1) || got["correct"] != false || solution["answer"] != float64(2) ||
		solution["summary"] != "AC is 10 cm." {
		t.Errorf("the marked answer and its solution: %v", got)
	}
	steps, _ := solution["steps"].([]any)
	scheme, _ := solution["scheme"].(map[string]any)
	walk, _ := solution["walkthrough"].(map[string]any)
	if len(steps) != 1 || scheme["award"] != "B1" || walk["seconds"] != float64(134) {
		t.Errorf("the worked steps, scheme and the teacher's walkthrough: %v", solution)
	}

	// An answer is final: answering again keeps the first one.
	if _, again := p.w.Call(p.learner, http.MethodPost, answerURL(id), map[string]any{"n": 2, "option": 2}); again["option"] != float64(1) || again["correct"] != false {
		t.Errorf("a second answer to the same question: %v", again)
	}

	_, after := p.w.Call(p.learner, http.MethodGet, url, nil)
	open := solutions(t, after)
	if open[1] != nil || open[3] != nil || open[2] == nil || open[2]["answer"] != float64(2) {
		t.Errorf("only question 2 is unlocked: %v", open)
	}
	resume, _ := after["resume"].(map[string]any)
	if resume == nil || !reflect.DeepEqual(resume["answers"], map[string]any{"2": float64(1)}) {
		t.Errorf("the answer is kept with the sitting: %v", after["resume"])
	}

	other := p.student("other-student", p.w.School("Other School"))
	_, theirs := p.w.Call(other, http.MethodGet, url, nil)
	if s := solutions(t, theirs)[2]; s != nil {
		t.Errorf("another learner's paper stays locked: %v", s)
	}
}

func TestAnAnswerThatIsNotOnThePaperIsRefused(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)
	for name, bad := range map[string]map[string]any{
		"a question past the paper":    {"n": 4, "option": 0},
		"an option the question lacks": {"n": 1, "option": 4},
		"no option":                    {"n": 1},
	} {
		if code, body := p.w.Call(p.learner, http.MethodPost, answerURL(id), bad); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, body)
		}
	}
	hidden := p.paper("test-hidden", 2024, 2, false)
	if code, _ := p.w.Call(p.learner, http.MethodPost, answerURL(hidden), map[string]any{"n": 1, "option": 0}); code != http.StatusNotFound {
		t.Errorf("a paper that is not offered: %d", code)
	}
}

func TestSubmittingThePaperUnlocksEverySolution(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)

	code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"1": 2}, "completed": true})
	if code != http.StatusCreated {
		t.Fatalf("submit: %d %v", code, body)
	}
	got, _ := body["solutions"].([]any)
	if len(got) != 3 {
		t.Fatalf("every question's solution once submitted: %v", body["solutions"])
	}
	third := got[2].(map[string]any)
	if third["n"] != float64(3) || third["solution"].(map[string]any)["answer"] != float64(2) {
		t.Errorf("question 3's solution: %v", third)
	}
}

func TestLeavingPartWayUnlocksOnlyTheAnsweredQuestions(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)

	_, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"3": 0}, "completed": false})
	got, _ := body["solutions"].([]any)
	if len(got) != 1 || got[0].(map[string]any)["n"] != float64(3) {
		t.Errorf("the answered question's solution only: %v", body["solutions"])
	}
}
