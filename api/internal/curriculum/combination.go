package curriculum

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// A learner's subjects follow their class's subject rules (NCDC Lower Secondary framework, pp. 11–12): every
// compulsory subject, the class's number of electives, and an alternative only in place of what it replaces and
// only when the learner has been approved for it. A class without an elective rule (primary, A-Level) is not
// checked here. docs/curriculum-cbc.md §6.

// ClassSubject is a subject a class offers.
type ClassSubject struct {
	ID         int64
	Code       string
	Name       string
	Compulsory bool
}

// Alternative is a subject taken in place of others, such as General Science for Biology, Chemistry and Physics.
type Alternative struct {
	Subject       string
	Replaces      []string
	NeedsApproval bool
}

// ClassRules are the rules that decide a learner's combination in one class.
type ClassRules struct {
	Checked      bool // the class has an elective rule with a minimum, so learner combinations are checked
	MinElectives int
	MaxElectives int
	Alternatives []Alternative
}

type rulePayload struct {
	Kind         string   `json:"kind"`
	Classes      []string `json:"classes"`
	MinElectives *int     `json:"min_electives"`
	MaxElectives *int     `json:"max_electives"`
	Subject      string   `json:"subject"`
	Replaces     []string `json:"replaces"`
	Requires     string   `json:"requires"`
}

// ClassRulesFor reads the rules that apply to a class from its track's rule payloads. A payload that doesn't
// parse is skipped: rules are data, and one bad rule shouldn't stop every set-up.
func ClassRulesFor(className string, payloads []json.RawMessage) ClassRules {
	var out ClassRules
	for _, raw := range payloads {
		var r rulePayload
		if json.Unmarshal(raw, &r) != nil || !slices.Contains(r.Classes, className) {
			continue
		}
		switch r.Kind {
		case "elective_limit":
			if r.MinElectives != nil && r.MaxElectives != nil {
				out.Checked, out.MinElectives, out.MaxElectives = true, *r.MinElectives, *r.MaxElectives
			}
		case "alternative":
			if r.Subject != "" && len(r.Replaces) > 0 {
				out.Alternatives = append(out.Alternatives, Alternative{Subject: r.Subject, Replaces: r.Replaces, NeedsApproval: r.Requires != ""})
			}
		}
	}
	return out
}

// CheckLearnerSubjects returns an errBadSetup saying what to change when chosen isn't a combination the class
// allows. Every chosen id must already be one the class offers.
func CheckLearnerSubjects(className string, offered []ClassSubject, rules ClassRules, chosen []int64) error {
	if !rules.Checked {
		return nil
	}
	byCode := map[string]ClassSubject{}
	taken := map[string]bool{}
	for _, s := range offered {
		byCode[s.Code] = s
		if slices.Contains(chosen, s.ID) {
			taken[s.Code] = true
		}
	}
	replaced, err := applyAlternatives(rules.Alternatives, byCode, taken)
	if err != nil {
		return err
	}
	alternatives := map[string]bool{}
	for _, alt := range rules.Alternatives {
		alternatives[alt.Subject] = true
	}

	var missing []string
	electives := 0
	for _, s := range offered {
		switch {
		case s.Compulsory && !taken[s.Code] && !replaced[s.Code]:
			missing = append(missing, s.Name)
		case !s.Compulsory && taken[s.Code] && !alternatives[s.Code]:
			electives++
		}
	}
	if len(missing) > 0 {
		slices.Sort(missing)
		return errBadSetup{fmt.Sprintf("%s learners take every compulsory subject. Add %s.", className, joinList(missing, "and"))}
	}
	if electives < rules.MinElectives || electives > rules.MaxElectives {
		return errBadSetup{fmt.Sprintf("Choose %s for %s (you chose %s).", electiveRange(rules.MinElectives, rules.MaxElectives), className, numberWord(electives))}
	}
	return nil
}

// applyAlternatives checks each alternative the learner took and returns the compulsory subjects it stands in for.
func applyAlternatives(alts []Alternative, byCode map[string]ClassSubject, taken map[string]bool) (map[string]bool, error) {
	replaced := map[string]bool{}
	for _, alt := range alts {
		if !taken[alt.Subject] {
			continue
		}
		names := namesOf(byCode, alt.Replaces)
		if alt.NeedsApproval {
			return nil, errBadSetup{fmt.Sprintf("%s is taken in place of %s only when a school arranges it for a learner with special educational needs. Choose %s instead.",
				byCode[alt.Subject].Name, joinList(names, "and"), joinList(names, "and"))}
		}
		if slices.ContainsFunc(alt.Replaces, func(c string) bool { return taken[c] }) {
			return nil, errBadSetup{fmt.Sprintf("%s is taken in place of %s, not alongside %s.", byCode[alt.Subject].Name, joinList(names, "and"), joinList(names, "or"))}
		}
		for _, c := range alt.Replaces {
			replaced[c] = true
		}
	}
	return replaced, nil
}

func namesOf(byCode map[string]ClassSubject, codes []string) []string {
	out := make([]string, 0, len(codes))
	for _, c := range codes {
		if s, ok := byCode[c]; ok {
			out = append(out, s.Name)
		} else {
			out = append(out, c)
		}
	}
	return out
}

func electiveRange(lo, hi int) string {
	noun := "electives"
	if hi == 1 {
		noun = "elective"
	}
	if lo == hi {
		return fmt.Sprintf("exactly %s %s", numberWord(lo), noun)
	}
	return fmt.Sprintf("%s or %s %s", numberWord(lo), numberWord(hi), noun)
}

var numberWords = []string{"none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"}

func numberWord(n int) string {
	if n >= 0 && n < len(numberWords) {
		return numberWords[n]
	}
	return fmt.Sprint(n)
}

func joinList(items []string, last string) string {
	switch len(items) {
	case 0:
		return ""
	case 1:
		return items[0]
	}
	return strings.Join(items[:len(items)-1], ", ") + " " + last + " " + items[len(items)-1]
}
