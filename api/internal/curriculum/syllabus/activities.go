package syllabus

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
)

// ids turns a file's codes into database ids. Validation uses placeholder ids so the activity rules can be checked
// without a database; the import uses the real ones.
type ids interface {
	topic(code string) int64
	outcome(code string) int64
	element(kind, code string) int64
	construct(number int) int64
}

// placeholders gives every code a stable positive id.
type placeholders struct{ seen map[string]int64 }

func (p *placeholders) id(key string) int64 {
	if p.seen == nil {
		p.seen = map[string]int64{}
	}
	if id, ok := p.seen[key]; ok {
		return id
	}
	p.seen[key] = int64(len(p.seen) + 1)
	return p.seen[key]
}

func (p *placeholders) topic(code string) int64         { return p.id("t/" + code) }
func (p *placeholders) outcome(code string) int64       { return p.id("o/" + code) }
func (p *placeholders) element(kind, code string) int64 { return p.id(kind + "/" + code) }
func (p *placeholders) construct(number int) int64      { return p.id(fmt.Sprintf("c/%d", number)) }

// activityCode is the key an imported activity is found by again: the topic's code for its Activity of Integration,
// the project's code for a project.
func activityCode(t Topic) string { return t.Code + "-aoi" }

// transferCode is the key a topic's transfer task is found by again.
func transferCode(t Topic) string { return t.Code + "-transfer" }

func criteria(cs []Criterion, ids ids) []activities.CriterionInput {
	out := make([]activities.CriterionInput, 0, len(cs))
	for _, c := range cs {
		in := activities.CriterionInput{Name: c.Name, Evidence: c.Evidence, Descriptors: activities.Descriptors{
			FurtherPractice: c.FurtherPractice, Developing: c.Developing, Demonstrating: c.Demonstrating}, SecondPart: c.SecondPart}
		if c.Marks != 0 {
			marks := int16(c.Marks)
			in.MaxMarks = &marks
		}
		if c.Outcome != "" {
			id := ids.outcome(c.Outcome)
			in.CompetencyID = &id
		}
		out = append(out, in)
	}
	return out
}

func elementIDs(ids ids, skills, issues []string) []int64 {
	out := make([]int64, 0, len(skills)+len(issues))
	for _, s := range skills {
		out = append(out, ids.element("generic_skill", s))
	}
	for _, s := range issues {
		out = append(out, ids.element("cross_cutting_issue", s))
	}
	return out
}

func outcomeIDs(ids ids, codes []string) []int64 {
	out := make([]int64, 0, len(codes))
	for _, c := range codes {
		out = append(out, ids.outcome(c))
	}
	return out
}

// integrationInput is a topic's Activity of Integration as the activities package takes it, published.
func integrationInput(class, subject int64, t Topic, ids ids) activities.ActivityInput {
	return itemInput(class, subject, t, t.Integration, "Activity of Integration: "+t.Name, ids)
}

// transferInput is a topic's transfer task as the activities package takes it: published, as a follow-up task.
func transferInput(class, subject int64, t Topic, ids ids) activities.ActivityInput {
	in := itemInput(class, subject, t, t.Transfer, "Follow-up task: "+t.Name, ids)
	followUp := true
	in.FollowUpOnly = &followUp
	return in
}

// itemInput is one of a topic's items, scored as an Activity of Integration is.
func itemInput(class, subject int64, t Topic, a *Integration, framing string, ids ids) activities.ActivityInput {
	minutes := int32(a.Minutes)
	return activities.ActivityInput{Kind: activities.KindIntegration, Title: a.Title, Framing: framing,
		ClassLevelID: class, SubjectID: subject, Scenario: a.Situation, SupportingInfo: a.Support, Tasks: a.Tasks,
		ExpectedOutput: a.Output, Materials: a.Materials, Minutes: &minutes, EvidenceKinds: a.Evidence,
		TeacherNotes: a.TeacherNotes, TopicIDs: []int64{ids.topic(t.Code)}, CompetencyIDs: outcomeIDs(ids, a.Outcomes),
		ElementIDs: elementIDs(ids, a.Skills, a.Issues), ConstructID: constructID(ids, a.Construct),
		Rubric: activities.RubricInput{Title: a.Title, Objective: a.Objective, Criteria: criteria(a.Criteria, ids),
			ScoreGrid: scoreGrid(a.Grid), Bases: bases(a.Bases)},
		SecondPart: secondPart(a.SecondPart), Publish: true}
}

// secondPart is an item's second part as the activities package takes it; none stays none.
func secondPart(p *SecondPart) *activities.SecondPartInput {
	if p == nil {
		return nil
	}
	return &activities.SecondPartInput{Prompt: p.Prompt, TeacherNotes: p.TeacherNotes}
}

