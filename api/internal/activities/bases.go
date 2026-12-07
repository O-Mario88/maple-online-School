package activities

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
)

// Bases of assessment for an S5–S6 Activity of Integration (docs/curriculum-ncdc.md section 11, N5c): the Advanced
// Secondary Assessment Framework scores an item on an analytic rubric whose bases each score 4 to 1 (Table 2, NR2),
// totals them between the number of bases and four times it, and reads the total as one of five performance levels
// (Tables 3–4, NR11). The score is the school's record, reported to parents; it never counts towards UNEB.
const (
	minBases        = 2
	maxBases        = 8
	maxBasisScore   = 4
	basesIncomplete = "Name each basis and say what scores 4, 3, 2 and 1 for it."
)

// The five performance levels, lowest first.
const (
	LevelElementary   = "elementary"
	LevelBasic        = "basic"
	LevelSatisfactory = "satisfactory"
	LevelOutstanding  = "outstanding"
	LevelExceptional  = "exceptional"
)

var performanceLevels = []string{LevelElementary, LevelBasic, LevelSatisfactory, LevelOutstanding, LevelExceptional}

// Basis is one basis of assessment in the teacher's words for the task: what it looks at and what scores 4 to 1.
type Basis struct {
	Name  string `json:"name"`
	Four  string `json:"four"`
	Three string `json:"three"`
	Two   string `json:"two"`
	One   string `json:"one"`
}

// BasesResult is an assessed item's score on its bases: the total between Min and Max and its performance level.
type BasesResult struct {
	Total int    `json:"total"`
	Min   int    `json:"min"`
	Max   int    `json:"max"`
	Level string `json:"level"`
}

// checkBases returns a trimmed copy of the bases, which must be whole even in a draft: learners read them as the guide.
func checkBases(bases []Basis, kind string, grid bool) ([]Basis, error) {
	switch {
	case kind != KindIntegration:
		return nil, bad("Only an Activity of Integration is scored on bases of assessment.")
	case grid:
		return nil, bad("Score an activity on bases of assessment or on NCDC's Lower Secondary grid, not both.")
	case len(bases) < minBases || len(bases) > maxBases:
		return nil, bad("Give the activity %d to %d bases of assessment.", minBases, maxBases)
	}
	out := make([]Basis, 0, len(bases))
	for _, b := range bases {
		b = Basis{Name: strings.TrimSpace(b.Name), Four: strings.TrimSpace(b.Four), Three: strings.TrimSpace(b.Three),
			Two: strings.TrimSpace(b.Two), One: strings.TrimSpace(b.One)}
		if len(b.Name) > maxCriterion {
			return nil, bad("Keep each basis's name under %d characters.", maxCriterion)
		}
		for _, text := range []string{b.Name, b.Four, b.Three, b.Two, b.One} {
			switch {
			case text == "":
				return nil, bad(basesIncomplete)
			case len(text) > maxDescriptor:
				return nil, bad("Keep each score's description under %d characters.", maxDescriptor)
			}
		}
		out = append(out, b)
	}
	return out, nil
}

// CheckBasisScores needs one score from 1 to 4 for each basis on assessed work, allows them on returned work, and
// refuses them on an activity without bases.
func CheckBasisScores(scores []int16, bases int, outcome string) error {
	switch {
	case len(scores) == 0 && bases > 0 && outcome == "assessed":
		return bad("Score every basis of assessment before marking the work assessed.")
	case len(scores) == 0:
		return nil
	case bases == 0:
		return bad("This activity isn't scored on bases of assessment.")
	case len(scores) != bases:
		return bad("Score each of the %d bases of assessment once.", bases)
	}
	for _, s := range scores {
		if s < 1 || s > maxBasisScore {
			return bad("Each basis scores from 1 to %d.", maxBasisScore)
		}
	}
	return nil
}

// BasesLevel is the performance level of a total on a number of bases (NR11): the range from the minimum (one a
// basis) to the maximum (four a basis) split into intervals of the range over five, rounded to the nearest whole;
// Elementary starts at the minimum, each level takes one interval and Exceptional takes the rest.
func BasesLevel(total, bases int) string {
	interval := int(math.Round(float64((maxBasisScore-1)*bases) / float64(len(performanceLevels))))
	if interval < 1 {
		interval = 1
	}
	step := (total - bases) / interval
	switch {
	case step < 0:
		return performanceLevels[0]
	case step >= len(performanceLevels):
		return performanceLevels[len(performanceLevels)-1]
	}
	return performanceLevels[step]
}

// basesResult sums an assessment's basis scores; none is nil.
func basesResult(scores []int16) *BasesResult {
	if len(scores) == 0 {
		return nil
	}
	total := 0
	for _, s := range scores {
		total += int(s)
	}
	n := len(scores)
	return &BasesResult{Total: total, Min: n, Max: maxBasisScore * n, Level: BasesLevel(total, n)}
}

// basesJSON stores checked bases; none is NULL.
func basesJSON(bases []Basis) ([]byte, error) {
	if len(bases) == 0 {
		return nil, nil
	}
	b, err := json.Marshal(bases)
	if err != nil {
		return nil, fmt.Errorf("bases of assessment: %w", err)
	}
	return b, nil
}

// basesOf reads stored bases; NULL is none.
func basesOf(raw []byte) ([]Basis, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var out []Basis
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("bases of assessment: %w", err)
	}
	return out, nil
}
