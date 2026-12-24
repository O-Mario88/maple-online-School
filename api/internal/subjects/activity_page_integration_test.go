package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The learner's activity page (Edwin's design of 24 December 2026) draws an activity's situation as a table, takes
// the first answer in four steps and asks the second part as questions of its own. The API carries each of those:
// the teacher writes the table and the questions, the learner's step-by-step work is stored as they wrote it and
// read by the teacher in the same words, and the page may show that a second part exists before the first answer
// is handed in, but never what it asks.
func TestTheActivityPageReadsItsSituationStepsAndSecondPartFromTheAPI(t *testing.T) {
	aw := newActivityWorld(t)
	money := func(n int) map[string]any { return map[string]any{"amount": n, "currency": "UGX"} }
	words := func(s string) map[string]any { return map[string]any{"text": s} }
	table := func(rows ...any) map[string]any {
		return map[string]any{"title": "  Business details ", "columns": []any{map[string]any{"label": "Maize", "picture": ""}, map[string]any{"label": "Beans", "picture": ""}}, "rows": rows}
	}
	row := func(label, short string, cells ...any) map[string]any {
		return map[string]any{"label": label, "short": short, "cells": cells}
	}
	situation := table(row("Purchase price per bag", "Purchase", money(80000), money(100000)), row("Maximum demand", "Demand", words("5 bags"), words("3 bags")))
	question := func(kind, prompt string, more map[string]any) map[string]any {
		q := map[string]any{"kind": kind, "prompt": prompt}
		for k, v := range more {
			q[k] = v
		}
		return q
	}
	figures := []any{map[string]any{"key": "total_cost", "label": "Total cost (UGX)"}, map[string]any{"key": "profit", "label": "Profit (UGX)"}}
	detail := func(questions ...any) map[string]any {
		return map[string]any{"title": "What if the cost changes?", "intro": "Transport for beans has increased.", "heading": "Revisit your decision",
			"table_note": "Prices in UGX before the change",
			"change":     map[string]any{"label": "Transport per bag of beans", "currency": "UGX", "from": 10000, "to": 15000, "picture": ""},
			"questions":  questions}
	}
	asked := detail(question("text", "Which calculations will change?", map[string]any{"placeholder": "Explain what changes and why..."}),
		question("figures", "Recalculate the profit for beans.", map[string]any{"fields": figures}),
		question("choice", "Would you keep your original recommendation?", map[string]any{"options": []string{"Yes", "No"}, "placeholder": "Use your figures..."}))
	changed := map[string]any{"name": "Changed condition", "competency_id": nil, "evidence": "The second answer",
		"descriptors": map[string]string{"further_practice": "Leaves the first answer as it is", "developing": "Recalculates",
			"demonstrating": "Recalculates and explains the decision"}, "max_marks": 2, "second_part": true}
	with := func(situation, detail any) map[string]any {
		body := aw.water(true)
		rubric := body["rubric"].(map[string]any)
		rubric["criteria"] = append(rubric["criteria"].([]any), changed)
		body["situation"] = situation
		body["second_part"] = map[string]any{"prompt": "Transport of beans is now UGX 15,000 a bag. Would you change your plan?", "teacher_notes": "Beans fall to 45,000.", "detail": detail}
		return body
	}

	// What a teacher may not write.
	for name, body := range map[string]map[string]any{
		"a row with a cell missing":           with(table(row("Purchase price per bag", "Purchase", money(80000))), asked),
		"a cell that is both money and words": with(table(row("Demand", "Demand", map[string]any{"amount": 5, "currency": "UGX", "text": "5 bags"}, words("3 bags"))), asked),
		"a kind of question nobody knows":     with(situation, detail(question("essay", "Write about it.", nil))),
		"figures with nothing to fill in":     with(situation, detail(question("figures", "Recalculate.", nil))),
		"a choice of one":                     with(situation, detail(question("choice", "Keep it?", map[string]any{"options": []string{"Yes"}}))),
		"a second part that asks nothing":     with(situation, detail()),
	} {
		if code, answer := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, answer)
		}
	}

	code, created := aw.staff(aw.teacher2, http.MethodPost, "", with(situation, asked))
	if code != http.StatusCreated {
		t.Fatalf("an activity with a table and a second part's questions = %d %v", code, created)
	}
	id := num(created["id"])
	read, _ := created["situation"].(map[string]any)
	rows := list(read["rows"])
	if read["title"] != "Business details" || len(list(read["columns"])) != 2 || len(rows) != 2 || num(list(rows[0]["cells"])[0]["amount"]) != 80000 ||
		list(rows[1]["cells"])[1]["text"] != "3 bags" {
		t.Fatalf("the teacher's read of the situation = %v", read)
	}
	part, _ := created["second_part"].(map[string]any)
	if d, _ := part["detail"].(map[string]any); len(list(d["questions"])) != 3 || num(d["change"].(map[string]any)["to"]) != 15000 || created["has_second_part"] != true || num(created["total_marks"]) != 17 {
		t.Fatalf("the teacher's read of the second part = %v, has %v, marks %v", part, created["has_second_part"], created["total_marks"])
	}

	as := func(learner int64, method, rest string, body any) (int, map[string]any) {
		return aw.w.Call(learner, method, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/%s", aw.class, id, rest), body)
	}

	// Before hand-in the page has the table and knows a second part exists and what the whole is marked out of, and
	// nothing of what the second part asks.
	_, view := as(aw.learner, http.MethodGet, "", nil)
	activity := view["activity"].(map[string]any)
	if s, _ := activity["situation"].(map[string]any); s["title"] != "Business details" || activity["has_second_part"] != true || activity["second_part"] != nil ||
		num(activity["total_marks"]) != 17 || len(list(activity["rubric"].(map[string]any)["criteria"])) != 2 {
		t.Fatalf("the page before the first hand-in = situation %v, has %v, second part %v, marks %v", activity["situation"], activity["has_second_part"], activity["second_part"], activity["total_marks"])
	}

	work := func(strategy string, answers ...string) map[string]any {
		return map[string]any{"work": map[string]any{"step": "solve",
			"understand": map[string]any{"task": "  Choose maize or beans and say why. ", "information": "Prices, transport and demand."},
			"plan":       map[string]any{"strategies": []string{"table", strategy}, "why": "To see both side by side.", "steps": []string{"Cost of a bag", " ", "Profit of each"}, "prediction": "Beans earn more."},
			"solve": map[string]any{"answers": answers, "checks": []string{"answered", "units"},
				"changes": []any{map[string]any{"not_working": "My table had no transport.", "strategy": "formula", "why": "Profit is sales less all costs."}}},
			"reflect": map[string]any{"sense": "Yes, both profits are below the money spent."}}}
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/", work("guess", "4 bags and 3 bags")); code != http.StatusBadRequest {
		t.Errorf("a strategy the page does not offer = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/", work("compare", "one", "two", "three", "four")); code != http.StatusBadRequest {
		t.Errorf("more answers than the activity has tasks = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPut, "attempt/", work("compare", "4 bags of maize, 3 of beans", "Both make UGX 60,000"))
	if code != http.StatusOK {
		t.Fatalf("saving the step-by-step work = %d %v", code, view)
	}
	saved := view["attempt"].(map[string]any)
	kept, _ := saved["work"].(map[string]any)
	understand, _ := kept["understand"].(map[string]any)
	plan, _ := kept["plan"].(map[string]any)
	if kept["step"] != "solve" || understand["task"] != "Choose maize or beans and say why." || len(list2(plan["steps"])) != 2 {
		t.Errorf("the saved work = %v", kept)
	}
	// The same work in the words the teacher's marking page and the kept hand-in read.
	if u, p, r := fmt.Sprint(saved["understanding"]), fmt.Sprint(saved["plan"]), fmt.Sprint(saved["response"]); !strings.Contains(u, "Choose maize or beans and say why.") ||
		!strings.Contains(p, "Compare alternatives") || !strings.Contains(p, "Profit of each") || !strings.Contains(r, "Both make UGX 60,000") ||
		!strings.Contains(r, "My table had no transport.") {
		t.Errorf("the work as text = understanding %q, plan %q, response %q", u, p, r)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/", map[string]any{"plan": "From the old page.", "response": "Typed as one answer."}); code != http.StatusBadRequest {
		t.Errorf("a plain save over step-by-step work = %d %v", code, body)
	}

	// Hand-in needs an answer to every task, and nothing else: the answers are the evidence.
	if code, body := as(aw.learner, http.MethodPost, "attempt/submit/", nil); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "task 3") {
		t.Errorf("handing in with task 3 unanswered = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/", work("compare", "4 bags of maize, 3 of beans", "Both make UGX 60,000", "Beans: the return is higher")); code != http.StatusOK {
		t.Fatalf("saving the last answer = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPost, "attempt/submit/", nil)
	if code != http.StatusOK {
		t.Fatalf("handing in the step-by-step work = %d %v", code, view)
	}
	handed := list(view["attempt"].(map[string]any)["handed_in"])
	if len(handed) != 1 || handed[0]["work"] == nil {
		t.Errorf("the kept hand-in = %v", handed)
	}
	opened, _ := view["activity"].(map[string]any)["second_part"].(map[string]any)
	d, _ := opened["detail"].(map[string]any)
	if opened["teacher_notes"] != "" || d["title"] != "What if the cost changes?" || len(list(d["questions"])) != 3 {
		t.Fatalf("the second part once the first answer is in = %v", opened)
	}

	// The second part is answered question by question.
	answers := func(total, choice, why string) map[string]any {
		return map[string]any{"answers": []any{map[string]any{"text": "Only the beans' cost and profit."},
			map[string]any{"figures": map[string]string{"total_cost": total, "profit": "45000"}}, map[string]any{"choice": choice, "text": why}}}
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", map[string]any{"answers": []any{map[string]any{"text": "Only beans."},
		map[string]any{"figures": map[string]string{"loss": "1"}}, map[string]any{}}}); code != http.StatusBadRequest {
		t.Errorf("a figure the question does not ask for = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", answers("345000", "Maybe", "")); code != http.StatusBadRequest {
		t.Errorf("a choice that is not offered = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", map[string]any{"response": "One long answer."}); code != http.StatusBadRequest {
		t.Errorf("one plain answer to a second part that asks questions = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPut, "attempt/second-part/", answers("", "No", "Maize now earns more."))
	second := view["attempt"].(map[string]any)
	if code != http.StatusOK || len(list(second["second_answers"])) != 3 || !strings.Contains(fmt.Sprint(second["second_response"]), "Maize now earns more.") {
		t.Fatalf("saving the second part's answers = %d %v", code, second)
	}
	if code, body := as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "question 2") {
		t.Errorf("handing in the second part with a figure missing = %d %v", code, body)
	}
	if code, body := as(aw.learner, http.MethodPut, "attempt/second-part/", answers("345000", "No", "Maize now earns more.")); code != http.StatusOK {
		t.Fatalf("saving the missing figure = %d %v", code, body)
	}
	code, view = as(aw.learner, http.MethodPost, "attempt/second-part/submit/", nil)
	if code != http.StatusOK || view["attempt"].(map[string]any)["second_handed_in_at"] == nil {
		t.Fatalf("handing in the second part = %d %v", code, view)
	}

	// The teacher reads the steps and the answers as the learner wrote them, with the same text beside them.
	attempt := num(view["attempt"].(map[string]any)["id"])
	code, marked := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if code != http.StatusOK || marked["work"] == nil || len(list(marked["second_answers"])) != 3 ||
		!strings.Contains(fmt.Sprint(marked["second_response"]), "Total cost (UGX): 345000") || !strings.Contains(fmt.Sprint(marked["response"]), "Beans: the return is higher") {
		t.Errorf("the teacher's read of the work = %d work %v second %v", code, marked["work"], marked["second_response"])
	}

	// A classmate who has not handed in still sees nothing of what the second part asks.
	_, theirs := as(aw.classmate(t), http.MethodGet, "", nil)
	if a := theirs["activity"].(map[string]any); a["second_part"] != nil || a["has_second_part"] != true {
		t.Errorf("a classmate who has not handed in sees second part %v", a["second_part"])
	}
}

// list2 is a JSON array of anything, as a slice.
func list2(v any) []any {
	out, _ := v.([]any)
	return out
}

// The page's "What you'll learn" card is the teacher's own short lines. An activity that has none says so with an
// empty list, and the page then falls back on the outcomes the activity assesses.
func TestAnActivitySaysWhatTheLearnerWillLearnInTheTeachersWords(t *testing.T) {
	aw := newActivityWorld(t)
	with := func(goals ...string) map[string]any {
		body := aw.water(true)
		body["learning_goals"] = goals
		return body
	}
	seven := []string{"One", "Two", "Three", "Four", "Five", "Six", "Seven"}
	for name, body := range map[string]map[string]any{
		"more lines than the card holds": with(seven...),
		"a line too long for the card":   with(strings.Repeat("a", 121)),
	} {
		if code, answer := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, answer)
		}
	}

	code, created := aw.staff(aw.teacher2, http.MethodPost, "", with("  Calculate total costs ", " ", "Compare percentage profit", "Justify a business decision"))
	if code != http.StatusCreated {
		t.Fatalf("an activity with what the learner will learn = %d %v", code, created)
	}
	id := num(created["id"])
	if goals := list2(created["learning_goals"]); len(goals) != 3 || goals[0] != "Calculate total costs" || goals[2] != "Justify a business decision" {
		t.Fatalf("the teacher's read of what the learner will learn = %v", created["learning_goals"])
	}
	path := fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, id)
	_, view := aw.w.Call(aw.learner, http.MethodGet, path, nil)
	if goals := list2(view["activity"].(map[string]any)["learning_goals"]); len(goals) != 3 || goals[1] != "Compare percentage profit" {
		t.Fatalf("the learner's read of what they will learn = %v", view["activity"])
	}

	// An edit keeps only what it sends, and an activity with none has an empty list, never null.
	if code, edited := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.water(true)); code != http.StatusOK || edited["learning_goals"] == nil || len(list2(edited["learning_goals"])) != 0 {
		t.Fatalf("an edit that sends none = %d %v", code, edited["learning_goals"])
	}
	_, view = aw.w.Call(aw.learner, http.MethodGet, path, nil)
	if goals, ok := view["activity"].(map[string]any)["learning_goals"].([]any); !ok || len(goals) != 0 {
		t.Fatalf("the learner's read with none = %v", view["activity"].(map[string]any)["learning_goals"])
	}
}
