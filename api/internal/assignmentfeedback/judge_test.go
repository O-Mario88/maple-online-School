package assignmentfeedback

import (
	"testing"
)

func TestTheRubricReadsAsTheTeacherMarkedIt(t *testing.T) {
	notes := map[string]string{"accuracy": "A units error."}
	tests := map[string]struct {
		scores map[string]float64
		max    float64
		rubric string
		want   []Criterion
	}{
		"RACE splits the marks evenly": {
			map[string]float64{"relevance": 5, "accuracy": 3, "coherence": 5, "excellence": 5}, 20, "RACE",
			[]Criterion{{"relevance", "Relevance", 5, 5, ""}, {"accuracy", "Accuracy", 3, 5, "A units error."}, {"coherence", "Coherence", 5, 5, ""}, {"excellence", "Excellence", 5, 5, ""}},
		},
		"RACE out of ten gives what is left to the first criteria": {
			map[string]float64{"relevance": 3, "accuracy": 3, "coherence": 2, "excellence": 0}, 10, "RACE",
			[]Criterion{{"relevance", "Relevance", 3, 3, ""}, {"accuracy", "Accuracy", 3, 3, "A units error."}, {"coherence", "Coherence", 2, 2, ""}, {"excellence", "Excellence", 0, 2, ""}},
		},
		"the general rubric keeps its weights": {
			map[string]float64{"correctness": 30, "method": 30, "communication": 15, "presentation": 10}, 100, "Rubric",
			[]Criterion{{"correctness", "Correctness", 30, 40, ""}, {"method", "Working & Method", 30, 30, ""}, {"communication", "Communication", 15, 20, ""}, {"presentation", "Presentation", 10, 10, ""}},
		},
		"no rubric":         {nil, 20, "", []Criterion{}},
		"a rubric not ours": {map[string]float64{"style": 4}, 20, "", []Criterion{}},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			rubric, got := criteriaOf(tt.scores, notes, tt.max, nil)
			if rubric != tt.rubric || len(got) != len(tt.want) {
				t.Fatalf("criteria = %q %+v", rubric, got)
			}
			for i := range got {
				if got[i] != tt.want[i] {
					t.Errorf("criterion %d = %+v, want %+v", i, got[i], tt.want[i])
				}
			}
		})
	}
}

func TestTheVerdictFollowsTheScore(t *testing.T) {
	for percent, want := range map[int][2]string{
		100: {"Exceeding Expectations", "Excellent work"}, 75: {"Exceeding Expectations", "Excellent work"},
		74: {"Meeting Expectations", "Good work"}, 41: {"Meeting Expectations", "Good work"},
		40: {"Approaching Expectations", "Keep going"}, 20: {"Below Expectations", "Let's work on this"}, 0: {"Below Expectations", "Let's work on this"},
	} {
		if level, verdict := verdictOf(percent); level != want[0] || verdict != want[1] {
			t.Errorf("%d%% = %q %q, want %v", percent, level, verdict, want)
		}
	}
}

func TestASummaryIsReadFromTheRubricWhenTheTeacherWroteNone(t *testing.T) {
	c := func(key, label string, score, max float64) Criterion { return Criterion{key, label, score, max, ""} }
	tests := map[string]struct {
		in   []Criterion
		want string
	}{
		"strong and weak":  {[]Criterion{c("a", "Relevance", 5, 5), c("b", "Accuracy", 3, 5)}, "You did best on relevance. The most marks to gain are in accuracy."},
		"all marks earned": {[]Criterion{c("a", "Relevance", 5, 5), c("b", "Accuracy", 5, 5)}, "You earned every mark under each criterion."},
		"even":             {[]Criterion{c("a", "Relevance", 3, 5), c("b", "Accuracy", 3, 5)}, ""},
		"none":             {nil, ""},
		"several best": {[]Criterion{{Label: "Relevance", Key: "relevance", Score: 4, Max: 5}, {Label: "Accuracy", Key: "accuracy", Score: 3, Max: 5}, {Label: "Coherence", Key: "coherence", Score: 4, Max: 5}},
			"The most marks to gain are in accuracy."},
		"several to gain": {[]Criterion{{Label: "Relevance", Key: "relevance", Score: 5, Max: 5}, {Label: "Accuracy", Key: "accuracy", Score: 3, Max: 5}, {Label: "Coherence", Key: "coherence", Score: 3, Max: 5}},
			"You did best on relevance."},
	}
	for name, tt := range tests {
		if got := summaryOf(tt.in); got != tt.want {
			t.Errorf("%s = %q, want %q", name, got, tt.want)
		}
	}
}
