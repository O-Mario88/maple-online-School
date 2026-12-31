package teacherattendance

import (
	"net/http"
	"testing"
)

// Acceptance audit A98: the attendance page's other panels opened nothing. They show what the class left.
func TestAClassLeavesItsQuestionsResourcesAndRegisterChanges(t *testing.T) {
	w := newWorld(t)
	ask := func(kind, question string, options []string, correct any, opened, closed string) int64 {
		return w.scalar(t, `INSERT INTO live_class_questions (session_id, kind, question, options, correct, opened_at, closed_at, written_by)
			VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8) RETURNING id`, w.session, kind, question, options, correct, nullable(opened), nullable(closed), w.teacher)
	}
	at := "2026-01-01T10:00:00Z"
	vote := ask("vote", "Which is larger?", []string{"3/8", "40%"}, 1, at, at)
	running := ask("vote", "Still open", []string{"a", "b"}, 0, at, "")
	exit := ask("exit", "What is still unclear?", []string{}, nil, at, at)
	ask("vote", "Never asked", []string{"a", "b"}, 0, "", "")
	answer := func(question, learner int64, choice any, text string) {
		w.exec(t, `INSERT INTO live_class_answers (question_id, user_id, choice, answer) VALUES ($1, $2, $3, $4)`, question, learner, choice, text)
	}
	answer(vote, w.engaged, 1, "")
	answer(vote, w.late, 0, "")
	answer(running, w.engaged, 0, "")
	answer(exit, w.engaged, nil, "Reverse percentages")
	if code, body := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []map[string]any{
		{"student": w.absentee, "status": "excused", "reason_code": "Medical Excuse", "notes": "Letter"}}}); code != http.StatusOK {
		t.Fatalf("change the register: %d %v", code, body)
	}

	code, got := w.w.Call(w.teacher, http.MethodGet, w.sessionURL()+"review/", nil)
	if code != http.StatusOK {
		t.Fatalf("review: %d %v", code, got)
	}
	questions := got["questions"].([]any)
	if len(questions) != 3 {
		t.Fatalf("a question that was never opened isn't one the class was asked: %v", questions)
	}
	first := questions[0].(map[string]any)
	if first["answered"] != 2.0 || first["right"] != 1.0 || len(first["answers"].([]any)) != 2 {
		t.Errorf("the vote: %v", first)
	}
	if open := questions[1].(map[string]any); open["open"] != true || open["right"] != nil || len(open["answers"].([]any)) != 0 {
		t.Errorf("a vote still open says how many answered and no more: %v", open)
	}
	if said := questions[2].(map[string]any)["answers"].([]any)[0].(map[string]any)["answer"]; said != "Reverse percentages" {
		t.Errorf("the end task: %v", said)
	}
	change := got["changes"].([]any)[0].(map[string]any)
	if change["to"] != "excused" || change["reason"] != "Medical Excuse" || change["notes"] != "Letter" {
		t.Errorf("the change made by hand: %v", change)
	}
	if got["resources"] == nil {
		t.Error("no resources is an empty list")
	}

	_, led := w.w.Call(w.leader, http.MethodGet, w.sessionURL()+"review/", nil)
	if q := led["questions"].([]any)[0].(map[string]any); q["answered"] != 2.0 || len(q["answers"].([]any)) != 0 {
		t.Errorf("a leader gets the counts, not who answered what: %v", q)
	}
	for _, person := range []int64{w.outsider, w.engaged} {
		if code, _ := w.w.Call(person, http.MethodGet, w.sessionURL()+"review/", nil); code == http.StatusOK {
			t.Errorf("person %d read a class that isn't theirs", person)
		}
	}
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}
