package learnerlesson

import (
	"fmt"
	"net/http"
	"testing"
)

type classWorld struct {
	lessonWorld
	session int64
}

func newClassWorld(t *testing.T) classWorld {
	v := newLessonWorld(t)
	return classWorld{lessonWorld: v, session: v.scalar(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.jit.si/maple-questions', 'jitsi', now(), 60, 30, 4, 'scheduled', 'none', $1) RETURNING id`, v.lesson)}
}

// ask writes a question; opened is when the class got it, or "" for one they haven't had.
func (v classWorld) ask(kind, question string, options []string, correct any, opened bool) int64 {
	v.w.T.Helper()
	if options == nil {
		options = []string{}
	}
	return v.scalar(`INSERT INTO live_class_questions (session_id, kind, question, options, correct, opened_at)
		VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN now() END) RETURNING id`, v.session, kind, question, options, correct, opened)
}

func (v classWorld) shut(question int64) {
	v.exec(`UPDATE live_class_questions SET closed_at = now() WHERE id = $1`, question)
}

func (v classWorld) answer(user, question int64, body map[string]any) (int, map[string]any) {
	return v.w.Call(user, http.MethodPut, fmt.Sprintf("/api/v1/learner/lesson/%d/class-questions/%d/", v.lesson, question), body)
}

func (v classWorld) asked(user int64) []map[string]any {
	v.w.T.Helper()
	code, body := v.w.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/learner/lesson/%d/class-questions/", v.lesson), nil)
	if code != http.StatusOK {
		v.w.T.Fatalf("GET = %d %v", code, body)
	}
	out := []map[string]any{}
	for _, q := range body["questions"].([]any) {
		out = append(out, q.(map[string]any))
	}
	return out
}

func (v classWorld) classmates(n int) []int64 {
	out := make([]int64, n)
	for i := range out {
		out[i] = v.w.Person("student", "student", v.w.School(fmt.Sprintf("Mate School %d", i)))
		v.w.Enrol(v.class, out[i])
	}
	return out
}

func TestALearnerVotesBeforeSeeingWhatTheClassChose(t *testing.T) {
	v := newClassWorld(t)
	mates := v.classmates(2)
	v.ask("vote", "Not yet?", []string{"A", "B"}, nil, false)
	id := v.ask("vote", "Which has roots 2 and 3?", []string{"x² + 5x + 6", "x² − 5x + 6"}, 1, true)

	got := v.asked(v.learner)
	if len(got) != 1 || got[0]["id"] != float64(id) || got[0]["open"] != true || got[0]["mine"] != nil || got[0]["closes_in"] != nil {
		t.Fatalf("only the question the class has: %v", got)
	}
	for _, m := range mates {
		if code, body := v.answer(m, id, map[string]any{"choice": 1}); code != http.StatusOK {
			t.Fatalf("a classmate votes: %d %v", code, body)
		}
	}
	code, body := v.answer(v.learner, id, map[string]any{"choice": 0})
	if code != http.StatusOK || body["mine"].(map[string]any)["choice"] != float64(0) || body["totals"] != nil || body["correct"] != nil {
		t.Errorf("their vote is kept and the class's stays shut: %d %v", code, body)
	}
	if code, body = v.answer(v.learner, id, map[string]any{"choice": 1}); code != http.StatusOK || body["mine"].(map[string]any)["choice"] != float64(1) {
		t.Errorf("they may change their mind until it closes: %d %v", code, body)
	}
	v.shut(id)
	got = v.asked(v.learner)
	if got[0]["open"] != false || fmt.Sprint(got[0]["totals"]) != "[0 3]" || got[0]["correct"] != float64(1) {
		t.Errorf("closed, the class's votes show: %v", got[0])
	}
	if code, body = v.answer(v.learner, id, map[string]any{"choice": 0}); code != http.StatusConflict || body["code"] != "closed" {
		t.Errorf("a vote after it closed: %d %v", code, body)
	}
}

func TestTooFewVotesToShowWithoutTellingWhose(t *testing.T) {
	v := newClassWorld(t)
	id := v.ask("vote", "Which?", []string{"A", "B"}, nil, true)
	v.answer(v.learner, id, map[string]any{"choice": 0})
	v.answer(v.classmates(1)[0], id, map[string]any{"choice": 1})
	v.shut(id)
	if got := v.asked(v.learner); got[0]["totals"] != nil {
		t.Errorf("two votes tell each learner the other's: %v", got[0])
	}
}

func TestSolutionsAreComparedWithoutNames(t *testing.T) {
	v := newClassWorld(t)
	mate := v.classmates(1)[0]
	id := v.ask("compare", "Factorise x² + 7x + 12.", nil, nil, true)
	if code, body := v.answer(mate, id, map[string]any{"text": " (x + 3)(x + 4) "}); code != http.StatusOK || body["mine"].(map[string]any)["text"] != "(x + 3)(x + 4)" {
		t.Fatalf("a solution: %d %v", code, body)
	}
	v.exec(`UPDATE live_class_answers SET shared = true WHERE question_id = $1`, id)
	if got := v.asked(v.learner); len(got[0]["solutions"].([]any)) != 0 {
		t.Errorf("shown before it closed: %v", got[0])
	}
	v.shut(id)
	got := v.asked(v.learner)[0]
	if fmt.Sprint(got["solutions"]) != "[(x + 3)(x + 4)]" {
		t.Errorf("the solution, and nothing of whose it is: %v", got)
	}
}

func TestAnEndTaskIsBetweenTheLearnerAndTheirTeacher(t *testing.T) {
	v := newClassWorld(t)
	mate := v.classmates(1)[0]
	id := v.ask("exit", "What is still unclear?", nil, nil, true)
	v.answer(mate, id, map[string]any{"text": "Why we halve b"})
	v.shut(id)
	got := v.asked(v.learner)[0]
	if got["mine"] != nil || got["totals"] != nil || len(got["solutions"].([]any)) != 0 {
		t.Errorf("a classmate's end task shows nothing: %v", got)
	}
}

func TestAClassQuestionTakesOnlyItsOwnKindOfAnswerFromItsClass(t *testing.T) {
	v := newClassWorld(t)
	vote := v.ask("vote", "Which?", []string{"A", "B"}, nil, true)
	solve := v.ask("compare", "Solve it.", nil, nil, true)
	draft := v.ask("exit", "Later?", nil, nil, false)
	stranger := v.w.Person("student", "student", v.w.School("Elsewhere"))
	for name, c := range map[string]struct {
		user, question int64
		body           map[string]any
		want           int
	}{
		"words to a vote":        {v.learner, vote, map[string]any{"text": "A"}, http.StatusBadRequest},
		"an option not there":    {v.learner, vote, map[string]any{"choice": 2}, http.StatusBadRequest},
		"a choice for a problem": {v.learner, solve, map[string]any{"choice": 0}, http.StatusBadRequest},
		"nothing":                {v.learner, solve, map[string]any{"text": "  "}, http.StatusBadRequest},
		"one not asked yet":      {v.learner, draft, map[string]any{"text": "x"}, http.StatusNotFound},
		"another class's":        {stranger, vote, map[string]any{"choice": 0}, http.StatusNotFound},
		"the teacher":            {v.teacher, vote, map[string]any{"choice": 0}, http.StatusForbidden},
	} {
		if code, body := v.answer(c.user, c.question, c.body); code != c.want {
			t.Errorf("%s: %d %v, want %d", name, code, body, c.want)
		}
	}
	if code, _ := v.w.Call(stranger, http.MethodGet, fmt.Sprintf("/api/v1/learner/lesson/%d/class-questions/", v.lesson), nil); code != http.StatusNotFound {
		t.Errorf("another class's questions: %d", code)
	}
}

func TestALiveClassIsOfferedOnlyUntilItEnds(t *testing.T) {
	v := newClassWorld(t)
	offered := func() bool {
		code, body := v.page(v.learner, fmt.Sprintf("?lesson=%d", v.lesson))
		if code != http.StatusOK {
			t.Fatalf("the page = %d %v", code, body)
		}
		return body["live"] != nil
	}
	v.exec(`DELETE FROM lessons_lessonrecording WHERE lesson_id = $1`, v.lesson)
	if !offered() {
		t.Fatal("a class in session is offered")
	}
	v.exec(`UPDATE live_sessions_livesession SET ended_at = now() WHERE id = $1`, v.session)
	if offered() {
		t.Error("a class its teacher has ended is still offered")
	}
	v.exec(`UPDATE live_sessions_livesession SET ended_at = NULL, scheduled_start = now() - interval '2 days' WHERE id = $1`, v.session)
	if offered() {
		t.Error("a class of two days ago is still offered")
	}
}
