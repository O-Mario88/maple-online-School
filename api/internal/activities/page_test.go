package activities

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func amount(n int64) Cell { return Cell{Amount: &n, Currency: "UGX"} }

func TestTheSituationTableKeepsEveryRowAsWideAsItsColumns(t *testing.T) {
	good := Situation{Title: " Business details ", Columns: []SituationColumn{{Label: " Maize "}, {Label: "Beans", Picture: "/api/v1/site/assets/learner/act-beans.png"}},
		Rows: []SituationRow{{Label: "Purchase price per bag", Short: "Purchase", Cells: []Cell{amount(80000), amount(100000)}},
			{Label: "Maximum demand", Cells: []Cell{{Text: " 5 bags "}, {Text: "3 bags"}}}}}
	got, err := checkSituation(&good)
	if err != nil {
		t.Fatalf("a complete table: %v", err)
	}
	if got.Title != "Business details" || got.Columns[0].Label != "Maize" || got.Rows[1].Cells[0].Text != "5 bags" || got.Rows[1].Short != "Maximum demand" {
		t.Errorf("the cleaned table = %+v", got)
	}
	if none, err := checkSituation(nil); none != nil || err != nil {
		t.Errorf("no table = %v, %v", none, err)
	}
	both := amount(5)
	both.Text = "5 bags"
	for name, table := range map[string]Situation{
		"no columns":           {Rows: good.Rows},
		"no rows":              {Columns: good.Columns},
		"a short row":          {Columns: good.Columns, Rows: []SituationRow{{Label: "Price", Cells: []Cell{amount(1)}}}},
		"an unnamed row":       {Columns: good.Columns, Rows: []SituationRow{{Cells: []Cell{amount(1), amount(2)}}}},
		"an empty cell":        {Columns: good.Columns, Rows: []SituationRow{{Label: "Price", Cells: []Cell{amount(1), {}}}}},
		"money and words":      {Columns: good.Columns, Rows: []SituationRow{{Label: "Price", Cells: []Cell{both, amount(2)}}}},
		"money with no name":   {Columns: good.Columns, Rows: []SituationRow{{Label: "Price", Cells: []Cell{{Amount: both.Amount}, amount(2)}}}},
		"a picture from afar":  {Columns: []SituationColumn{{Label: "Maize", Picture: "https://example.com/a.png"}, {Label: "Beans"}}, Rows: good.Rows},
		"a picture path climb": {Columns: []SituationColumn{{Label: "Maize", Picture: "/api/v1/site/assets/../secrets"}, {Label: "Beans"}}, Rows: good.Rows},
	} {
		if _, err := checkSituation(&table); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestStepByStepWorkIsCleanedAndWrittenOutInWords(t *testing.T) {
	tasks := []string{"Work out the bags", "Compare the profits", "Recommend one"}
	in := Work{Step: "solve", Understand: WorkUnderstand{Task: "  Choose maize or beans. ", Information: "Prices and demand."},
		Plan:    WorkPlan{Strategies: []string{"table", "compare", "table"}, Why: "Side by side.", Steps: []string{"Cost of a bag", " ", "Profit"}, Prediction: "Beans."},
		Solve:   WorkSolve{Answers: []string{"4 and 3", " Both 60,000 "}, Checks: []string{"units", "units"}, Changes: []StrategyChange{{NotWorking: "No transport.", Strategy: "formula", Why: "Sales less costs."}}},
		Reflect: map[string]string{"sense": "Yes.", "assumptions": "  "}}
	w, err := checkWork(in, len(tasks))
	if err != nil {
		t.Fatalf("good work: %v", err)
	}
	if len(w.Plan.Strategies) != 2 || len(w.Plan.Steps) != 2 || len(w.Solve.Answers) != 3 || w.Solve.Answers[1] != "Both 60,000" || w.Solve.Answers[2] != "" ||
		len(w.Solve.Checks) != 1 || len(w.Reflect) != 1 || w.Understand.Task != "Choose maize or beans." {
		t.Errorf("the cleaned work = %+v", w)
	}
	understanding, plan, response := workText(w, tasks)
	for text, wants := range map[string][]string{
		understanding: {"Choose maize or beans.", "Prices and demand."},
		plan:          {"Make a table, Compare alternatives", "1. Cost of a bag", "2. Profit", "Beans."},
		response:      {"Task 2: Compare the profits\nBoth 60,000", "No transport.", "Use a formula", "I have included the appropriate units.", "Does your answer make sense?\nYes."},
	} {
		for _, want := range wants {
			if !strings.Contains(text, want) {
				t.Errorf("%q is missing from:\n%s", want, text)
			}
		}
	}
	if err := workReady(w, nil, nil); err == nil || !strings.Contains(err.Error(), "task 3") {
		t.Errorf("work with task 3 unanswered is ready: %v", err)
	}
	w.Solve.Answers[2] = "Beans"
	if err := workReady(w, nil, nil); err != nil {
		t.Errorf("complete work is not ready: %v", err)
	}
	w.Understand.Task = ""
	if err := workReady(w, nil, nil); err == nil {
		t.Error("work that never says what is asked is ready")
	}

	if _, err := checkWork(Work{Understand: in.Understand}, 0); err == nil {
		t.Error("an activity with no tasks took work in steps")
	}

	for name, change := range map[string]func(*Work){
		"an unknown step":        func(w *Work) { w.Step = "finish" },
		"an unknown strategy":    func(w *Work) { w.Plan.Strategies = []string{"guess"} },
		"an unknown check":       func(w *Work) { w.Solve.Checks = []string{"spelling"} },
		"an unknown reflection":  func(w *Work) { w.Reflect = map[string]string{"mood": "Fine"} },
		"too many answers":       func(w *Work) { w.Solve.Answers = []string{"a", "b", "c", "d"} },
		"a change to nowhere":    func(w *Work) { w.Solve.Changes = []StrategyChange{{NotWorking: "Stuck", Strategy: "luck"}} },
		"an answer that is long": func(w *Work) { w.Solve.Answers = []string{strings.Repeat("x", maxStepText+1)} },
		"a long plan step":       func(w *Work) { w.Plan.Steps = []string{strings.Repeat("x", maxPlanStep+1)} },
		"too many plan steps":    func(w *Work) { w.Plan.Steps = strings.Split(strings.Repeat("s,", maxPlanSteps+1), ",") },
		"a long reason":          func(w *Work) { w.Plan.Why = strings.Repeat("x", maxPlanText+1) },
	} {
		bad := in
		change(&bad)
		if _, err := checkWork(bad, len(tasks)); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestTheSecondPartsQuestionsAreAnsweredOneByOne(t *testing.T) {
	detail := SecondPartDetail{Title: " What if the cost changes? ", Heading: "Revisit your decision",
		Change: &Change{Label: "Transport per bag of beans", Currency: "UGX", From: 10000, To: 15000},
		Questions: []PartQuestion{{Kind: "text", Prompt: "Which calculations will change?"},
			{Kind: "figures", Prompt: "Recalculate the profit for beans.", Fields: []PartField{{Key: "total_cost", Label: "Total cost (UGX)"}, {Key: "profit", Label: "Profit (UGX)"}}},
			{Kind: "choice", Prompt: "Would you keep your recommendation?", Options: []string{"Yes", "No"}}}}
	d, err := checkDetail(&detail)
	if err != nil || d.Title != "What if the cost changes?" || d.Questions[0].Fields == nil || d.Questions[1].Options == nil {
		t.Fatalf("a complete second part = %+v, %v", d, err)
	}
	for name, change := range map[string]func(*SecondPartDetail){
		"no questions":            func(d *SecondPartDetail) { d.Questions = nil },
		"an unknown kind":         func(d *SecondPartDetail) { d.Questions = []PartQuestion{{Kind: "essay", Prompt: "Write."}} },
		"a question with no text": func(d *SecondPartDetail) { d.Questions = []PartQuestion{{Kind: "text"}} },
		"figures with no fields":  func(d *SecondPartDetail) { d.Questions = []PartQuestion{{Kind: "figures", Prompt: "Recalculate."}} },
		"two fields of one key": func(d *SecondPartDetail) {
			d.Questions = []PartQuestion{{Kind: "figures", Prompt: "Recalculate.", Fields: []PartField{{Key: "a", Label: "A"}, {Key: "a", Label: "B"}}}}
		},
		"a choice of one": func(d *SecondPartDetail) {
			d.Questions = []PartQuestion{{Kind: "choice", Prompt: "Keep it?", Options: []string{"Yes"}}}
		},
		"a change with no name":      func(d *SecondPartDetail) { d.Change = &Change{Currency: "UGX", From: 1, To: 2} },
		"a change that is no change": func(d *SecondPartDetail) { d.Change = &Change{Label: "Transport", Currency: "UGX", From: 5, To: 5} },
	} {
		bad := detail
		change(&bad)
		if _, err := checkDetail(&bad); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}

	answers := []PartAnswer{{Text: " Only beans. ", Choice: "Yes"}, {Figures: map[string]string{"total_cost": " 345000 ", "profit": ""}}, {Choice: "No", Text: "Maize earns more."}}
	clean, err := checkAnswers(d.Questions, answers)
	if err != nil {
		t.Fatalf("good answers: %v", err)
	}
	if clean[0].Text != "Only beans." || clean[0].Choice != "" || clean[1].Figures["total_cost"] != "345000" || clean[2].Choice != "No" {
		t.Errorf("the cleaned answers = %+v", clean)
	}
	if err := answersReady(d.Questions, clean); err == nil || !strings.Contains(err.Error(), "question 2") {
		t.Errorf("answers with a figure missing are ready: %v", err)
	}
	clean[1].Figures["profit"] = "45000"
	if err := answersReady(d.Questions, clean); err != nil {
		t.Errorf("complete answers are not ready: %v", err)
	}
	text := secondText(d.Questions, clean)
	for _, want := range []string{"1. Which calculations will change?\nOnly beans.", "Total cost (UGX): 345000", "Profit (UGX): 45000", "No. Maize earns more."} {
		if !strings.Contains(text, want) {
			t.Errorf("%q is missing from:\n%s", want, text)
		}
	}
	for name, bad := range map[string][]PartAnswer{
		"too few answers":     answers[:2],
		"an unasked figure":   {answers[0], {Figures: map[string]string{"loss": "1"}}, answers[2]},
		"an unoffered choice": {answers[0], answers[1], {Choice: "Maybe"}},
	} {
		if _, err := checkAnswers(d.Questions, bad); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

// The page's fixed choices live twice, here and in the app. Both are tested on one file.
func TestTheFixedChoicesOfTheActivityPageMatchTheSharedList(t *testing.T) {
	raw, err := os.ReadFile("testdata/work_keys.json")
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Steps      []string       `json:"steps"`
		Limits     map[string]int `json:"limits"`
		Strategies []workLabel    `json:"strategies"`
		Checks     []workLabel    `json:"checks"`
		Reflect    []workLabel    `json:"reflect"`
	}
	if err := json.Unmarshal(raw, &shared); err != nil {
		t.Fatal(err)
	}
	same := func(name string, got, want []workLabel) {
		if len(got) != len(want) {
			t.Errorf("%s: %d here, %d shared", name, len(got), len(want))
			return
		}
		for i := range got {
			if got[i] != want[i] {
				t.Errorf("%s %d = %+v, shared %+v", name, i, got[i], want[i])
			}
		}
	}
	same("strategies", workStrategies, shared.Strategies)
	same("checks", workChecks, shared.Checks)
	same("reflect", workReflect, shared.Reflect)
	for name, here := range map[string]int{"understand": maxUnderstand, "plan_text": maxPlanText, "plan_step": maxPlanStep, "plan_steps": maxPlanSteps,
		"answer": maxStepText, "change_text": maxChangeText, "changes": maxChanges, "reflect": maxReflect, "second_text": maxStepText, "figure": maxFigure} {
		if shared.Limits[name] != here {
			t.Errorf("limit %s = %d, shared %d", name, here, shared.Limits[name])
		}
	}
	if len(shared.Limits) != 10 {
		t.Errorf("the shared file has %d limits, this test knows 10", len(shared.Limits))
	}
	if strings.Join(workSteps, ",") != strings.Join(shared.Steps, ",") {
		t.Errorf("steps = %v, shared %v", workSteps, shared.Steps)
	}
}

// The plan is stored in words too, and a plan may be maxPlan characters: the fullest plan the page allows must fit.
func TestTheFullestPlanAndUnderstandingFitTheirLimits(t *testing.T) {
	keys := make([]string, 0, len(workStrategies))
	for _, s := range workStrategies {
		keys = append(keys, s.Key)
	}
	steps := make([]string, maxPlanSteps)
	for i := range steps {
		steps[i] = strings.Repeat("s", maxPlanStep)
	}
	w, err := checkWork(Work{Understand: WorkUnderstand{Task: strings.Repeat("t", maxUnderstand), Information: strings.Repeat("i", maxUnderstand)},
		Plan: WorkPlan{Strategies: keys, Why: strings.Repeat("w", maxPlanText), Steps: steps, Prediction: strings.Repeat("p", maxPlanText)}}, 1)
	if err != nil {
		t.Fatalf("the fullest plan: %v", err)
	}
	understanding, plan, _ := workText(w, []string{"Task"})
	if len(plan) > maxPlan || len(understanding) > maxPlan {
		t.Errorf("the fullest plan is %d characters and understanding %d; each may be %d", len(plan), len(understanding), maxPlan)
	}
}

// What the page refuses is read by a learner, so each refusal is a plain sentence about their work.
func TestTheSecondPartsRefusalsAreWrittenForTheLearner(t *testing.T) {
	questions := []PartQuestion{{Kind: QuestionFigures, Prompt: "Recalculate.", Fields: []PartField{{Key: "profit", Label: "Profit"}}}}
	_, err := checkAnswers(questions, []PartAnswer{{Figures: map[string]string{"loss": "1"}}})
	if err == nil || err.Error() != "Question 1 asks only for its own figures, each under 40 characters." {
		t.Errorf("a figure the question does not ask for is refused with %v", err)
	}
	if err := answersReady(questions, []PartAnswer{{}}); err == nil || err.Error() != "Answer question 1 before you hand in the second part." {
		t.Errorf("an open question at hand-in is refused with %v", err)
	}
	_, err = checkWork(Work{Reflect: map[string]string{"mood": "Fine"}}, 1)
	if err == nil || err.Error() != "Answer the questions the Reflect step asks." {
		t.Errorf("a look-back answer to a question that is not asked is refused with %v", err)
	}
}
