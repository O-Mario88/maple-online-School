package curriculum

import "slices"

// The coverage matrix (docs/curriculum-cbc.md, 7a; specification §56–57), built from what the store reads. A cell is
// one topic and kind of resource; it is judged by the outcomes its counted resources cover, never by how many there
// are, and each resource counts once however many of its chapters or placements reach the topic.

// coverageKinds are §56's kinds of resource, in the order the matrix shows them.
var coverageKinds = []string{"books", "notes", "videos", "exercises", "assignments", "paper_questions", "integration", "projects", "practicals", "assessments"}

// coverageStatuses are a cell's statuses, best first.
var coverageStatuses = []string{"available", "partial", "under_review", "requires_update", "draft", "missing", "not_applicable"}

// The kinds that teach an outcome, practise it and assess it (§57).
var (
	teachingKinds   = []string{"books", "notes", "videos", "assignments"}
	practiceKinds   = []string{"exercises", "paper_questions"}
	assessmentKinds = []string{"integration", "projects", "practicals", "assessments"}
)

// stateRank orders a resource's states: counted (full, partial) above waiting (review, update) above draft.
var stateRank = map[string]int{"full": 5, "partial": 4, "review": 3, "update": 2, "draft": 1}

// coverageKind is the kind of resource a source is, or "" when it is none of §56's (a library item merely called a
// project, a teacher's guide, anything else).
func coverageKind(source string) string {
	switch source {
	case "textbook", "pdf", "document":
		return "books"
	case "notes", "revision", "slides":
		return "notes"
	case "video":
		return "videos"
	case "assignment", "worksheet":
		return "assignments"
	case "mock_exam":
		return "assessments"
	case "past_paper":
		return "paper_questions"
	case "exercise":
		return "exercises"
	case "activity_integration":
		return "integration"
	case "activity_project":
		return "projects"
	case "activity_practical":
		return "practicals"
	}
	return ""
}

type coverageTopic struct {
	ID, SubjectID int64
	Name          string
	Choice        *TopicChoice
	Constructs    *TopicConstructs
}

type coverageOutcome struct {
	ID                int64
	Code, Description string
}

// coverageSignal is one path from a resource to a topic, with the outcomes that path names.
type coverageSignal struct {
	Topic    int64
	Ref      string
	Kind     string
	State    string
	Outcomes []int64
}

type coverageExemption struct {
	ID        int64
	SubjectID int64
	TopicID   *int64
	Kind      string
	Reason    string
}

// coverageResource is a resource on one topic and kind, its paths merged: its best state, the outcomes its counted
// paths cover (and of those, the fully aligned ones) and the outcomes its waiting paths name.
type coverageResource struct {
	state                   string
	covers, full, reviewing []int64
}

func (r coverageResource) counted() bool { return r.state == "full" || r.state == "partial" }

func mergeSignals(signals []coverageSignal) map[int64]map[string]map[string]*coverageResource {
	byTopic := map[int64]map[string]map[string]*coverageResource{}
	for _, s := range signals {
		if byTopic[s.Topic] == nil {
			byTopic[s.Topic] = map[string]map[string]*coverageResource{}
		}
		if byTopic[s.Topic][s.Kind] == nil {
			byTopic[s.Topic][s.Kind] = map[string]*coverageResource{}
		}
		res := byTopic[s.Topic][s.Kind][s.Ref]
		if res == nil {
			res = &coverageResource{}
			byTopic[s.Topic][s.Kind][s.Ref] = res
		}
		if stateRank[s.State] > stateRank[res.state] {
			res.state = s.State
		}
		switch s.State {
		case "full":
			res.covers = append(res.covers, s.Outcomes...)
			res.full = append(res.full, s.Outcomes...)
		case "partial":
			res.covers = append(res.covers, s.Outcomes...)
		case "review", "update":
			res.reviewing = append(res.reviewing, s.Outcomes...)
		}
	}
	return byTopic
}

// exemptionFor is the exemption a topic's kind has: its own first, else its subject's.
func exemptionFor(exemptions []coverageExemption, topic coverageTopic, kind string) *CellExemption {
	var whole *CellExemption
	for _, e := range exemptions {
		if e.Kind != kind || e.SubjectID != topic.SubjectID {
			continue
		}
		if e.TopicID != nil && *e.TopicID == topic.ID {
			return &CellExemption{ID: e.ID, Reason: e.Reason}
		}
		if e.TopicID == nil && whole == nil {
			whole = &CellExemption{ID: e.ID, Reason: e.Reason, WholeSubject: true}
		}
	}
	return whole
}

