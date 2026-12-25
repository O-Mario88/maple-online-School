package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// fractions is an exercise on the first topic's outcome with one question of each way it is marked: a multiple
// choice, a short answer, a calculation and a matching question are marked by Maple; a written explanation is
// compared with its model answer by the learner.
func (aw activityWorld) fractions(publish bool) map[string]any {
	return map[string]any{
		"title": "Comparing fractions", "instructions": "Answer every question, then check your work.",
		"class_level_id": aw.level, "subject_id": aw.maths, "topic_id": aw.topics[0], "outcome_id": aw.outcomes[0],
		"difficulty": "standard",
		"questions": []any{
			map[string]any{"type": "multiple_choice", "prompt": "Which is the largest?", "options": []string{"1/2", "2/3", "3/5"}, "answer": 1,
				"explanation": "2/3 is about 0.67, the largest of the three."},
			map[string]any{"type": "short_answer", "prompt": "Write one half in its simplest form.", "accepted": []string{"1/2"}, "marks": 1},
			map[string]any{"type": "calculation", "prompt": "What is 3/4 of 600 litres?", "number": 450, "tolerance": 0, "unit": "litres", "marks": 2,
				"explanation": "600 ÷ 4 × 3 = 450."},
			map[string]any{"type": "matching", "prompt": "Match each fraction to its decimal.", "marks": 2,
				"pairs": []any{map[string]string{"left": "1/4", "right": "0.25"}, map[string]string{"left": "1/2", "right": "0.5"},
					map[string]string{"left": "3/4", "right": "0.75"}}},
			map[string]any{"type": "written_explanation", "prompt": "Explain why 2/3 is larger than 3/5.", "marks": 2,
				"model_answer": "Write both with the denominator 15: 10/15 is larger than 9/15."},
		},
		"publish": publish,
	}
}

func (aw activityWorld) subjectExercises() []map[string]any {
	_, page := aw.get(aw.learner, fmt.Sprintf("class-%d/", aw.class))
	return list(page["exercises"])
}

func (aw activityWorld) topicExercises(topic int64) []map[string]any {
	_, page := aw.get(aw.learner, fmt.Sprintf("class-%d/topics/%d/", aw.class, topic))
	return list(page["exercises"])
}

func TestATeacherWritesAnExerciseForATopicAndOutcome(t *testing.T) {
	aw := newActivityWorld(t)

	code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(false))
	if code != http.StatusCreated || body["status"] != "draft" || len(list(body["questions"])) != 5 {
		t.Fatalf("create = %d %v", code, body)
	}
	id := num(body["id"])
	if len(aw.subjectExercises()) != 0 {
		t.Fatal("a draft exercise reached the learner")
	}

	refused := func(why string, change func(map[string]any)) {
		t.Helper()
		in := aw.fractions(true)
		change(in)
		if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", in); code != http.StatusBadRequest {
			t.Errorf("publishing an exercise %s = %d %v", why, code, body)
		}
	}
	question := func(in map[string]any, n int) map[string]any { return in["questions"].([]any)[n].(map[string]any) }
	refused("without a learning outcome", func(in map[string]any) { delete(in, "outcome_id") })
	refused("with another topic's outcome", func(in map[string]any) { in["outcome_id"] = aw.outcomes[1] })
	refused("with an unknown difficulty", func(in map[string]any) { in["difficulty"] = "impossible" })
	refused("with no questions", func(in map[string]any) { in["questions"] = []any{} })
	refused("with an unknown question type", func(in map[string]any) { question(in, 0)["type"] = "essay" })
	refused("whose right option isn't one of them", func(in map[string]any) { question(in, 0)["answer"] = 3 })
	refused("with a short answer nobody can give", func(in map[string]any) { question(in, 1)["accepted"] = []string{} })
	refused("with a calculation without its answer", func(in map[string]any) { delete(question(in, 2), "number") })
	refused("matching a single pair", func(in map[string]any) {
		question(in, 3)["pairs"] = []any{map[string]string{"left": "1/4", "right": "0.25"}}
	})
	refused("asking for an explanation with no model answer", func(in map[string]any) { question(in, 4)["model_answer"] = "" })

	in := aw.fractions(true)
	if code, body := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("exercises/%d/", id), in); code != http.StatusOK || body["status"] != "published" {
		t.Fatalf("publish = %d %v", code, body)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("exercises/%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("a teacher of another school opened it = %d", code)
	}

	got := aw.subjectExercises()
	if len(got) != 1 || num(got[0]["id"]) != id || got[0]["difficulty"] != "standard" || num(got[0]["questions"]) != 5 ||
		num(got[0]["topic"]) != aw.topics[0] || got[0]["outcome"] != "Compares fractions in a real situation" {
		t.Fatalf("the subject's exercises = %v", got)
	}
	if on := aw.topicExercises(aw.topics[0]); len(on) != 1 {
		t.Errorf("the topic's exercises = %v", on)
	}
	if off := aw.topicExercises(aw.topics[1]); len(off) != 0 {
		t.Errorf("another topic lists it: %v", off)
	}

	code, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("exercises/%d/", id), nil)
	if code != http.StatusOK || view["attempt"] != nil {
		t.Fatalf("open = %d %v", code, view)
	}
	for i, q := range list(view["exercise"].(map[string]any)["questions"]) {
		for _, secret := range []string{"answer", "accepted", "number", "tolerance", "model_answer", "explanation", "pairs"} {
			if _, there := q[secret]; there {
				t.Errorf("question %d shows the learner its %s before they try it", i+1, secret)
			}
		}
	}
	matching := list(view["exercise"].(map[string]any)["questions"])[3]
	if lefts, rights := matching["lefts"].([]any), matching["rights"].([]any); len(lefts) != 3 || len(rights) != 3 || rights[0] != "0.25" {
		t.Errorf("a matching question offers %v and %v", matching["lefts"], matching["rights"])
	}
}