// constructID is the id of the construct an item assesses; none stays none.
func constructID(ids ids, number int) *int64 {
	if number == 0 {
		return nil
	}
	id := ids.construct(number)
	return &id
}

// bases are a file's bases of assessment as the activities package takes them.
func bases(bs []Basis) []activities.Basis {
	out := make([]activities.Basis, 0, len(bs))
	for _, b := range bs {
		out = append(out, activities.Basis{Name: b.Name, Four: b.Four, Three: b.Three, Two: b.Two, One: b.One})
	}
	return out
}

// scoreGrid is a file's grid as the activities package takes it; none stays none.
func scoreGrid(g *Grid) *activities.ScoreGrid {
	if g == nil {
		return nil
	}
	band := func(b Band) activities.ScoreBand { return activities.ScoreBand{Three: b.Three, Two: b.Two, One: b.One} }
	return &activities.ScoreGrid{Relevance: band(g.Relevance), Accuracy: band(g.Accuracy), Coherence: band(g.Coherence),
		Excellence: g.Excellence}
}

// projectInput is a piece of Project Work as the activities package takes it: individual, published, with no
// proposal to approve, since a Maple project is done by each learner on their own.
func projectInput(class, subject int64, p Project, ids ids) activities.ActivityInput {
	weeks := int16(p.Weeks)
	proposal := false
	milestones := make([]activities.MilestoneInput, 0, len(p.Milestones))
	for _, m := range p.Milestones {
		milestones = append(milestones, activities.MilestoneInput{Title: m.Title, Description: m.Description, EvidenceKind: m.Evidence})
	}
	topics := make([]int64, 0, len(p.Topics))
	for _, t := range p.Topics {
		topics = append(topics, ids.topic(t))
	}
	return activities.ActivityInput{Kind: activities.KindProject, Title: p.Title, Framing: "Project Work",
		ClassLevelID: class, SubjectID: subject, Scenario: p.Problem, SupportingInfo: p.Background,
		ExpectedOutput: p.Delivers, Materials: p.Materials, TeacherNotes: p.TeacherNotes, TopicIDs: topics,
		CompetencyIDs: outcomeIDs(ids, p.Outcomes), ElementIDs: elementIDs(ids, p.Skills, p.Issues),
		Project: &activities.ProjectInput{DrivingQuestion: p.Question, Type: p.Type, Grouping: "individual",
			Objectives: p.Objectives, Weeks: &weeks, Safety: p.Safety, ReflectionPrompt: p.Reflection,
			ProposalRequired: &proposal, Milestones: milestones},
		Rubric:  activities.RubricInput{Title: p.Title, Objective: p.Objective, Criteria: criteria(p.Criteria, ids)},
		Publish: true}
}

// AdvancedSecondary is the education level of S5 and S6.
const AdvancedSecondary = "Advanced Secondary"

// validateAssessment checks that every topic has its Activity of Integration and the file its Project Work, that
// they assess only outcomes they name, and that the activity rules accept them.
func (f File) validateAssessment() []error {
	var errs []error
	// The Advanced Secondary syllabuses (2025) set no Project Work, and Maple writes their Activities of Integration in
	// N5e (docs/curriculum-ncdc.md section 11): a topic may have none yet, but one it has is checked in full.
	advanced := f.Level == AdvancedSecondary
	topicOutcomes := map[string][]string{}
	for _, t := range f.Topics {
		for _, o := range t.Outcomes {
			topicOutcomes[t.Code] = append(topicOutcomes[t.Code], o.Code)
		}
	}
	ph := &placeholders{}
	for _, t := range f.Topics {
		where := fmt.Sprintf("topic %s: Activity of Integration", t.Code)
		if t.Integration == nil {
			if !advanced {
				errs = append(errs, fmt.Errorf("%s is missing", where))
			}
			continue
		}
		errs = append(errs, assessed(where, t.Integration.Outcomes, topicOutcomes[t.Code], t.Integration.Skills, t.Integration.Criteria)...)
		errs = append(errs, scale(where, advanced, t, t.Integration)...)
		if _, err := activities.CheckActivity(integrationInput(1, 1, t, ph)); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", where, err))
		}
		errs = append(errs, transfer(t, advanced, topicOutcomes[t.Code], ph)...)
	}
	if len(f.Projects) == 0 && !advanced {
		errs = append(errs, errors.New("no Project Work"))
	}
	seen := map[string]bool{}
	for _, p := range f.Projects {
		where := fmt.Sprintf("project %s", p.Code)
		if !codePattern.MatchString(p.Code) || seen[p.Code] {
			errs = append(errs, fmt.Errorf("%s: code must be unique lower-case letters, digits and hyphens", where))
		}
		seen[p.Code] = true
		var allowed []string
		for _, t := range p.Topics {
			outcomes, ok := topicOutcomes[t]
			if !ok {
				errs = append(errs, fmt.Errorf("%s: no topic %q in the file", where, t))
			}
			allowed = append(allowed, outcomes...)
		}
		errs = append(errs, assessed(where, p.Outcomes, allowed, p.Skills, p.Criteria)...)
		if _, err := activities.CheckActivity(projectInput(1, 1, p, ph)); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", where, err))
		}
	}
	return errs
}

