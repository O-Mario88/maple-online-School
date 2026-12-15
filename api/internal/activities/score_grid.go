package activities

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"
)

// NCDC's grid for an extended item's output, as the 2022 Lower Secondary sample items score it (docs/curriculum-ncdc.md
// section 10, N4a): relevance, accuracy and coherence from 0 to 3 and excellence 0 or 1, ten in all. Only an Activity of
// Integration carries one; Maple's formative levels stay the competency evidence and the score never replaces them.
const (
	maxGridScore   = 3
	maxExcellence  = 1
	GridTotal      = 3*maxGridScore + maxExcellence
	gridIncomplete = "Say what scores 3, 2 and 1 for relevance, accuracy and coherence, and what earns the excellence point."
)

// ScoreBand says what scores 3, 2 and 1 look like on one part of the grid, for this task.
type ScoreBand struct {
	Three string `json:"three"`
	Two   string `json:"two"`
	One   string `json:"one"`
}

// ScoreGrid is an activity's scoring guide on NCDC's grid, in the teacher's words.
type ScoreGrid struct {
	Relevance  ScoreBand `json:"relevance"`
	Accuracy   ScoreBand `json:"accuracy"`
	Coherence  ScoreBand `json:"coherence"`
	Excellence string    `json:"excellence"`
}

// GridScores is a teacher's score of a learner's output on the grid.
type GridScores struct {
	Relevance  int16 `json:"relevance"`
	Accuracy   int16 `json:"accuracy"`
	Coherence  int16 `json:"coherence"`
	Excellence int16 `json:"excellence"`
}

// Total is the score out of GridTotal.
func (s GridScores) Total() int16 { return s.Relevance + s.Accuracy + s.Coherence + s.Excellence }

// checkScoreGrid returns a trimmed copy of a grid, which must be whole even in a draft: learners read it as the guide.
func checkScoreGrid(g ScoreGrid, kind string) (*ScoreGrid, error) {
	if kind != KindIntegration {
		return nil, bad("Only an Activity of Integration is scored on NCDC's grid.")
	}
	out := ScoreGrid{
		Relevance: trimBand(g.Relevance), Accuracy: trimBand(g.Accuracy), Coherence: trimBand(g.Coherence),
		Excellence: strings.TrimSpace(g.Excellence),
	}
	texts := []string{out.Excellence}
	for _, b := range []ScoreBand{out.Relevance, out.Accuracy, out.Coherence} {
		texts = append(texts, b.Three, b.Two, b.One)
	}
	for _, t := range texts {
		switch {
		case t == "":
			return nil, bad(gridIncomplete)
		case len(t) > maxDescriptor:
			return nil, bad("Keep each score's description under %d characters.", maxDescriptor)
		}
	}
	return &out, nil
}

func trimBand(b ScoreBand) ScoreBand {
	return ScoreBand{Three: strings.TrimSpace(b.Three), Two: strings.TrimSpace(b.Two), One: strings.TrimSpace(b.One)}
}

// checkScores needs the grid's scores on assessed work when the activity has a grid, allows them on returned work,
// and refuses them on an activity without one.
func checkScores(s *GridScores, grid bool, outcome string) error {
	switch {
	case s == nil && grid && outcome == "assessed":
		return bad("Score relevance, accuracy, coherence and excellence before marking the work assessed.")
	case s == nil:
		return nil
	case !grid:
		return bad("This activity isn't scored on NCDC's grid.")
	}
	for _, v := range []int16{s.Relevance, s.Accuracy, s.Coherence} {
		if v < 0 || v > maxGridScore {
			return bad("Relevance, accuracy and coherence score from 0 to %d.", maxGridScore)
		}
	}
	if s.Excellence < 0 || s.Excellence > maxExcellence {
		return bad("Excellence scores 0 or %d.", maxExcellence)
	}
	return nil
}

// gridJSON stores a checked grid; no grid is NULL.
func gridJSON(g *ScoreGrid) ([]byte, error) {
	if g == nil {
		return nil, nil
	}
	return json.Marshal(g)
}

// gridOf reads a stored grid; NULL is no grid.
func gridOf(raw []byte) (*ScoreGrid, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var g ScoreGrid
	if err := json.Unmarshal(raw, &g); err != nil {
		return nil, fmt.Errorf("score grid: %w", err)
	}
	return &g, nil
}

// scoreColumns are the four scores as an assessment stores them, all or none.
func scoreColumns(s *GridScores) [4]pgtype.Int2 {
	if s == nil {
		return [4]pgtype.Int2{}
	}
	v := func(n int16) pgtype.Int2 { return pgtype.Int2{Int16: n, Valid: true} }
	return [4]pgtype.Int2{v(s.Relevance), v(s.Accuracy), v(s.Coherence), v(s.Excellence)}
}

// scoresOf reads an assessment's scores; none stored is nil.
func scoresOf(relevance, accuracy, coherence, excellence pgtype.Int2) *GridScores {
	if !relevance.Valid {
		return nil
	}
	return &GridScores{Relevance: relevance.Int16, Accuracy: accuracy.Int16, Coherence: coherence.Int16, Excellence: excellence.Int16}
}
