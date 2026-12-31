package activities

import (
	"strings"
	"testing"
)

// fractionQuestions is one question of each way an exercise is marked, as stored.
func fractionQuestions() []ExerciseQuestion {
	return []ExerciseQuestion{
		{ID: 1, Type: "multiple_choice", Options: []string{"1/2", "2/3", "3/5"}, Answer: ptr(1), Marks: 1},
		{ID: 2, Type: "short_answer", Accepted: []string{"1/2", "one half"}, Marks: 1},
		{ID: 3, Type: "calculation", Number: ptr(450.0), Tolerance: 0.5, Marks: 2},
		{ID: 4, Type: "matching", Pairs: []Pair{{"1/4", "0.25"}, {"1/2", "0.5"}}, Marks: 2},
		{ID: 5, Type: "written_explanation", ModelAnswer: "10/15 is larger than 9/15.", Marks: 2},
	}
}

func TestCheckExerciseKeepsAPublishableExercise(t *testing.T) {
	in, err := CheckExercise(ExerciseInput{Title: " Fractions ", ClassLevelID: 1, SubjectID: 2, TopicID: 3, OutcomeID: ptr(int64(4)),
		Difficulty: "standard", Publish: true, Questions: []QuestionInput{
			{Type: "multiple_choice", Prompt: " Which? ", Options: []string{" a ", "b"}, Answer: ptr(0), Accepted: []string{"left over"}},
			{Type: "written_explanation", Prompt: "Why?", ModelAnswer: "Because."},
		}})
	if err != nil {
		t.Fatalf("CheckExercise: %v", err)
	}
	q := in.Questions[0]
	if in.Title != "Fractions" || q.Prompt != "Which?" || q.Options[0] != "a" || q.Marks != 1 || len(q.Accepted) != 0 {
		t.Fatalf("cleaned = %+v", in)
	}
}

func TestCheckExerciseRefusesWhatCannotBeMarked(t *testing.T) {
	ok := func() ExerciseInput {
		return ExerciseInput{Title: "Fractions", ClassLevelID: 1, SubjectID: 2, TopicID: 3, OutcomeID: ptr(int64(4)), Difficulty: "standard",
			Publish: true, Questions: []QuestionInput{{Type: "short_answer", Prompt: "Half?", Accepted: []string{"1/2"}}}}
	}
	cases := []struct {
		name   string
		change func(*ExerciseInput)
		want   string
	}{
		{"no title", func(in *ExerciseInput) { in.Title = " " }, "title"},
		{"no topic", func(in *ExerciseInput) { in.TopicID = 0 }, "topic"},
		{"no outcome to publish", func(in *ExerciseInput) { in.OutcomeID = nil }, "outcome"},
		{"no questions to publish", func(in *ExerciseInput) { in.Questions = nil }, "question"},
		{"marks over ten", func(in *ExerciseInput) { in.Questions[0].Marks = 11 }, "marks"},
		{"two identical options", func(in *ExerciseInput) {
			in.Questions[0] = QuestionInput{Type: "multiple_choice", Prompt: "?", Options: []string{"a", "a"}, Answer: ptr(0)}
		}, "different"},
		{"one option", func(in *ExerciseInput) {
			in.Questions[0] = QuestionInput{Type: "multiple_choice", Prompt: "?", Options: []string{"a"}, Answer: ptr(0)}
		}, "options"},
		{"a matching pair twice", func(in *ExerciseInput) {
			in.Questions[0] = QuestionInput{Type: "matching", Prompt: "?", Pairs: []Pair{{"a", "1"}, {"b", "1"}}}
		}, "different"},
		{"data without the data", func(in *ExerciseInput) {
			in.Questions[0] = QuestionInput{Type: "data_interpretation", Prompt: "?", ModelAnswer: "It rises."}
		}, "data"},
	}
	for _, c := range cases {
		in := ok()
		c.change(&in)
		_, err := CheckExercise(in)
		if err == nil || !strings.Contains(strings.ToLower(err.Error()), c.want) {
			t.Errorf("%s: err = %v, want it to mention %q", c.name, err, c.want)
		}
	}
	draft := ok()
	draft.Publish, draft.OutcomeID, draft.Questions = false, nil, nil
	if _, err := CheckExercise(draft); err != nil {
		t.Errorf("a draft waiting for its outcome and questions: %v", err)
	}
}

func TestMarkExerciseMarksWhatHasOneRightAnswer(t *testing.T) {
	qs := fractionQuestions()
	results, err := MarkExercise(qs, map[string]Answer{
		"1": {Choice: ptr(1)},
		"2": {Text: "  One   Half. "},
		"3": {Number: ptr(450.4)},
		"4": {Matches: []string{"0.5", "0.25"}},
		"5": {Text: "Because."},
	})
	if err != nil {
		t.Fatalf("MarkExercise: %v", err)
	}
	want := []struct {
		correct *bool
		marks   int
	}{{ptr(true), 1}, {ptr(true), 1}, {ptr(true), 2}, {ptr(false), 0}, {nil, 0}}
	for i, w := range want {
		r := results[i]
		if (r.Correct == nil) != (w.correct == nil) || (r.Correct != nil && *r.Correct != *w.correct) || r.Marks != w.marks || r.Max != qs[i].Marks {
			t.Errorf("question %d = %+v", i+1, r)
		}
	}
	score, checked := ExerciseScore(qs, results, nil)
	if score != 4 || checked {
		t.Errorf("before the self-check: %d, %v", score, checked)
	}
	score, checked = ExerciseScore(qs, results, map[string]string{"5": "partly"})
	if score != 5 || !checked {
		t.Errorf("after the self-check: %d, %v", score, checked)
	}
}

