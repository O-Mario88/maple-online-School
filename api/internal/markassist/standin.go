package markassist

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strings"
)

// StandIn answers without any outside service, so the marking pages can be built and tested on made-up work. It only
// looks for the marking guide's figures in the learner's lines: it understands nothing, and production refuses it.
type StandIn struct{}

// Name is the record's name for the stand-in.
func (StandIn) Name() (string, string) { return "stand-in", "figures" }

var figure = regexp.MustCompile(`\d[\d,]*(?:\.\d+)?%?`)

func figuresIn(text string) []string {
	var out []string
	for _, f := range figure.FindAllString(text, -1) {
		out = append(out, strings.TrimRight(strings.ReplaceAll(f, ",", ""), "."))
	}
	return out
}

// Suggest gives each criterion the share of its marks that the share of the guide's figures found earns.
func (StandIn) Suggest(_ context.Context, w Work) (Draft, Usage, error) {
	wanted, where := []string{}, map[string]Evidence{}
	for _, line := range w.MarkingGuide {
		for _, f := range figuresIn(line) {
			if _, seen := where[f]; !seen {
				where[f], wanted = Evidence{}, append(wanted, f)
			}
		}
	}
	found := []Evidence{}
	for _, f := range wanted {
		for _, l := range w.Lines {
			if has(figuresIn(l.Text), f) {
				where[f] = Evidence{Line: l.Ref, Quote: l.Text}
				found = append(found, where[f])
				break
			}
		}
	}
	d := Draft{Interventions: []string{}, Feedback: "Thank you for this work. Look again at the parts your teacher has marked, and show each step of your working."}
	share := 0.0
	if len(wanted) > 0 {
		share = float64(len(found)) / float64(len(wanted))
	}
	for _, c := range w.Criteria {
		k := DraftCriterion{Key: c.Key, Level: levelOf(share), Evidence: found[:min(len(found), 3)], Sure: "medium",
			Why: fmt.Sprintf("%d of the marking guide's %d figures appear in the work.", len(found), len(wanted))}
		if len(wanted) == 0 {
			k.Sure, k.Why = uncertain, "The marking guide holds no figures to look for."
		} else if c.MaxMarks != nil {
			marks := int(math.Round(share * float64(*c.MaxMarks)))
			k.Marks = &marks
		}
		d.Criteria = append(d.Criteria, k)
	}
	if len(found) > 0 {
		d.Strengths = append(d.Strengths, Note{Text: "Reached a figure the marking guide expects.", Line: found[0].Line})
	}
	if len(found) < len(wanted) && len(w.Lines) > 0 {
		d.Difficulties = append(d.Difficulties, Note{Text: "Some figures the marking guide expects are not in the working.", Line: w.Lines[len(w.Lines)-1].Ref})
		d.Interventions = append(d.Interventions, "Go through the missing steps with the learner.")
	}
	return d, Usage{}, nil
}

func levelOf(share float64) string {
	switch {
	case share >= 1:
		return "demonstrating"
	case share > 0:
		return "developing"
	}
	return "further_practice"
}

func has(list []string, want string) bool {
	for _, x := range list {
		if x == want {
			return true
		}
	}
	return false
}