// cellOf judges one topic's kind from its resources.
func cellOf(kind string, outcomes []coverageOutcome, resources map[string]*coverageResource, exemption *CellExemption) CoverageCell {
	cell := CoverageCell{Kind: kind, Status: "missing", Exemption: exemption}
	if exemption != nil {
		cell.Status = "not_applicable"
		return cell
	}
	var full []int64
	best := 0
	anyFull := false
	for _, r := range resources {
		if r.counted() {
			cell.Counted++
			full = append(full, r.full...)
			anyFull = anyFull || r.state == "full"
		} else {
			cell.Pending++
		}
		best = max(best, stateRank[r.state])
	}
	for _, o := range outcomes {
		if !slices.Contains(full, o.ID) {
			cell.uncovered = append(cell.uncovered, o.ID)
		}
	}
	switch {
	case cell.Counted > 0 && anyFull && coversAll(outcomes, full):
		cell.Status = "available"
	case cell.Counted > 0:
		cell.Status = "partial"
	case best == stateRank["review"]:
		cell.Status = "under_review"
	case best == stateRank["update"]:
		cell.Status = "requires_update"
	case best == stateRank["draft"]:
		cell.Status = "draft"
	}
	return cell
}

func coversAll(outcomes []coverageOutcome, covered []int64) bool {
	for _, o := range outcomes {
		if !slices.Contains(covered, o.ID) {
			return false
		}
	}
	return true
}

// outcomeOf counts the counted resources that teach, practise and assess an outcome. It is covered when there is one of
// each; a purpose none of whose kinds applies to the topic is not asked for.
func outcomeOf(o coverageOutcome, kinds map[string]map[string]*coverageResource, learners int64, cells []CoverageCell) OutcomeCoverage {
	out := OutcomeCoverage{ID: o.ID, Code: o.Code, Description: o.Description, LearnersWithEvidence: learners}
	for kind, resources := range kinds {
		for _, r := range resources {
			if !r.counted() {
				out.NeedsReview = out.NeedsReview || slices.Contains(r.reviewing, o.ID)
				continue
			}
			if !slices.Contains(r.covers, o.ID) {
				continue
			}
			switch {
			case slices.Contains(teachingKinds, kind):
				out.Resources++
			case slices.Contains(practiceKinds, kind):
				out.Practice++
			case slices.Contains(assessmentKinds, kind):
				out.Assessments++
			}
		}
	}
	out.Missing = out.Resources+out.Practice+out.Assessments == 0
	met := func(count int, kinds []string) bool { return count > 0 || !anyApplies(cells, kinds) }
	out.Covered = !out.Missing && met(out.Resources, teachingKinds) && met(out.Practice, practiceKinds) && met(out.Assessments, assessmentKinds)
	return out
}

// anyApplies is whether any of the kinds applies to the topic.
func anyApplies(cells []CoverageCell, kinds []string) bool {
	return slices.ContainsFunc(cells, func(c CoverageCell) bool {
		return c.Status != "not_applicable" && slices.Contains(kinds, c.Kind)
	})
}

// buildTopics is every topic's row of the matrix and its outcomes, in the topics' order.
func buildTopics(topics []coverageTopic, outcomes map[int64][]coverageOutcome, signals []coverageSignal,
	exemptions []coverageExemption, evidence map[int64]int64) []TopicCoverage {
	merged := mergeSignals(signals)
	out := make([]TopicCoverage, 0, len(topics))
	for _, t := range topics {
		row := TopicCoverage{ID: t.ID, Name: t.Name, Choice: t.Choice, Constructs: t.Constructs, Cells: make([]CoverageCell, 0, len(coverageKinds)), Outcomes: []OutcomeCoverage{}}
		for _, kind := range coverageKinds {
			cell := cellOf(kind, outcomes[t.ID], merged[t.ID][kind], exemptionFor(exemptions, t, kind))
			if cell.Status != "not_applicable" {
				row.Applicable++
			}
			if cell.Status == "available" {
				row.Available++
			}
			row.Cells = append(row.Cells, cell)
		}
		for _, o := range outcomes[t.ID] {
			row.Outcomes = append(row.Outcomes, outcomeOf(o, merged[t.ID], evidence[o.ID], row.Cells))
		}
		out = append(out, row)
	}
	return out
}

// summarise is a subject's line in a class's coverage: its topics, its outcomes and how many are taught, practised
// and assessed, and its cells by status.
func summarise(id int64, name string, topics []TopicCoverage) SubjectCoverageSummary {
	s := SubjectCoverageSummary{ID: id, Name: name, Topics: len(topics), Cells: map[string]int{}}
	for _, status := range coverageStatuses {
		s.Cells[status] = 0
	}
	for _, t := range topics {
		for _, c := range t.Cells {
			s.Cells[c.Status]++
		}
		for _, o := range t.Outcomes {
			s.Outcomes++
			if o.Resources > 0 {
				s.OutcomesWithResources++
			}
			if o.Practice > 0 {
				s.OutcomesWithPractice++
			}
			if o.Assessments > 0 {
				s.OutcomesAssessed++
			}
		}
	}
	return s
}