func TestALearnerPractisesAnExerciseAndReadsTheFeedbackAfterwards(t *testing.T) {
	aw := newActivityWorld(t)
	_, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	id := num(body["id"])
	path := fmt.Sprintf("exercises/%d/", id)
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	qs := list(view["exercise"].(map[string]any)["questions"])
	qid := func(n int) string { return fmt.Sprint(num(qs[n]["id"])) }

	answers := map[string]any{
		qid(0): map[string]any{"choice": 0},
		qid(1): map[string]any{"text": " 1/2. "},
		qid(2): map[string]any{"number": 450},
		qid(3): map[string]any{"matches": []string{"0.25", "0.5", "0.75"}},
		qid(4): map[string]any{"text": "Because 10/15 is more than 9/15."},
	}
	partial := map[string]any{qid(0): answers[qid(0)]}
	if code, body := aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": partial}); code != http.StatusBadRequest {
		t.Errorf("checking with questions unanswered = %d %v", code, body)
	}

	code, view := aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": answers})
	if code != http.StatusOK {
		t.Fatalf("check = %d %v", code, view)
	}
	attempt := view["attempt"].(map[string]any)
	results := list(attempt["results"])
	if len(results) != 5 || results[0]["correct"] != false || results[1]["correct"] != true || results[2]["correct"] != true ||
		results[3]["correct"] != true || results[4]["correct"] != nil {
		t.Fatalf("results = %v", results)
	}
	// After the attempt the learner reads what was expected and why.
	marked := list(view["exercise"].(map[string]any)["questions"])
	if num(marked[0]["answer"]) != 1 || marked[0]["explanation"] == "" || marked[4]["model_answer"] == "" {
		t.Errorf("feedback after the attempt = %v", marked)
	}
	if attempt["status"] != "check" || num(attempt["score"]) != 5 || num(attempt["max_score"]) != 8 {
		t.Errorf("before the learner checks their explanation: %v", attempt)
	}
	// A try still waiting for the learner's check has no best yet, so a written answer is never counted as wrong.
	if view["best"] != nil {
		t.Errorf("best before the learner checks = %v", view["best"])
	}
	if got := aw.subjectExercises(); len(got) != 1 || num(got[0]["attempts"]) != 1 || got[0]["best"] != nil {
		t.Errorf("the subject's exercise before the learner checks = %v", got)
	}

	checks := map[string]any{"checks": map[string]string{qid(4): "partly"}}
	code, view = aw.learnerCall(http.MethodPut, path+"attempts/latest/self-check/", checks)
	attempt, _ = view["attempt"].(map[string]any)
	if code != http.StatusOK || num(attempt["score"]) != 6 || attempt["status"] != "developing" {
		t.Fatalf("self-check = %d %v", code, view)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempts/latest/self-check/", map[string]any{"checks": map[string]string{qid(0): "got_it"}}); code != http.StatusBadRequest {
		t.Errorf("checking a question Maple marks = %d", code)
	}

	answers[qid(0)] = map[string]any{"choice": 1}
	if code, view = aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": answers}); code != http.StatusOK || num(view["attempts"]) != 2 {
		t.Fatalf("second try = %d %v", code, view)
	}
	got := aw.subjectExercises()
	if len(got) != 1 || num(got[0]["attempts"]) != 2 || num(got[0]["best"]) != 75 {
		t.Errorf("the subject's exercise after two tries = %v", got)
	}

	code, mine := aw.staff(aw.teacher2, http.MethodGet, "exercises/", nil)
	rows := list(mine["results"])
	if code != http.StatusOK || len(rows) != 1 || num(rows[0]["attempts"]) != 2 || num(rows[0]["learners"]) != 1 {
		t.Fatalf("the teacher's exercises = %d %v", code, mine)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPut, path, aw.fractions(true)); code != http.StatusBadRequest {
		t.Errorf("rewriting an exercise learners have tried = %d %v", code, body)
	}
}

