package activities

import (
	"strings"
	"testing"
)

func band(dim string) ScoreBand {
	return ScoreBand{Three: " Every part of the " + dim + " is right. ", Two: "Most of the " + dim + " is right.", One: "Some of the " + dim + " is right."}
}

func waterGrid() *ScoreGrid {
	return &ScoreGrid{Relevance: band("relevance"), Accuracy: band("accuracy"), Coherence: band("coherence"),
		Excellence: " Adds a measurement nobody asked for. "}
}

func TestCheckActivityKeepsAnActivityOfIntegrationsScoreGrid(t *testing.T) {
	in := waterActivity()
	in.Rubric.ScoreGrid = waterGrid()
	got, err := CheckActivity(in)
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	g := got.Rubric.ScoreGrid
	if g == nil || g.Relevance.Three != "Every part of the relevance is right." || g.Excellence != "Adds a measurement nobody asked for." {
		t.Errorf("the grid should be kept, trimmed: %+v", g)
	}
	if in.Rubric.ScoreGrid.Excellence != " Adds a measurement nobody asked for. " {
		t.Error("checking must not change the caller's grid")
	}
}

func TestCheckActivityRefusesAnIncompleteOrMisplacedScoreGrid(t *testing.T) {
	cases := map[string]func(*ScoreGrid){
		"no relevance 3":  func(g *ScoreGrid) { g.Relevance.Three = " " },
		"no accuracy 2":   func(g *ScoreGrid) { g.Accuracy.Two = "" },
		"no coherence 1":  func(g *ScoreGrid) { g.Coherence.One = "" },
		"no excellence":   func(g *ScoreGrid) { g.Excellence = "" },
		"too long a band": func(g *ScoreGrid) { g.Accuracy.One = strings.Repeat("x", maxDescriptor+1) },
	}
	for name, change := range cases {
		in := waterActivity()
		in.Rubric.ScoreGrid = waterGrid()
		change(in.Rubric.ScoreGrid)
		if _, err := CheckActivity(in); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	draft := waterActivity()
	draft.Publish = false
	draft.Rubric.ScoreGrid = waterGrid()
	draft.Rubric.ScoreGrid.Coherence.Two = ""
	if _, err := CheckActivity(draft); err == nil {
		t.Error("a draft's grid must be whole too: it is the scoring guide learners read")
	}
	project := waterActivity()
	project.Kind, project.Tasks, project.EvidenceKinds = KindProject, nil, nil
	project.Project = &ProjectInput{Type: "research", Grouping: "individual"}
	project.Rubric.ScoreGrid = waterGrid()
	if msg := badMessage(t, refusal(CheckActivity(project))); !strings.Contains(msg, "Activity of Integration") {
		t.Errorf("a project's grid: %q", msg)
	}
}

func TestCheckAssessmentNeedsTheGridScoresOfAnActivityWithAGrid(t *testing.T) {
	rubric := []RubricCriterion{{ID: 1}}
	base := AssessmentInput{Outcome: "assessed", Criteria: []CriterionResult{{CriterionID: 1, Level: "developing"}}}
	scored := base
	scored.Scores = &GridScores{Relevance: 3, Accuracy: 2, Coherence: 2, Excellence: 1}
	got, err := CheckAssessment(scored, rubric, true, true)
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	if got.Scores.Total() != 8 {
		t.Errorf("total %d, want 8", got.Scores.Total())
	}
	if _, err := CheckAssessment(base, rubric, true, true); err == nil {
		t.Error("assessed work on a grid without its scores")
	}
	returned := base
	returned.Outcome, returned.Feedback = "returned", "Measure the tank again."
	if _, err := CheckAssessment(returned, rubric, true, true); err != nil {
		t.Errorf("returned work needs no scores: %v", err)
	}
	if _, err := CheckAssessment(scored, rubric, true, false); err == nil {
		t.Error("scores for an activity without a grid")
	}
	out := map[string]GridScores{
		"relevance 4":  {Relevance: 4},
		"accuracy -1":  {Accuracy: -1},
		"coherence 4":  {Coherence: 4},
		"excellence 2": {Excellence: 2},
	}
	for name, s := range out {
		a := base
		a.Scores = &s
		if _, err := CheckAssessment(a, rubric, true, true); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}
