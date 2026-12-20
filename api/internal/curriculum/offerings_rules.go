package curriculum

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// The rules behind school subject offerings (docs/curriculum-cbc.md phase 6a). A school chooses which of a class's
// electives it teaches; compulsory subjects are always taught and an alternative is arranged per learner (6b).

// teachesLevel says whether a school of schoolLevel ("primary", "secondary" or "mixed") teaches an education level.
func teachesLevel(schoolLevel, levelName string) bool {
	level := strings.ToLower(levelName)
	switch strings.ToLower(schoolLevel) {
	case "primary":
		return strings.Contains(level, "primary") || strings.Contains(level, "nursery")
	case "secondary":
		return strings.Contains(level, "secondary")
	}
	return true
}

type groupsPayload struct {
	Kind    string   `json:"kind"`
	Classes []string `json:"classes"`
	Groups  []struct {
		Name     string   `json:"name"`
		Subjects []string `json:"subjects"`
	} `json:"groups"`
}

// electiveGroups maps each subject code to the name of its elective group in a class (subject_groups rules).
func electiveGroups(className string, payloads []json.RawMessage) map[string]string {
	out := map[string]string{}
	for _, raw := range payloads {
		var p groupsPayload
		if json.Unmarshal(raw, &p) != nil || p.Kind != "subject_groups" || !slices.Contains(p.Classes, className) {
			continue
		}
		for _, g := range p.Groups {
			for _, code := range g.Subjects {
				out[code] = g.Name
			}
		}
	}
	return out
}

// ElectiveGroups maps each subject code to the name of its elective group in a class, for pages outside this
// package that list a class's electives (such as an examination application's subjects).
func ElectiveGroups(className string, payloads []json.RawMessage) map[string]string {
	return electiveGroups(className, payloads)
}

// alternativeCodes are the subjects a class takes only in place of others, arranged per learner.
func alternativeCodes(rules ClassRules) []string {
	out := make([]string, 0, len(rules.Alternatives))
	for _, a := range rules.Alternatives {
		out = append(out, a.Subject)
	}
	return out
}

// classElectives are the subjects a school may choose to offer in a class: not compulsory, not an alternative.
func classElectives(offered []ClassSubject, rules ClassRules) []ClassSubject {
	alts := alternativeCodes(rules)
	var out []ClassSubject
	for _, s := range offered {
		if !s.Compulsory && !slices.Contains(alts, s.Code) {
			out = append(out, s)
		}
	}
	return out
}

// CheckSchoolOffering returns an errBadSetup when ids is not a set of electives a school may offer in the class:
// each must be one of its electives, and there must be enough for its learners to choose from.
func CheckSchoolOffering(className string, offered []ClassSubject, rules ClassRules, ids []int64) error {
	byID := map[int64]ClassSubject{}
	for _, s := range offered {
		byID[s.ID] = s
	}
	alts := alternativeCodes(rules)
	for _, id := range ids {
		s, ok := byID[id]
		switch {
		case !ok:
			return errBadSetup{fmt.Sprintf("Choose electives %s offers.", className)}
		case s.Compulsory:
			return errBadSetup{fmt.Sprintf("%s is compulsory in %s, so every school teaches it.", s.Name, className)}
		case slices.Contains(alts, s.Code):
			return errBadSetup{fmt.Sprintf("%s is arranged for a learner who needs it, not offered to a whole class.", s.Name)}
		}
	}
	if rules.Checked && len(ids) < rules.MinElectives {
		return errBadSetup{fmt.Sprintf("Offer at least %s in %s, so its learners can choose.", electiveCount(rules.MinElectives), className)}
	}
	return nil
}

func electiveCount(n int) string {
	if n == 1 {
		return "one elective"
	}
	return numberWord(n) + " electives"
}

// CheckSchoolElectives refuses an elective that none of the learner's schools offers in the class. schoolOffered
// is nil when no school of theirs has set the class up, and then only the curriculum's rules apply.
func CheckSchoolElectives(className string, offered []ClassSubject, rules ClassRules, schoolOffered, chosen []int64) error {
	if schoolOffered == nil {
		return nil
	}
	var refused []string
	for _, s := range classElectives(offered, rules) {
		if slices.Contains(chosen, s.ID) && !slices.Contains(schoolOffered, s.ID) {
			refused = append(refused, s.Name)
		}
	}
	if len(refused) == 0 {
		return nil
	}
	return errBadSetup{fmt.Sprintf("Your school does not offer %s in %s. Choose from the electives it offers.", joinList(refused, "or"), className)}
}