// The number of bases of assessment Maple gives an S5–S6 item, as the guidelines' sample items do (N5e).
const (
	minItemBases = 4
	maxItemBases = 6
)

// scale checks how an item is scored: an S5–S6 item on four to six whole bases of assessment for one of its topic's
// constructs and never on the Lower Secondary grid (N5e); any other item takes no bases or construct.
func scale(where string, advanced bool, t Topic, a *Integration) []error {
	if !advanced {
		if len(a.Bases) > 0 || a.Construct != 0 {
			return []error{fmt.Errorf("%s: only Advanced Secondary items are scored on bases of assessment", where)}
		}
		return nil
	}
	var errs []error
	if len(a.Bases) < minItemBases || len(a.Bases) > maxItemBases {
		errs = append(errs, fmt.Errorf("%s: give it four to six bases of assessment", where))
	}
	for i, b := range a.Bases {
		if blank(b.Name) || blank(b.Four) || blank(b.Three) || blank(b.Two) || blank(b.One) {
			errs = append(errs, fmt.Errorf("%s: basis %d must be named and say what scores 4, 3, 2 and 1", where, i+1))
		}
	}
	if a.Grid != nil {
		errs = append(errs, fmt.Errorf("%s: an S5–S6 item takes no score grid", where))
	}
	// A topic whose subject's guideline is still awaited has no constructs, so its item names none.
	fits := a.Construct == 0
	if len(t.Constructs) > 0 {
		fits = slices.Contains(t.Constructs, a.Construct)
	}
	if !fits {
		errs = append(errs, fmt.Errorf("%s: it assesses one of its topic's constructs %v", where, t.Constructs))
	}
	return errs
}

func blank(s string) bool { return strings.TrimSpace(s) == "" }

// assessed checks an activity's outcomes are its topics' and that its rubric assesses each outcome it names.
func assessed(where string, outcomes, allowed, skills []string, cs []Criterion) []error {
	var errs []error
	if len(outcomes) == 0 {
		errs = append(errs, fmt.Errorf("%s: names no learning outcomes", where))
	}
	if len(skills) == 0 {
		errs = append(errs, fmt.Errorf("%s: names no generic skills", where))
	}
	for _, o := range outcomes {
		if !slices.Contains(allowed, o) {
			errs = append(errs, fmt.Errorf("%s: outcome %q is not one of its topics'", where, o))
		}
	}
	covered := map[string]bool{}
	for _, c := range cs {
		if c.Outcome != "" {
			covered[c.Outcome] = true
		}
	}
	var missing []string
	for _, o := range outcomes {
		if !covered[o] {
			missing = append(missing, o)
		}
	}
	if len(missing) > 0 {
		errs = append(errs, fmt.Errorf("%s: no criterion assesses %s", where, strings.Join(missing, ", ")))
	}
	return errs
}

// transfer checks a topic's transfer task as its Activity of Integration is checked, and that it can follow that
// activity: one of its criteria assesses an outcome one of the activity's does.
func transfer(t Topic, advanced bool, allowed []string, ph ids) []error {
	if t.Transfer == nil {
		return nil
	}
	where := fmt.Sprintf("topic %s: transfer task", t.Code)
	errs := assessed(where, t.Transfer.Outcomes, allowed, t.Transfer.Skills, t.Transfer.Criteria)
	errs = append(errs, scale(where, advanced, t, t.Transfer)...)
	if _, err := activities.CheckActivity(transferInput(1, 1, t, ph)); err != nil {
		errs = append(errs, fmt.Errorf("%s: %w", where, err))
	}
	first := map[string]bool{}
	for _, c := range t.Integration.Criteria {
		first[c.Outcome] = c.Outcome != ""
	}
	if !slices.ContainsFunc(t.Transfer.Criteria, func(c Criterion) bool { return first[c.Outcome] }) {
		errs = append(errs, fmt.Errorf("%s: assesses no outcome its Activity of Integration assesses", where))
	}
	return errs
}
