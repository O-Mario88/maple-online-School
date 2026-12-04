package practice

import (
	"fmt"
	"net/http"
	"testing"
)

const recordURL = "/api/v1/learner/practice-record/"

func saveURL(id int64) string     { return fmt.Sprintf("%s%d/save/", listURL, id) }
func attemptsURL(id int64) string { return fmt.Sprintf("%s%d/attempts/", listURL, id) }

// listed finds a test paper in the list by id.
func (p practiceWorld) listed(user, id int64) map[string]any {
	p.w.T.Helper()
	code, body := p.w.Call(user, http.MethodGet, listURL, nil)
	if code != http.StatusOK {
		p.w.T.Fatalf("list: %d %v", code, body)
	}
	for _, paper := range testPapers(p.w.T, body) {
		if paper["id"] == float64(id) {
			return paper
		}
	}
	p.w.T.Fatalf("paper %d not listed", id)
	return nil
}

func (p practiceWorld) record(user int64) map[string]any {
	p.w.T.Helper()
	code, body := p.w.Call(user, http.MethodGet, recordURL, nil)
	if code != http.StatusOK {
		p.w.T.Fatalf("record: %d %v", code, body)
	}
	return body
}

func TestALearnerSavesAPaperAndOnlyTheySeeItSaved(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 2, true)
	other := p.w.Person("student", "student", p.w.School("Other School"))

	if p.listed(p.learner, id)["saved"] != false {
		t.Fatal("a paper starts unsaved")
	}
	for range 2 { // saving twice keeps one save
		if code, body := p.w.Call(p.learner, http.MethodPut, saveURL(id), nil); code != http.StatusOK || body["saved"] != true {
			t.Fatalf("save: %d %v", code, body)
		}
	}
	if p.listed(p.learner, id)["saved"] != true || p.record(p.learner)["saved"] != float64(1) {
		t.Errorf("the learner's paper is saved, once")
	}
	if p.listed(other, id)["saved"] != false || p.record(other)["saved"] != float64(0) {
		t.Errorf("another learner's list is their own")
	}
	if code, _ := p.w.Call(p.learner, http.MethodDelete, saveURL(id), nil); code != http.StatusNoContent {
		t.Fatalf("unsave: %d", code)
	}
	if p.listed(p.learner, id)["saved"] != false || p.record(p.learner)["saved"] != float64(0) {
		t.Errorf("unsaved again")
	}
}

func TestSavingAPaperThatIsNotOfferedIsNotFound(t *testing.T) {
	p := newPracticeWorld(t)
	hidden := p.paper("test-hidden", 2024, 2, false)
	for _, path := range []string{saveURL(hidden), saveURL(999999999), listURL + "abc/save/"} {
		if code, body := p.w.Call(p.learner, http.MethodPut, path, nil); code != http.StatusNotFound {
			t.Errorf("%s: %d %v", path, code, body)
		}
	}
}

func TestTheServerMarksASubmittedAttempt(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 4, true) // the right option is 2 on every question

	// Two right, one wrong, one unanswered: whatever the app counted, the server marks it.
	code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{
		"answers": map[string]int{"1": 2, "2": 2, "3": 0}, "completed": true,
	})
	if code != http.StatusCreated {
		t.Fatalf("attempt: %d %v", code, body)
	}
	if body["answered"] != float64(3) || body["correct"] != float64(2) || body["total"] != float64(4) || body["percent"] != float64(50) ||
		body["completed"] != true || body["paper_id"] != float64(id) || body["title"] != "UCE Mathematics - 2023 Paper 1" {
		t.Errorf("the marked attempt: %v", body)
	}
}

func TestAnAttemptWithAnAnswerThatIsNotOnThePaperIsRefused(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 2, true)
	for name, answers := range map[string]map[string]int{
		"no such question": {"3": 1},
		"no such option":   {"1": 4},
		"negative option":  {"1": -1},
		"not a number":     nil,
	} {
		in := map[string]any{"answers": answers, "completed": true}
		if answers == nil {
			in["answers"] = map[string]any{"one": 1}
		}
		if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), in); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, body)
		}
	}
	// Leaving before answering anything stores nothing.
	if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{}, "completed": false}); code != http.StatusBadRequest {
		t.Errorf("an empty unfinished attempt: %d %v", code, body)
	}
	if p.record(p.learner)["sessions"] != float64(0) {
		t.Error("nothing was stored")
	}
}

