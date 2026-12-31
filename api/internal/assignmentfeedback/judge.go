package assignmentfeedback

import (
	"math"
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/knec"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

// Criterion is one line of the rubric the teacher marked with.
type Criterion struct {
	Key   string  `json:"key"`
	Label string  `json:"label"`
	Score float64 `json:"score"`
	Max   float64 `json:"max"`
	Note  string  `json:"note"`
}

type rubricLine struct {
	key, label string
	weight     float64
}

// The rubrics a teacher marks with (mobile/src/features/teacher/grading/grading-data.ts draws the same ones): RACE for
// work done in the Assignment Workspace, whose four criteria share the marks evenly, and the general one.
var (
	raceLines = []rubricLine{{key: "relevance", label: "Relevance"}, {key: "accuracy", label: "Accuracy"}, {key: "coherence", label: "Coherence"}, {key: "excellence", label: "Excellence"}}
	// The last line of the general rubric takes what rounding leaves.
	generalLines = []rubricLine{{"correctness", "Correctness", 0.4}, {"method", "Working & Method", 0.3}, {"communication", "Communication", 0.2}, {"presentation", "Presentation", 0}}
)

const (
	rubricRACE    = "RACE"
	rubricGeneral = "Rubric"
	rubricPaper   = "Past paper"
)

// criteriaOf is the rubric the scores were given under, and each criterion with its share of the marks. Marks given
// without a rubric, or under one Maple doesn't know, have none. own is the rubric the teacher wrote for the work.
func criteriaOf(scores map[string]float64, notes map[string]string, maxScore float64, own []workrubric.Line) (string, []Criterion) {
	if workrubric.Given(scores) && len(own) > 0 {
		out := make([]Criterion, len(own))
		for i, l := range own {
			out[i] = Criterion{Key: l.Key, Label: l.Name, Score: scores[l.Key], Max: float64(l.MaxMarks), Note: notes[l.Key]}
		}
		return rubricGeneral, out
	}
	total := math.Max(1, math.Round(maxScore))
	name, lines, shares := "", []rubricLine(nil), []float64(nil)
	switch {
	case has(scores, "relevance"):
		name, lines, shares = rubricRACE, raceLines, evenShares(total, len(raceLines))
	case has(scores, "correctness"):
		name, lines, shares = rubricGeneral, generalLines, weightedShares(total, generalLines)
	}
	out := make([]Criterion, len(lines))
	for i, l := range lines {
		out[i] = Criterion{Key: l.key, Label: l.label, Score: scores[l.key], Max: shares[i], Note: notes[l.key]}
	}
	return name, out
}

// questionsOf is a past paper's result line by line.
func questionsOf(lines []setpapers.Line, scores map[string]float64) []Criterion {
	out := make([]Criterion, len(lines))
	for i, l := range lines {
		out[i] = Criterion{Key: l.Keys[0], Label: l.Label, Max: float64(l.Max)}
		for _, key := range l.Keys {
			out[i].Score += scores[key]
		}
	}
	return out
}

func has(scores map[string]float64, key string) bool {
	_, ok := scores[key]
	return ok
}

// evenShares splits the marks evenly, what is left over going to the first criteria one mark each.
func evenShares(total float64, n int) []float64 {
	out := make([]float64, n)
	each := math.Floor(total / float64(n))
	left := int(total) - int(each)*n
	for i := range out {
		out[i] = each
		if i < left {
			out[i]++
		}
	}
	return out
}

func weightedShares(total float64, lines []rubricLine) []float64 {
	out := make([]float64, len(lines))
	left := total
	for i, l := range lines[:len(lines)-1] {
		out[i] = math.Round(total * l.weight)
		left -= out[i]
	}
	out[len(out)-1] = math.Max(0, left)
	return out
}

// verdictOf is the CBC level a percentage reaches, by the bands KNEC sets for KJSEA, and how the page says it.
func verdictOf(percent int) (level, verdict string) {
	band, err := knec.KJSEABand(min(100, max(0, percent)))
	if err != nil {
		return "", ""
	}
	words := map[string][2]string{
		"EE": {"Exceeding Expectations", "Excellent work"}, "ME": {"Meeting Expectations", "Good work"},
		"AE": {"Approaching Expectations", "Keep going"}, "BE": {"Below Expectations", "Let's work on this"},
	}[band.Level]
	return words[0], words[1]
}

// summaryOf says where the marks went, when the teacher wrote no line of their own. A criterion is only named best, or
// the one to work on, when no other ties with it.
func summaryOf(criteria []Criterion) string {
	lost := func(c Criterion) float64 { return c.Max - c.Score }
	most := only(criteria, lost)
	if len(criteria) > 0 && !slices.ContainsFunc(criteria, func(c Criterion) bool { return lost(c) > 0 }) {
		return "You earned every mark under each criterion."
	}
	var said []string
	if best := only(criteria, share); best != "" {
		said = append(said, "You did best on "+strings.ToLower(best)+".")
	}
	if most != "" {
		said = append(said, "The most marks to gain are in "+strings.ToLower(most)+".")
	}
	return strings.Join(said, " ")
}

// only is the label of the criterion with the highest measure, empty when two share it.
func only(criteria []Criterion, measure func(Criterion) float64) string {
	label, top := "", math.Inf(-1)
	for _, c := range criteria {
		switch m := measure(c); {
		case m > top:
			label, top = c.Label, m
		case m == top:
			label = ""
		}
	}
	return label
}

func share(c Criterion) float64 {
	if c.Max <= 0 {
		return 0
	}
	return c.Score / c.Max
}
