package compass

import (
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxList     = 100
	maxActions  = 50
	maxActionID = 40
	maxSourceID = 100
	maxStepText = 200
	maxAgree    = 3
	dateLayout  = "2006-01-02"

	tooManySteps = "You have 50 career steps, the most Maple keeps. Remove one first."
)

// Statements are the interest activity's agree/disagree statements (0 disagree … 3 strongly agree).
var Statements = []string{"real-world", "living-things", "creativity", "numbers", "helping", "outdoors"}

// EventStatuses: registered for an event, or only interested in it.
var EventStatuses = []string{"registered", "interested"}

// Answers are the learner's picks in the interest activity; they can change them any time.
type Answers struct {
	Interests    []string `json:"interests"`
	Strengths    []string `json:"strengths"`
	Environments []string `json:"environments"`
}

// Action is a step the learner agreed to, with the day they mean to do it by.
type Action struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	Due  string `json:"due"`
	Done bool   `json:"done"`
	// Source is what the step is for; a step the learner wrote, or one from before sources were kept, has none.
	Source *Source `json:"source,omitempty"`
}

// Source is the career, program, scholarship or event a step came from. It is kept as it was when that is later
// withdrawn, so the learner's step stays.
type Source struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
	// Step is the words the step was added with, once the learner has changed them: it is still the same step.
	Step string `json:"step,omitempty"`
}

// SourceKinds are what a career step can come from.
var SourceKinds = []string{"career", "program", "scholarship", "event"}

// Mine is a learner's own Career Compass. Private to them: no institution sees who saved or
// registered for anything.
type Mine struct {
	Answers           Answers        `json:"answers"`
	Preferences       map[string]int `json:"preferences"`
	SavedCareers      []string       `json:"saved_careers"`
	SavedScholarships []string       `json:"saved_scholarships"`
	ScholarshipPlans  []string       `json:"scholarship_plans"`
	SavedPrograms     []string       `json:"saved_programs"`
	SavedInstitutions []string       `json:"saved_institutions"`
	// Communities are the career communities the learner joined.
	Communities   []string          `json:"communities"`
	Viewed        []string          `json:"viewed"`
	Actions       []Action          `json:"actions"`
	Registrations map[string]string `json:"registrations"`
}

func orEmpty[T any](xs []T) []T {
	if xs == nil {
		return []T{}
	}
	return xs
}

// tidy is m with every list and map present (empty, never null), so the app reads one shape.
func tidy(m Mine) Mine {
	out := m
	out.Answers = Answers{Interests: orEmpty(m.Answers.Interests), Strengths: orEmpty(m.Answers.Strengths), Environments: orEmpty(m.Answers.Environments)}
	if out.Preferences == nil {
		out.Preferences = map[string]int{}
	}
	if out.Registrations == nil {
		out.Registrations = map[string]string{}
	}
	out.SavedCareers = orEmpty(m.SavedCareers)
	out.SavedScholarships = orEmpty(m.SavedScholarships)
	out.ScholarshipPlans = orEmpty(m.ScholarshipPlans)
	out.SavedPrograms = orEmpty(m.SavedPrograms)
	out.SavedInstitutions = orEmpty(m.SavedInstitutions)
	out.Communities = orEmpty(m.Communities)
	out.Viewed = orEmpty(m.Viewed)
	out.Actions = orEmpty(m.Actions)
	return out
}

// within reports the first of picks that isn't one of known, as a problem; "" when all are.
func within(what string, picks, known []string) string {
	if len(picks) > maxList {
		return fmt.Sprintf("Too many %s.", what)
	}
	for _, p := range picks {
		if !slices.Contains(known, p) {
			return fmt.Sprintf("%q isn't one of Career Compass's %s.", p, what)
		}
	}
	return ""
}

func ids[T any](xs []T, id func(T) string) []string {
	out := make([]string, len(xs))
	for i, x := range xs {
		out[i] = id(x)
	}
	return out
}

func checkActions(actions []Action) string {
	if len(actions) > maxActions {
		return tooManySteps
	}
	seen := map[string]bool{}
	for _, a := range actions {
		text := strings.TrimSpace(a.Text)
		switch {
		case a.ID == "" || utf8.RuneCountInString(a.ID) > maxActionID || seen[a.ID]:
			return "Each step needs its own id."
		case text == "" || utf8.RuneCountInString(text) > maxStepText:
			return "Each step needs 1 to 200 letters."
		case a.Source != nil && (!slices.Contains(SourceKinds, a.Source.Kind) || a.Source.ID == "" || utf8.RuneCountInString(a.Source.ID) > maxSourceID):
			return "A step comes from a career, a program, a scholarship or an event."
		case a.Source != nil && utf8.RuneCountInString(a.Source.Step) > maxStepText:
			return "Each step needs 1 to 200 letters."
		}
		if _, err := time.Parse(dateLayout, a.Due); err != nil {
			return "Each step needs a day to do it by (YYYY-MM-DD)."
		}
		seen[a.ID] = true
	}
	return ""
}

func checkPreferences(prefs map[string]int) string {
	for k, v := range prefs {
		if !slices.Contains(Statements, k) {
			return fmt.Sprintf("%q isn't one of the statements.", k)
		}
		if v < 0 || v > maxAgree {
			return "Answer each statement from 0 (disagree) to 3 (strongly agree)."
		}
	}
	return ""
}

func checkRegistrations(regs map[string]string, events []string) string {
	for id, status := range regs {
		if !slices.Contains(events, id) {
			return fmt.Sprintf("%q isn't one of the career events.", id)
		}
		if !slices.Contains(EventStatuses, status) {
			return "An event is registered or interested."
		}
	}
	return ""
}

// Check returns the problem with saving m against the directory d, or "" when it can be saved.
func Check(m Mine, d Directory) string {
	careers := ids(d.Careers, func(c Career) string { return c.ID })
	scholarships := ids(d.Scholarships, func(s Scholarship) string { return s.ID })
	events := ids(d.Events, func(e Event) string { return e.ID })
	// The communities' next live session is registered for like any event.
	if d.GroupSession != nil {
		events = append(events, d.GroupSession.ID)
	}
	// Only a program at a listed institution is offered, so only those can be saved.
	listed := ids(d.Universities, func(u University) string { return u.ID })
	programs := []string{}
	for _, p := range d.Programs {
		if slices.Contains(listed, p.UniversityID) {
			programs = append(programs, p.ID)
		}
	}
	communities := ids(d.Communities, func(c Community) string { return c.ID })
	for _, problem := range []string{
		within("interests", m.Answers.Interests, d.Options.Interests),
		within("strengths", m.Answers.Strengths, d.Options.Strengths),
		within("places to work", m.Answers.Environments, d.Options.Environments),
		checkPreferences(m.Preferences),
		within("careers", m.SavedCareers, careers),
		within("careers", m.Viewed, careers),
		within("scholarships", m.SavedScholarships, scholarships),
		within("scholarships", m.ScholarshipPlans, scholarships),
		within("programs", m.SavedPrograms, programs),
		within("institutions", m.SavedInstitutions, listed),
		within("communities", m.Communities, communities),
		checkRegistrations(m.Registrations, events),
		checkActions(m.Actions),
	} {
		if problem != "" {
			return problem
		}
	}
	return ""
}

// trimmed is m with each step's words trimmed.
func trimmed(m Mine) Mine {
	out := m
	out.Actions = make([]Action, len(m.Actions))
	for i, a := range m.Actions {
		a.Text = strings.TrimSpace(a.Text)
		out.Actions[i] = a
	}
	return out
}
