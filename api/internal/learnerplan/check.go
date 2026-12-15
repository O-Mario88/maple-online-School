package learnerplan

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	maxFocus      = 20
	maxMilestones = 30
	maxSessions   = 60
	maxSubjects   = 20
	maxText       = 200
	maxLabel      = 100
	maxHref       = 300
	maxID         = 40
)

// Days are the study sessions' days, Monday first.
var Days = []string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}

// SessionKinds: a study session, or a break between two.
var SessionKinds = []string{"study", "break"}

func words(s string, most int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(s))
	return n > 0 && n <= most
}

// clock is "HH:MM" as minutes since midnight, or -1 when it isn't one.
func clock(s string) int {
	var h, m int
	if len(s) != len("15:00") || s[2] != ':' {
		return -1
	}
	if _, err := fmt.Sscanf(s, "%02d:%02d", &h, &m); err != nil || h > 23 || m > 59 {
		return -1
	}
	return h*60 + m
}

func checkFocus(focus []Focus) string {
	if len(focus) > maxFocus {
		return "Too many focus items."
	}
	seen := map[string]bool{}
	for _, f := range focus {
		switch {
		case f.ID == "" || len(f.ID) > maxID || seen[f.ID]:
			return "Each focus item needs its own id."
		case !words(f.Text, maxText):
			return "Each focus item needs 1 to 200 letters."
		case !strings.HasPrefix(f.Href, "/") || strings.HasPrefix(f.Href, "//") || len(f.Href) > maxHref:
			return "A focus item opens a page on Maple."
		}
		seen[f.ID] = true
	}
	return ""
}

func checkMilestones(ms []Milestone, weeks int) string {
	if len(ms) > maxMilestones {
		return "Too many milestones."
	}
	for _, m := range ms {
		switch {
		case m.ID == "" || len(m.ID) > maxID:
			return "Each milestone needs an id."
		case !words(m.Title, maxText):
			return "Each milestone needs 1 to 200 letters."
		case m.Week < 1 || m.Week > weeks:
			return fmt.Sprintf("A milestone falls in one of the plan's %d weeks.", weeks)
		case m.Progress < 0 || m.Progress > 1:
			return "A milestone's progress is from 0 to 1."
		}
	}
	return ""
}

func checkSessions(ss []Session) string {
	if len(ss) > maxSessions {
		return "Too many study sessions."
	}
	for _, s := range ss {
		start, end := clock(s.Start), clock(s.End)
		switch {
		case !slices.Contains(Days, s.Day):
			return "A study session falls on a day of the week (Mon to Sun)."
		case start < 0 || end <= start:
			return "A study session starts before it ends (HH:MM)."
		case !slices.Contains(SessionKinds, s.Kind):
			return "A study session is study or a break."
		case utf8.RuneCountInString(s.Subject) > maxLabel || !words(s.Topic, maxLabel):
			return "A study session needs a topic of 1 to 100 letters."
		}
	}
	return ""
}

// Check returns the problem with saving m against what Maple offers, or "" when it can be saved.
func Check(m Mine, t Template) string {
	switch {
	case !slices.Contains(t.Goals, m.Goal):
		return fmt.Sprintf("%q isn't one of the plan's goals.", m.Goal)
	case !slices.Contains(t.Targets, m.Target):
		return fmt.Sprintf("%q isn't one of the plan's target dates.", m.Target)
	case !slices.Contains(t.Lengths, m.Weeks):
		return "Choose one of the plan's lengths."
	case !slices.Contains(t.Styles, m.Style):
		return fmt.Sprintf("%q isn't one of the learning styles.", m.Style)
	case len(m.Subjects) > maxSubjects:
		return "Too many subjects."
	}
	for _, s := range m.Subjects {
		if !slices.Contains(t.Addable, s) {
			return fmt.Sprintf("%q can't join the plan.", s)
		}
	}
	for _, problem := range []string{checkFocus(m.Focus), checkMilestones(m.Milestones, m.Weeks), checkSessions(m.Sessions)} {
		if problem != "" {
			return problem
		}
	}
	return ""
}
