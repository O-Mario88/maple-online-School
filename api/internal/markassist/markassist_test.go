package markassist

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
)

func marks(n int) *int { return &n }

// joel is the brief's notebooks lesson: the right profit, divided by sales.
func joel() Work {
	return Work{Subject: "Mathematics", Class: "Senior 1", Title: "The school club's notebooks",
		Task:         []string{"Find the total cost, the sales, the profit and the percentage profit on cost."},
		MarkingGuide: []string{"Cost 25,000. Sales 30,000. Profit 5,000. Percentage profit 20%."},
		Criteria: []Criterion{{Key: "c1", Name: "Costs and profit", MaxMarks: marks(12)}, {Key: "c2", Name: "Percentage profit", MaxMarks: marks(8)},
			{Key: "c3", Name: "Presentation"}},
		Lines: []Line{{Ref: "L1", Part: "Answer", Text: "Cost = 20,000 + 5,000  = 25,000", Place: "response:0"},
			{Ref: "L2", Part: "Answer", Text: "Profit = 30,000 - 25,000 = 5,000", Place: "response:1"},
			{Ref: "L3", Part: "Answer", Text: "5,000 / 30,000 x 100 = 16.67%", Place: "response:2"}}}
}

func draftOf(w Work, change func(*Draft)) Draft {
	d := Draft{Feedback: "Look again at what you divide by.", Strengths: []Note{{Text: "Included the transport.", Line: "L1"}},
		Difficulties: []Note{{Text: "Divided the profit by the sales.", Line: "L3"}}, Interventions: []string{"Practise choosing the denominator."},
		Criteria: []DraftCriterion{
			{Key: "c1", Marks: marks(12), Level: "demonstrating", Sure: "high", Evidence: []Evidence{{Line: "L1", Quote: "20,000 + 5,000 = 25,000"}}},
			{Key: "c2", Marks: marks(2), Level: "further_practice", Sure: "high", Evidence: []Evidence{{Line: "L3", Quote: "16.67%"}}},
			{Key: "c3", Level: "developing", Sure: "medium"}}}
	if change != nil {
		change(&d)
	}
	return d
}

func TestCheckHoldsASuggestionToTheWork(t *testing.T) {
	cases := []struct {
		name   string
		work   func(*Work)
		change func(*Draft)
		marks  [2]*int
		says   string // in one of the things to check; "" for none
		left   int    // claims left out
	}{
		{name: "a mark that quotes the work stands, however its spaces fall", marks: [2]*int{marks(12), marks(2)}},
		{name: "a mark that quotes what the learner never wrote is taken out", change: func(d *Draft) {
			d.Criteria[1].Marks, d.Criteria[1].Evidence = marks(8), []Evidence{{Line: "L3", Quote: "5,000 / 25,000 x 100 = 20%"}}
		}, marks: [2]*int{marks(12), nil}, says: "Percentage profit: the suggested mark pointed at nothing", left: 1},
		{name: "a mark with no quote is taken out", change: func(d *Draft) { d.Criteria[0].Evidence = nil },
			marks: [2]*int{nil, marks(2)}, says: "Costs and profit: the suggested mark pointed at nothing"},
		{name: "a zero is taken out where a file was not read", work: func(w *Work) { w.Unread = []string{"Task 1"} },
			change: func(d *Draft) { d.Criteria[1].Marks, d.Criteria[1].Evidence = marks(0), nil },
			marks:  [2]*int{marks(12), nil}, says: "Percentage profit: nothing was found in the typed work, but a file was not read"},
		{name: "a zero stands where the whole work was read", change: func(d *Draft) { d.Criteria[1].Marks, d.Criteria[1].Evidence = marks(0), nil },
			marks: [2]*int{marks(12), marks(0)}},
		{name: "what is not certain is said", change: func(d *Draft) { d.Criteria[1].Sure = "low" }, marks: [2]*int{marks(12), marks(2)}, says: "Percentage profit: the suggestion is not certain"},
		{name: "another correct method is pointed out", change: func(d *Draft) { d.Criteria[0].OtherMethod = true }, marks: [2]*int{marks(12), marks(2)}, says: "Costs and profit: the learner may have used another correct method"},
		{name: "a difficulty seen on no line is left out", change: func(d *Draft) { d.Difficulties[0].Line = "L9" }, marks: [2]*int{marks(12), marks(2)}, left: 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := joel()
			if c.work != nil {
				c.work(&w)
			}
			got, err := Check(draftOf(w, c.change), w)
			if err != nil {
				t.Fatal(err)
			}
			for i, want := range c.marks {
				if have := got.Criteria[i].Marks; (have == nil) != (want == nil) || have != nil && *have != *want {
					t.Errorf("criterion %d has the wrong mark", i+1)
				}
			}
			told := slices.ContainsFunc(got.Checks, func(s string) bool { return strings.HasPrefix(s, c.says) })
			if c.says == "" && len(got.Checks) > 0 || !told && c.says != "" {
				t.Errorf("the teacher is told %q", got.Checks)
			}
			if got.Unsupported != c.left {
				t.Errorf("%d claims left out, want %d", got.Unsupported, c.left)
			}
		})
	}
}