func TestAnUnfinishedAttemptIsKeptOnceAndReplacedWhenThePaperIsSubmitted(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 4, true)
	post := func(answers map[string]int, completed bool) {
		t.Helper()
		if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": answers, "completed": completed}); code != http.StatusCreated {
			t.Fatalf("attempt: %d %v", code, body)
		}
	}
	post(map[string]int{"1": 2}, false)
	post(map[string]int{"1": 2, "2": 1}, false)
	rec := p.record(p.learner)
	attempts := rec["attempts"].([]any)
	if rec["sessions"] != float64(1) || len(attempts) != 1 {
		t.Fatalf("one unfinished attempt per paper: %v", rec)
	}
	if a := attempts[0].(map[string]any); a["completed"] != false || a["answered"] != float64(2) || a["percent"] != float64(25) {
		t.Errorf("the latest unfinished attempt: %v", a)
	}
	post(map[string]int{"1": 2, "2": 2, "3": 2, "4": 2}, true)
	rec = p.record(p.learner)
	attempts = rec["attempts"].([]any)
	if rec["sessions"] != float64(1) || attempts[0].(map[string]any)["completed"] != true {
		t.Errorf("submitting replaces the unfinished attempt: %v", rec)
	}
}

func TestProgressIsTheAverageOfTheLastFiveSubmittedPapers(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 4, true)
	if prog := p.record(p.learner)["progress"].(map[string]any); prog["papers"] != float64(0) || prog["percent"] != nil {
		t.Errorf("no progress before any paper: %v", prog)
	}
	// Scores 0, then 100 five times: the last five average 100.
	for i, right := range []int{0, 4, 4, 4, 4, 4} {
		answers := map[string]int{}
		for n := 1; n <= 4; n++ {
			answers[fmt.Sprint(n)] = 0
			if n <= right {
				answers[fmt.Sprint(n)] = 2
			}
		}
		if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": answers, "completed": true}); code != http.StatusCreated {
			t.Fatalf("attempt %d: %d %v", i, code, body)
		}
	}
	// An unfinished attempt does not count towards progress.
	if code, _ := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"1": 0}, "completed": false}); code != http.StatusCreated {
		t.Fatal("unfinished attempt")
	}
	rec := p.record(p.learner)
	prog := rec["progress"].(map[string]any)
	if rec["sessions"] != float64(7) || prog["papers"] != float64(5) || prog["percent"] != float64(100) {
		t.Errorf("seven sessions; the last five submitted average 100: %v", rec)
	}
	if first := rec["attempts"].([]any)[0].(map[string]any); first["completed"] != false {
		t.Errorf("newest first: %v", first)
	}
}

func TestOneLearnersAttemptsAreTheirOwn(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 2, true)
	other := p.w.Person("student", "student", p.w.School("Other School"))
	if code, _ := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"1": 2}, "completed": true}); code != http.StatusCreated {
		t.Fatal("attempt")
	}
	if rec := p.record(other); rec["sessions"] != float64(0) || len(rec["attempts"].([]any)) != 0 {
		t.Errorf("another learner sees none: %v", rec)
	}
}

func TestPracticeRecordsNeedSignIn(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 1, true)
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, recordURL}, {http.MethodPut, saveURL(id)}, {http.MethodDelete, saveURL(id)}, {http.MethodPost, attemptsURL(id)},
	} {
		if code, _ := p.w.Call(0, c.method, c.path, map[string]any{"answers": map[string]int{"1": 0}, "completed": true}); code != http.StatusUnauthorized {
			t.Errorf("%s %s anonymous: %d", c.method, c.path, code)
		}
	}
}

func TestALearnerCannotFloodTheirRecordWithAttempts(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 2, true)
	was := attemptsPerHour
	attemptsPerHour = 2
	t.Cleanup(func() { attemptsPerHour = was })
	in := map[string]any{"answers": map[string]int{"1": 2}, "completed": true}
	for i := range 2 {
		if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), in); code != http.StatusCreated {
			t.Fatalf("attempt %d: %d %v", i, code, body)
		}
	}
	if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), in); code != http.StatusTooManyRequests {
		t.Errorf("a third attempt within the hour: %d %v", code, body)
	}
}
