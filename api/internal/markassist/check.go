package markassist

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	maxNotes    = 5
	maxNote     = 400
	maxDraftOut = 2000
	certain     = "high"
	uncertain   = "low"
)

// Seen is a quote from the learner's work and where the marking page shows it.
type Seen struct {
	Place string `json:"place"`
	Quote string `json:"quote"`
}

// Suggested is the suggestion for one criterion. Marks is null where the teacher must judge it unaided.
type Suggested struct {
	Key         string `json:"key"`
	Marks       *int   `json:"marks"`
	Level       string `json:"level"`
	Evidence    []Seen `json:"evidence"`
	Why         string `json:"why"`
	Certainty   string `json:"certainty"`
	OtherMethod bool   `json:"other_method"`
	NextStep    string `json:"next_step"`
}

// Observation is something seen in the work; Place is "" for what is said of the whole of it.
type Observation struct {
	Text  string `json:"text"`
	Place string `json:"place"`
}

// Suggestion is a checked suggestion, as a teacher reads it.
type Suggestion struct {
	Criteria      []Suggested   `json:"criteria"`
	Strengths     []Observation `json:"strengths"`
	Difficulties  []Observation `json:"difficulties"`
	Interventions []string      `json:"interventions"`
	Feedback      string        `json:"feedback"`
	// Checks are what the teacher must look at themselves, in words.
	Checks []string `json:"checks"`
	// Unsupported counts the claims left out because nothing in the work bore them out.
	Unsupported int `json:"unsupported"`
}

// Check holds a draft to the work it is about. A draft that does not fit the rubric is refused whole (ErrUnusable). A
// mark that points at nothing the learner wrote is taken out, and so is a zero where a file was not read; the teacher
// is told of both.
func Check(d Draft, w Work) (Suggestion, error) {
	out := Suggestion{Criteria: []Suggested{}, Strengths: []Observation{}, Difficulties: []Observation{}, Interventions: []string{}, Checks: []string{}}
	if len(d.Criteria) != len(w.Criteria) {
		return out, fmt.Errorf("%w: %d criteria answered of %d", ErrUnusable, len(d.Criteria), len(w.Criteria))
	}
	for _, place := range w.Unread {
		out.Checks = append(out.Checks, place+" has a photo or document. It was not sent or read, so look at it yourself.")
	}
	lines := make(map[string]Line, len(w.Lines))
	for _, l := range w.Lines {
		lines[l.Ref] = l
	}
	for _, c := range w.Criteria {
		at := slices.IndexFunc(d.Criteria, func(x DraftCriterion) bool { return x.Key == c.Key })
		if at < 0 {
			return out, fmt.Errorf("%w: nothing said of %s", ErrUnusable, c.Key)
		}
		s, unsupported, err := checkCriterion(d.Criteria[at], c, lines)
		if err != nil {
			return out, err
		}
		out.Unsupported += unsupported
		switch {
		case s.Marks != nil && *s.Marks > 0 && len(s.Evidence) == 0:
			s.Marks = nil
			out.Checks = append(out.Checks, c.Name+": the suggested mark pointed at nothing in the work, so it is left out.")
		case s.Marks != nil && *s.Marks == 0 && len(w.Unread) > 0:
			s.Marks = nil
			out.Checks = append(out.Checks, c.Name+": nothing was found in the typed work, but a file was not read. Mark it from the file.")
		case s.Marks == nil && c.MaxMarks != nil:
			out.Checks = append(out.Checks, c.Name+": no mark is suggested. Mark it yourself.")
		case s.Certainty == uncertain:
			out.Checks = append(out.Checks, c.Name+": the suggestion is not certain. Read the work before you use it.")
		}
		if s.OtherMethod {
			out.Checks = append(out.Checks, c.Name+": the learner may have used another correct method.")
		}
		out.Criteria = append(out.Criteria, s)
	}
	for _, list := range []struct {
		from []Note
		to   *[]Observation
	}{{d.Strengths, &out.Strengths}, {d.Difficulties, &out.Difficulties}} {
		for _, n := range list.from {
			text, line := short(n.Text, maxNote), lines[n.Line]
			switch {
			case text == "" || len(*list.to) == maxNotes:
			case line.Ref == "":
				out.Unsupported++
			default:
				*list.to = append(*list.to, Observation{Text: text, Place: line.Place})
			}
		}
	}
	for _, text := range d.Interventions {
		if text = short(text, maxNote); text != "" && len(out.Interventions) < maxNotes {
			out.Interventions = append(out.Interventions, text)
		}
	}
	out.Feedback = short(d.Feedback, maxDraftOut)
	return out, nil
}

// checkCriterion holds one criterion's answer to the rubric and drops each quote that is not in the line it names.
func checkCriterion(d DraftCriterion, c Criterion, lines map[string]Line) (Suggested, int, error) {
	switch {
	case d.Marks != nil && c.MaxMarks == nil:
		return Suggested{}, 0, fmt.Errorf("%w: marks for %s, which carries none", ErrUnusable, c.Key)
	case d.Marks != nil && (*d.Marks < 0 || *d.Marks > *c.MaxMarks):
		return Suggested{}, 0, fmt.Errorf("%w: %d marks for %s, which carries %d", ErrUnusable, *d.Marks, c.Key, *c.MaxMarks)
	case !slices.Contains(Levels, d.Level):
		return Suggested{}, 0, fmt.Errorf("%w: level %q for %s", ErrUnusable, d.Level, c.Key)
	}
	out := Suggested{Key: c.Key, Marks: d.Marks, Level: d.Level, Evidence: []Seen{}, Why: short(d.Why, maxNote), Certainty: d.Sure,
		OtherMethod: d.OtherMethod, NextStep: short(d.Next, maxNote)}
	if out.Certainty != certain && out.Certainty != "medium" {
		out.Certainty = uncertain
	}
	unsupported := 0
	for _, e := range d.Evidence {
		line, quote := lines[e.Line], spaced(e.Quote)
		if quote == "" || !strings.Contains(spaced(line.Text), quote) {
			unsupported++
			continue
		}
		if seen := (Seen{Place: line.Place, Quote: quote}); !slices.Contains(out.Evidence, seen) {
			out.Evidence = append(out.Evidence, seen)
		}
	}
	return out, unsupported, nil
}

// spaced is text with each run of spaces made one, so a quote matches however it was spaced.
func spaced(s string) string { return strings.Join(strings.Fields(s), " ") }

func short(s string, limit int) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) <= limit {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:limit-1])) + "…"
}