// 8,000, 8 000 and 8000 are one answer; a list of numbers is not one number.
func TestAShortAnswersThousandsMayBeSetApart(t *testing.T) {
	for given, want := range map[string]string{"UGX 8,000": "ugx 8000", "1 250 000.5": "1250000.5", "8000.": "8000", "2, 4, 6": "2, 4, 6", "12,5": "12,5", "3,4000": "3,4000"} {
		if got := normalise(given); got != want {
			t.Errorf("%q reads as %q, want %q", given, got, want)
		}
	}
}

func TestMarkExerciseNeedsEveryQuestionAnswered(t *testing.T) {
	qs := fractionQuestions()
	full := map[string]Answer{"1": {Choice: ptr(0)}, "2": {Text: "x"}, "3": {Number: ptr(1.0)}, "4": {Matches: []string{"0.25", "0.5"}}, "5": {Text: "y"}}
	broken := []func(map[string]Answer){
		func(a map[string]Answer) { delete(a, "3") },
		func(a map[string]Answer) { a["1"] = Answer{Choice: ptr(3)} },
		func(a map[string]Answer) { a["2"] = Answer{Text: "  "} },
		func(a map[string]Answer) { a["4"] = Answer{Matches: []string{"0.25"}} },
		func(a map[string]Answer) { a["4"] = Answer{Matches: []string{"0.25", "0.3"}} },
	}
	for i, change := range broken {
		answers := map[string]Answer{}
		for k, v := range full {
			answers[k] = v
		}
		change(answers)
		if _, err := MarkExercise(qs, answers); err == nil {
			t.Errorf("case %d marked an incomplete attempt", i+1)
		}
	}
}

func TestExerciseStatusSaysHowSecureTheOutcomeIs(t *testing.T) {
	cases := []struct {
		score, max int
		checked    bool
		want       string
	}{{4, 8, false, "check"}, {7, 8, true, "secure"}, {4, 8, true, "developing"}, {3, 8, true, "gap"}}
	for _, c := range cases {
		if got := ExerciseStatus(c.score, c.max, c.checked); got != c.want {
			t.Errorf("%d/%d checked %v = %s, want %s", c.score, c.max, c.checked, got, c.want)
		}
	}
}

// TestCheckQuestionKeepsFoundationAndAppliedQuestions: both styles are kept side by side; an applied question is the
// competency-based kind and works from a real-life situation, so it needs one.
func TestCheckQuestionKeepsFoundationAndAppliedQuestions(t *testing.T) {
	calc := func(style, situation string) QuestionInput {
		return QuestionInput{Type: "calculation", Style: style, Prompt: "How much maize is left?", Stimulus: situation, Number: ptr(25.0)}
	}
	q, err := checkQuestion(calc("", ""))
	if err != nil || q.Style != StyleFoundation {
		t.Fatalf("a question without a style is a foundation question: %+v %v", q, err)
	}
	q, err = checkQuestion(calc(StyleApplied, " A farmer harvested 100 kg of maize and sold 3/4 of it. "))
	if err != nil || q.Style != StyleApplied || q.Stimulus != "A farmer harvested 100 kg of maize and sold 3/4 of it." {
		t.Fatalf("an applied question keeps its situation: %+v %v", q, err)
	}
	if _, err := checkQuestion(calc(StyleApplied, "")); err == nil || !strings.Contains(err.Error(), "real-life situation") {
		t.Errorf("an applied question needs its situation: %v", err)
	}
	if _, err := checkQuestion(calc("tricky", "")); err == nil {
		t.Error("an unknown style is refused")
	}
}

func TestAnExerciseAsksForOneThoughtOnlyNowAndThen(t *testing.T) {
	marked := func(wrong ...int64) []Result {
		out := []Result{}
		for _, q := range fractionQuestions() {
			r := Result{Question: q.ID, Max: q.Marks}
			if q.ID != 5 {
				r.Correct = ptr(true)
				for _, id := range wrong {
					if id == q.ID {
						r.Correct = ptr(false)
					}
				}
			}
			out = append(out, r)
		}
		return out
	}
	for name, c := range map[string]struct {
		results []Result
		attempt int64
		want    ExerciseAsk
	}{
		"the wrong answer worth most is the one to correct": {marked(1, 3), 1, ExerciseAsk{Question: 3, Kind: AskCorrect}},
		"all right, so explain the one worth most":          {marked(), 1, ExerciseAsk{Question: 3, Kind: AskExplain}},
		"the next two tries ask nothing":                    {marked(1), 2, ExerciseAsk{}},
		"and the third":                                     {marked(1), 3, ExerciseAsk{}},
		"then it asks again":                                {marked(1), 4, ExerciseAsk{Question: 1, Kind: AskCorrect}},
		"a very short exercise never asks":                  {marked(1)[:2], 1, ExerciseAsk{}},
		"written answers are compared, not asked about":     {[]Result{{Question: 5}, {Question: 6}, {Question: 7}}, 1, ExerciseAsk{}},
	} {
		if got := AskAfter(c.results, c.attempt); got != c.want {
			t.Errorf("%s: got %+v, want %+v", name, got, c.want)
		}
	}
}