func TestCheckRefusesWhatDoesNotFitTheRubric(t *testing.T) {
	cases := map[string]func(*Draft){
		"more marks than the criterion carries": func(d *Draft) { d.Criteria[1].Marks = marks(9) },
		"fewer than none":                       func(d *Draft) { d.Criteria[1].Marks = marks(-1) },
		"marks where only a level is given":     func(d *Draft) { d.Criteria[2].Marks = marks(1) },
		"a level the rubric does not have":      func(d *Draft) { d.Criteria[0].Level = "excellent" },
		"a criterion left out":                  func(d *Draft) { d.Criteria = d.Criteria[:2] },
		"a criterion answered twice":            func(d *Draft) { d.Criteria[2].Key = "c1" },
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := Check(draftOf(joel(), change), joel()); !errors.Is(err, ErrUnusable) {
				t.Errorf("answered %v", err)
			}
		})
	}
}

func TestNoNameLeavesWithTheWork(t *testing.T) {
	w := joel()
	w.Title = "Joel Mugisha's notebooks at Maple Pilot School"
	w.Unread = []string{"Task 1"}
	w.Criteria[0].LooksFor = "Tr. Atim wants every cost."
	w.Lines = []Line{
		{Ref: "L1", Text: "By joel MUGISHA, S1. Amina Nabirye and I worked it out."},
		{Ref: "L2", Text: "My mum is on 0772 123 456 or sylvia@example.com. Grace of God, 30,000 - 25,000 = 5,000."},
		{Ref: "L3", Text: "I will mark the graph. A market sells joellike pens."},
	}
	got := Clean(w, People{Learner: "Joel Mugisha", Others: []string{"Amina Nabirye", "Tr. Rebecca Atim", "Mark Okello"}, Schools: []string{"Maple Pilot School"}})
	sent, err := message(got)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"Joel ", "joel ", "MUGISHA", "Mugisha", "Amina", "Nabirye", "Atim", "Maple Pilot", "0772", "sylvia"} {
		if strings.Contains(sent, name) {
			t.Errorf("%q left Maple: %s", name, sent)
		}
	}
	for _, kept := range []string{"30,000 - 25,000 = 5,000", "I will mark the graph", "Grace of God", "joellike"} {
		if !strings.Contains(sent, kept) {
			t.Errorf("%q was taken out of %s", kept, sent)
		}
	}
	if !strings.Contains(w.Lines[0].Text, "MUGISHA") {
		t.Error("the learner's own work was changed")
	}
}

func TestWorkTooLongToReadWholeIsNotSentInPart(t *testing.T) {
	w := joel()
	w.Lines[0].Text = strings.Repeat("a", maxSent)
	if _, err := message(w); !errors.Is(err, ErrTooLong) {
		t.Errorf("answered %v", err)
	}
}

func TestTheStandInAnswersWhatCheckAccepts(t *testing.T) {
	d, _, err := StandIn{}.Suggest(context.Background(), joel())
	if err != nil {
		t.Fatal(err)
	}
	got, err := Check(d, joel())
	if err != nil {
		t.Fatal(err)
	}
	// Cost, sales and profit are there and 20% is not: three figures of four.
	if *got.Criteria[0].Marks != 9 || *got.Criteria[1].Marks != 6 || got.Criteria[2].Marks != nil {
		t.Errorf("suggested %d and %d", *got.Criteria[0].Marks, *got.Criteria[1].Marks)
	}
}

// Every field a provider must answer is one the draft reads, and the other way round.
func TestTheSchemaAsksForWhatADraftReads(t *testing.T) {
	raw, err := json.Marshal(Draft{Criteria: []DraftCriterion{{Evidence: []Evidence{{}}}}, Strengths: []Note{{}}, Difficulties: []Note{{}}, Interventions: []string{""}})
	if err != nil {
		t.Fatal(err)
	}
	var draft map[string]any
	if err := json.Unmarshal(raw, &draft); err != nil {
		t.Fatal(err)
	}
	var same func(at string, schema map[string]any, value any)
	same = func(at string, schema map[string]any, value any) {
		if items, ok := schema["items"].(map[string]any); ok {
			same(at+"[]", items, value.([]any)[0])
			return
		}
		properties, ok := schema["properties"].(map[string]any)
		if !ok {
			return
		}
		fields := value.(map[string]any)
		if len(fields) != len(properties) {
			t.Errorf("%s: the schema has %d fields and the draft %d", at, len(properties), len(fields))
		}
		for name, of := range properties {
			if _, ok := fields[name]; !ok {
				t.Errorf("%s: the draft does not read %s", at, name)
				continue
			}
			same(at+"."+name, of.(map[string]any), fields[name])
		}
	}
	same("answer", Schema(), draft)
}