func TestALearnerCorrectsOneAnswerAfterATry(t *testing.T) {
	aw := newActivityWorld(t)
	_, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	path := fmt.Sprintf("exercises/%d/", num(body["id"]))
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	qs := list(view["exercise"].(map[string]any)["questions"])
	answers := map[string]any{}
	for i, a := range []map[string]any{{"choice": 0}, {"text": "1/2"}, {"number": 400}, {"matches": []string{"0.25", "0.5", "0.75"}}, {"text": "10/15"}} {
		answers[fmt.Sprint(num(qs[i]["id"]))] = a
	}
	thought := map[string]any{"thought": " I divided by 4 but forgot to multiply by 3. "}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempts/latest/thought/", thought); code != http.StatusBadRequest {
		t.Errorf("a thought before any try = %d", code)
	}
	try := func() map[string]any {
		t.Helper()
		code, view := aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": answers})
		if code != http.StatusOK {
			t.Fatalf("try = %d %v", code, view)
		}
		return view["attempt"].(map[string]any)
	}
	first := try()
	ask, _ := first["ask"].(map[string]any)
	if num(ask["question"]) != num(qs[2]["id"]) || ask["kind"] != "correct" || first["thought"] != "" {
		t.Fatalf("asked = %v", first["ask"])
	}
	code, view := aw.learnerCall(http.MethodPut, path+"attempts/latest/thought/", thought)
	after, _ := view["attempt"].(map[string]any)
	if code != http.StatusOK || after["thought"] != "I divided by 4 but forgot to multiply by 3." || num(after["score"]) != num(first["score"]) {
		t.Fatalf("thought = %d %v", code, after)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempts/latest/thought/", map[string]any{"thought": strings.Repeat("a", 1001)}); code != http.StatusBadRequest {
		t.Errorf("too long = %d", code)
	}
	if second := try(); second["ask"] != nil {
		t.Errorf("the next try asks again: %v", second["ask"])
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempts/latest/thought/", thought); code != http.StatusBadRequest {
		t.Errorf("a thought nobody asked for = %d", code)
	}
}

func TestATeacherSeesWhichLearnersHaveAGapOnTheOutcome(t *testing.T) {
	aw := newActivityWorld(t)
	_, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	id := num(body["id"])
	path := fmt.Sprintf("exercises/%d/", id)
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	qs := list(view["exercise"].(map[string]any)["questions"])
	qid := func(n int) string { return fmt.Sprint(num(qs[n]["id"])) }
	wrong := map[string]any{
		qid(0): map[string]any{"choice": 2},
		qid(1): map[string]any{"text": "2/4"},
		qid(2): map[string]any{"number": 400},
		qid(3): map[string]any{"matches": []string{"0.5", "0.25", "0.75"}},
		qid(4): map[string]any{"text": "I don't know."},
	}
	aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": wrong})
	_, view = aw.learnerCall(http.MethodPut, path+"attempts/latest/self-check/", map[string]any{"checks": map[string]string{qid(4): "not_yet"}})
	if attempt, _ := view["attempt"].(map[string]any); attempt["status"] != "gap" {
		t.Fatalf("a learner who got most of it wrong = %v", view)
	}
	_, mine := aw.staff(aw.teacher2, http.MethodGet, "exercises/", nil)
	if rows := list(mine["results"]); len(rows) != 1 || num(rows[0]["gaps"]) != 1 {
		t.Errorf("the teacher's view of gaps = %v", rows)
	}
}

// TestAnExerciseBalancesFoundationAndAppliedQuestions: a teacher sets a foundation question beside Maple's
// competency-based kind, which works from a real-life situation; the learner sees which is which, with the situation.
func TestAnExerciseBalancesFoundationAndAppliedQuestions(t *testing.T) {
	aw := newActivityWorld(t)
	in := aw.fractions(true)
	in["questions"] = []any{
		map[string]any{"type": "calculation", "style": "foundation", "prompt": "Calculate 3/4 + 1/8.", "number": 0.875, "tolerance": 0.001},
		map[string]any{"type": "calculation", "style": "applied", "prompt": "How many kilograms of maize does the farmer keep?",
			"stimulus": "A farmer harvested 100 kg of maize and sold 3/4 of it at the market.", "number": 25, "unit": "kg"},
	}
	code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", in)
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, body)
	}
	if qs := list(body["questions"]); qs[0]["style"] != "foundation" || qs[1]["style"] != "applied" {
		t.Errorf("the teacher's styles are kept: %v", qs)
	}
	_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("exercises/%d/", num(body["id"])), nil)
	qs := list(view["exercise"].(map[string]any)["questions"])
	if qs[1]["style"] != "applied" || qs[1]["stimulus"] != "A farmer harvested 100 kg of maize and sold 3/4 of it at the market." {
		t.Errorf("the learner sees the applied question with its situation: %v", qs[1])
	}

	in = aw.fractions(true)
	in["questions"] = []any{map[string]any{"type": "calculation", "style": "applied", "prompt": "How much is left?", "number": 25}}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", in); code != http.StatusBadRequest {
		t.Errorf("an applied question without its situation = %d %v", code, body)
	}
}
