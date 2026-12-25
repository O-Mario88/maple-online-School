package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// An activity may carry a second part: a changed condition the learner meets only after their first answer is
// handed in (docs/learning-framework.md, section 4, step 6). The second part is never in a learner's page before
// then, nor is the criterion that assesses it; it is saved and handed in on its own and locked from then on; the
// first answer stays as it was handed in; and the one assessment of the work covers both.
func TestAChangedConditionOpensAfterTheFirstAnswerIsHandedInAndIsLockedOnItsOwn(t *testing.T) {
	aw := newActivityWorld(t)
	changed := map[string]any{"name": "Changed condition", "competency_id": nil, "evidence": "The second answer",
		"descriptors": map[string]string{"further_practice": "Leaves the first answer as it is", "developing": "Recalculates",
			"demonstrating": "Recalculates and explains the decision"}, "max_marks": 2, "second_part": true}
	second := map[string]any{"prompt": "  A ninth family of five moves in. Would you change your plan?  ",
		"teacher_notes": "45 people now: 13 litres each with 15 left over."}
	with := func(part any, criteria ...any) map[string]any {
		body := aw.water(true)
		rubric := body["rubric"].(map[string]any)
		rubric["criteria"] = append(rubric["criteria"].([]any), criteria...)
		if part != nil {
			body["second_part"] = part
		}
		return body
	}

	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", with(nil, changed)); code != http.StatusBadRequest {
		t.Errorf("a criterion for a second part the activity does not have = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", with(second)); code != http.StatusBadRequest {
		t.Errorf("a second part with no criterion of its own = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", with(map[string]any{"prompt": "  ", "teacher_notes": "Notes"}, changed)); code != http.StatusBadRequest {
		t.Errorf("a second part with nothing to ask = %d %v", code, body)
	}
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", with(second, changed))
	if code != http.StatusCreated {
		t.Fatalf("an activity with a second part = %d %v", code, created)
	}
	id := num(created["id"])
	criteria := list(created["rubric"].(map[string]any)["criteria"])
	part, _ := created["second_part"].(map[string]any)
	if part["prompt"] != "A ninth family of five moves in. Would you change your plan?" || part["teacher_notes"] != "45 people now: 13 litres each with 15 left over." ||
		len(criteria) != 3 || criteria[0]["second_part"] != false || criteria[2]["second_part"] != true {
		t.Fatalf("the teacher's read of the second part = %v, criteria %v", part, criteria)
	}

	path := fmt.Sprintf("activities/%d/", id)
	as := func(learner int64, method, rest string, body any, headers map[string]string) (int, map[string]any) {
		return aw.w.CallWithHeaders(learner, method, fmt.Sprintf("/api/v1/learner/subjects/class-%d/%s%s", aw.class, path, rest), body, headers)
	}
	shown := func(view map[string]any) (any, int) {
		activity, _ := view["activity"].(map[string]any)
		return activity["second_part"], len(list(activity["rubric"].(map[string]any)["criteria"]))
	}
	draft := map[string]any{"plan": "Count people per family first.", "response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations":    map[string]string{"text": "600 ÷ 40 people = 15 litres each"},
		"recommended_solution": map[string]string{"text": "Share by the number of people."}}}
	answer := map[string]any{"response": "  With 45 people each gets 13 litres, so I keep sharing by people.  "}

	// Before the first answer is handed in, the page carries neither the second part nor its criterion.
	_, view := as(aw.learner, http.MethodGet, "", nil, nil)
	if p, n := shown(view); p != nil || n != 2 {
		t.Fatalf("before starting, the learner's page shows second part %v and %d criteria", p, n)
	}
	if code, saved := as(aw.learner, http.MethodPut, "attempt/", draft, nil); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, saved)
	} else if p, n := shown(saved); p != nil || n != 2 {
		t.Errorf("a draft's page shows second part %v and %d criteria", p, n)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", answer, nil); code != http.StatusNotFound {
		t.Errorf("answering the second part before handing in the first = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil, nil); code != http.StatusNotFound {
		t.Errorf("handing in the second part before the first = %d %v", code, body)
	}

	// Handing in the first answer opens the second part: its prompt and its criterion, never the teacher's notes.
	code, view = as(aw.learner, http.MethodPost, "attempt/submit/", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, view)
	}
	p, n := shown(view)
	opened, _ := p.(map[string]any)
	if opened["prompt"] != "A ninth family of five moves in. Would you change your plan?" || opened["teacher_notes"] != "" || n != 3 {
		t.Fatalf("after the first hand-in the page shows %v and %d criteria", p, n)
	}
	work := view["attempt"].(map[string]any)
	attempt, revision := num(work["id"]), num(work["revision"])
	if work["second_response"] != "" || work["second_handed_in_at"] != nil {
		t.Errorf("an unanswered second part = %v, %v", work["second_response"], work["second_handed_in_at"])
	}

	if code, body := as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil, nil); code != http.StatusBadRequest {
		t.Errorf("handing in an empty second part = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPut, "attempt/second-part/", answer, map[string]string{"If-Match": fmt.Sprint(revision)})
	work = view["attempt"].(map[string]any)
	if code != http.StatusOK || work["second_response"] != "With 45 people each gets 13 litres, so I keep sharing by people." || num(work["revision"]) != revision+1 {
		t.Fatalf("saving the second part = %d %v", code, work)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", map[string]any{"response": "From an old page."}, map[string]string{"If-Match": fmt.Sprint(revision)}); code != http.StatusPreconditionFailed {
		t.Errorf("a save of the second part from a page that has moved on = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/", draft, nil); code != http.StatusBadRequest {
		t.Errorf("changing the first answer while answering the second = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil, nil)
	work = view["attempt"].(map[string]any)
	if code != http.StatusOK || work["second_handed_in_at"] == nil || work["status"] != "submitted" {
		t.Fatalf("handing in the second part = %d %v", code, work)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", map[string]any{"response": "I changed my mind."}, nil); code != http.StatusBadRequest {
		t.Errorf("changing the second part once handed in = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil, nil); code != http.StatusBadRequest {
		t.Errorf("handing in the second part twice = %d %v", code, body)
	}
	// The first answer is as it was handed in.
	if handed := list(work["handed_in"]); work["response"] != "Shares by family size." || len(handed) != 1 || handed[0]["response"] != "Shares by family size." {
		t.Errorf("the first answer after the second part = %v, kept %v", work["response"], handed)
	}

	// A classmate who has not handed in sees none of it.
	other := aw.classmate(t)
	_, theirs := as(other, http.MethodGet, "", nil, nil)
	if p, n := shown(theirs); p != nil || n != 2 {
		t.Errorf("a classmate who has not handed in sees second part %v and %d criteria", p, n)
	}

	// The teacher reads both answers with the notes, and one assessment covers every criterion.
	code, read := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	notes, _ := read["activity"].(map[string]any)["second_part"].(map[string]any)
	if code != http.StatusOK || read["second_response"] != "With 45 people each gets 13 litres, so I keep sharing by people." || read["second_handed_in_at"] == nil ||
		notes["teacher_notes"] != "45 people now: 13 litres each with 15 left over." {
		t.Errorf("the teacher's read of the work = %d %v %v", code, read["second_response"], notes)
	}
	results := func(marks int) map[string]any {
		return map[string]any{"outcome": "assessed", "feedback": "A fair plan.", "criteria": []map[string]any{
			{"criterion_id": num(criteria[0]["id"]), "level": "developing", "marks": 6}, {"criterion_id": num(criteria[1]["id"]), "level": "developing", "marks": 3},
			{"criterion_id": num(criteria[2]["id"]), "level": "demonstrating", "marks": marks}}}
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), results(3)); code != http.StatusBadRequest {
		t.Errorf("more marks than the second part carries = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), results(2)); code != http.StatusCreated {
		t.Fatalf("assess both parts = %d %v", code, body)
	}
	if n := aw.scalar(`SELECT count(*) FROM activity_assessments WHERE attempt_id = $1`, attempt); n != 1 {
		t.Errorf("assessments of work with a second part = %d, want 1", n)
	}

	// Work assessed before its second part was handed in is closed: the second part can no longer be answered.
	if code, body := as(other, http.MethodPut, "attempt/", draft, nil); code != http.StatusOK {
		t.Fatalf("the classmate's save = %d %v", code, body)
	}
	code, view = as(other, http.MethodPost, "attempt/submit/", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("the classmate's hand-in = %d %v", code, view)
	}
	late := num(view["attempt"].(map[string]any)["id"])
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", late), results(0)); code != http.StatusCreated {
		t.Fatalf("assess before the second part = %d %v", code, body)
	}
	if code, body := as(other, http.MethodPut, "attempt/second-part/", answer, nil); code != http.StatusBadRequest {
		t.Errorf("answering the second part of assessed work = %d %v", code, body)
	}
	if p, n := shown(mustView(t, as, other)); p == nil || n != 3 {
		t.Errorf("assessed work still shows its second part to read: %v, %d criteria", p, n)
	}
}

func mustView(t *testing.T, as func(int64, string, string, any, map[string]string) (int, map[string]any), learner int64) map[string]any {
	t.Helper()
	code, view := as(learner, http.MethodGet, "", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("open = %d %v", code, view)
	}
	return view
}
