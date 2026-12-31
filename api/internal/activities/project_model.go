package activities

import (
	"slices"
	"strings"
	"time"
)

// The kinds of activity (§25): each keeps its own workflow.
const (
	KindIntegration = "integration"
	KindProject     = "project"
	KindPractical   = "practical"
)

// projectTypes are the kinds of project a teacher chooses from (§29).
var projectTypes = []string{"research", "community", "scientific_investigation", "entrepreneurship", "agricultural",
	"technology_design", "creative_arts", "environmental"}

// milestoneEvidenceNames are the kinds of evidence a milestone asks for, as a learner reads them. Photographs, sketches
// and video wait for uploads to be signed here; until then the team describes them in words.
var milestoneEvidenceNames = map[string]string{
	"research_notes":      "research notes",
	"observation_records": "observation records",
	"design_description":  "design description",
	"data_calculations":   "data tables and calculations",
	"progress_report":     "progress report",
	"presentation_notes":  "presentation notes",
}

const (
	maxObjectives      = 8
	maxObjective1      = 300
	minGroup           = 2
	maxGroup           = 8
	minWeeks           = 1
	maxWeeks           = 40
	maxSafety          = 2000
	maxReflectionAsk   = 1000
	maxDrivingQuestion = 300
	maxMilestones      = 12
	maxMilestoneTitle  = 160
	maxMilestoneDetail = 1000
	maxProposalTitle   = 200
	maxAim             = 2000
	maxMethod          = 4000
	maxResources       = 2000
	maxMilestoneWork   = 8000
	maxJournal         = 2000
	maxContribution    = 4000
	maxFinalReport     = 20000
	maxGroupName       = 80
	maxResponsibility  = 300
	dateLayout         = "2006-01-02"
)

// MilestoneInput is one milestone as a teacher writes it; DueOn is a date (YYYY-MM-DD) or null.
type MilestoneInput struct {
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	EvidenceKind string  `json:"evidence_kind"`
	DueOn        *string `json:"due_on"`
}

// ProjectInput is a project's brief: its driving question, type, who carries it out, objectives, duration, safety, the
// reflection asked for, whether a proposal comes first, and its milestones.
type ProjectInput struct {
	// DrivingQuestion is the open question the project answers, first of the Project-Based Learning standards (N4b).
	DrivingQuestion  string   `json:"driving_question"`
	Type             string   `json:"type"`
	Grouping         string   `json:"grouping"`
	GroupSize        *int16   `json:"group_size"`
	Objectives       []string `json:"objectives"`
	Weeks            *int16   `json:"weeks"`
	Safety           string   `json:"safety"`
	ReflectionPrompt string   `json:"reflection_prompt"`
	ProposalRequired *bool    `json:"proposal_required"`
	// DefenceQuestion is what every member answers for themselves once the final report is in; "" asks for no defence.
	DefenceQuestion string `json:"defence_question"`
	// FirstQuestion is what every member of a group answers alone before they see the team's work; "" asks nothing.
	FirstQuestion string           `json:"first_question"`
	Milestones    []MilestoneInput `json:"milestones"`
}

// NeedsProposal says whether a team writes a proposal for approval first; it does unless the teacher says otherwise.
func (p ProjectInput) NeedsProposal() bool { return p.ProposalRequired == nil || *p.ProposalRequired }

func checkKind(in ActivityInput) (string, error) {
	switch in.Kind {
	case "", KindIntegration:
		if in.Practical != nil {
			return "", bad("Only a practical has a practical's brief.")
		}
		return KindIntegration, nil
	case KindProject:
		switch {
		case in.Project == nil:
			return "", bad("Give the project's brief.")
		case in.Practical != nil:
			return "", bad("Only a practical has a practical's brief.")
		case len(nonBlank(in.Tasks)) > 0 || len(in.EvidenceKinds) > 0 || in.Minutes != nil:
			return "", bad("A project has milestones, not task steps, evidence kinds or minutes.")
		}
		return KindProject, nil
	case KindPractical:
		if in.Practical == nil || in.Project != nil {
			return "", bad("Give the practical's brief, and no project brief.")
		}
		return KindPractical, nil
	}
	return "", bad("Choose an Activity of Integration, a project or a practical.")
}

func checkProject(p ProjectInput) (ProjectInput, error) {
	p.Objectives = nonBlank(p.Objectives)
	p.Safety, p.ReflectionPrompt = strings.TrimSpace(p.Safety), strings.TrimSpace(p.ReflectionPrompt)
	p.DrivingQuestion, p.DefenceQuestion = strings.TrimSpace(p.DrivingQuestion), strings.TrimSpace(p.DefenceQuestion)
	p.FirstQuestion = strings.TrimSpace(p.FirstQuestion)
	switch {
	case len(p.DrivingQuestion) > maxDrivingQuestion:
		return p, bad("Keep the driving question under %d characters.", maxDrivingQuestion)
	case !slices.Contains(projectTypes, p.Type):
		return p, bad("Choose the kind of project.")
	case p.Grouping != "individual" && p.Grouping != "group":
		return p, bad("Say whether learners work on their own or in groups.")
	case p.Grouping == "group" && (p.GroupSize == nil || *p.GroupSize < minGroup || *p.GroupSize > maxGroup):
		return p, bad("Give the largest group size, from %d to %d.", minGroup, maxGroup)
	case p.Grouping == "individual" && p.GroupSize != nil:
		return p, bad("Only a group project has a group size.")
	case len(p.Objectives) > maxObjectives:
		return p, bad("A project has at most %d objectives.", maxObjectives)
	case p.Weeks != nil && (*p.Weeks < minWeeks || *p.Weeks > maxWeeks):
		return p, bad("Give the duration as %d to %d weeks.", minWeeks, maxWeeks)
	case len(p.Safety) > maxSafety:
		return p, bad("Keep the safety notes under %d characters.", maxSafety)
	case len(p.ReflectionPrompt) > maxReflectionAsk:
		return p, bad("Keep the reflection question under %d characters.", maxReflectionAsk)
	case len(p.DefenceQuestion) > maxDefenceQuestion:
		return p, bad("Keep the defence question under %d characters.", maxDefenceQuestion)
	case len(p.FirstQuestion) > maxFirstQuestion:
		return p, bad("Keep the question to think about first under %d characters.", maxFirstQuestion)
	case p.FirstQuestion != "" && p.Grouping != "group":
		return p, bad("Only a group project has a question to answer before working together.")
	case len(p.Milestones) > maxMilestones:
		return p, bad("A project has at most %d milestones.", maxMilestones)
	}
	for _, o := range p.Objectives {
		if len(o) > maxObjective1 {
			return p, bad("Keep each objective under %d characters.", maxObjective1)
		}
	}
	milestones := make([]MilestoneInput, 0, len(p.Milestones))
	for _, m := range p.Milestones {
		m, err := checkMilestone(m)
		if err != nil {
			return p, err
		}
		milestones = append(milestones, m)
	}
	p.Milestones = milestones
	return p, nil
}

func checkMilestone(m MilestoneInput) (MilestoneInput, error) {
	m.Title, m.Description = strings.TrimSpace(m.Title), strings.TrimSpace(m.Description)
	switch {
	case m.Title == "" || len(m.Title) > maxMilestoneTitle:
		return m, bad("Name each milestone, under %d characters.", maxMilestoneTitle)
	case len(m.Description) > maxMilestoneDetail:
		return m, bad("Keep each milestone's description under %d characters.", maxMilestoneDetail)
	}
	if _, ok := milestoneEvidenceNames[m.EvidenceKind]; !ok {
		return m, bad("Choose the evidence each milestone asks for from the list.")
	}
	if m.DueOn != nil {
		if _, err := time.Parse(dateLayout, *m.DueOn); err != nil {
			return m, bad("Give each milestone's date as a day of the calendar.")
		}
	}
	return m, nil
}

// publishableProject says what a published project still lacks (§29).
func publishableProject(in ActivityInput) error {
	p := in.Project
	switch {
	case in.Scenario == "":
		return bad("Describe the problem the project addresses before publishing.")
	case len(p.Objectives) == 0:
		return bad("Add at least one project objective before publishing.")
	case in.ExpectedOutput == "":
		return bad("Say what the project delivers before publishing.")
	case p.Weeks == nil:
		return bad("Give the project's duration before publishing.")
	case len(p.Milestones) == 0:
		return bad("Add at least one milestone before publishing.")
	case len(in.TopicIDs) == 0:
		return bad("Choose the topics the project draws on before publishing.")
	case len(in.Rubric.Criteria) == 0:
		return bad("Add at least one assessment criterion before publishing.")
	}
	return assessesOutcome(in)
}

// ProposalInput is a team's proposal: their own title, what they aim to do, how, and what they need.
type ProposalInput struct {
	Title     string `json:"title"`
	Aim       string `json:"aim"`
	Method    string `json:"method"`
	Resources string `json:"resources"`
}

// CheckProposal cleans a proposal; sending it for approval needs its aim and method.
func CheckProposal(in ProposalInput, send bool) (ProposalInput, error) {
	in.Title, in.Aim = strings.TrimSpace(in.Title), strings.TrimSpace(in.Aim)
	in.Method, in.Resources = strings.TrimSpace(in.Method), strings.TrimSpace(in.Resources)
	switch {
	case len(in.Title) > maxProposalTitle:
		return in, bad("Keep your project's title under %d characters.", maxProposalTitle)
	case len(in.Aim) > maxAim:
		return in, bad("Keep your aim under %d characters.", maxAim)
	case len(in.Method) > maxMethod:
		return in, bad("Keep your method under %d characters.", maxMethod)
	case len(in.Resources) > maxResources:
		return in, bad("Keep the resources you need under %d characters.", maxResources)
	case send && in.Aim == "":
		return in, bad("Say what your project aims to do before you send it.")
	case send && in.Method == "":
		return in, bad("Say how you will carry out the project before you send it.")
	}
	return in, nil
}

// ReviewInput is a teacher's decision on a proposal, a milestone or a final report, with feedback.
type ReviewInput struct {
	Decision string `json:"decision"`
	Feedback string `json:"feedback"`
}

// reviewDecisions are the decisions each stage takes; the second sends the work back and needs words.
var reviewDecisions = map[string][2]string{
	"proposal":  {"approved", "returned"},
	"milestone": {"accepted", "needs_work"},
	"final":     {"", "returned"},
}

// CheckReview cleans a review: a decision the stage takes, and feedback for work sent back.
func CheckReview(in ReviewInput, stage string) (ReviewInput, error) {
	in.Feedback = strings.TrimSpace(in.Feedback)
	d := reviewDecisions[stage]
	switch {
	case in.Decision == "" || (in.Decision != d[0] && in.Decision != d[1]):
		return in, bad("Choose a decision for this stage.")
	case len(in.Feedback) > maxFeedback:
		return in, bad("Keep the feedback under %d characters.", maxFeedback)
	case in.Decision == d[1] && in.Feedback == "":
		return in, bad("Say what the learners should change.")
	}
	return in, nil
}

// CheckMilestoneWork cleans a team's evidence for a milestone; handing it in needs some.
func CheckMilestoneWork(text string, send bool) (string, error) {
	text = strings.TrimSpace(text)
	switch {
	case len(text) > maxMilestoneWork:
		return text, bad("Keep the milestone's evidence under %d characters.", maxMilestoneWork)
	case send && text == "":
		return text, bad("Add the milestone's evidence before you hand it in.")
	}
	return text, nil
}

// CheckJournal cleans a journal entry.
func CheckJournal(text string) (string, error) {
	text = strings.TrimSpace(text)
	if text == "" || len(text) > maxJournal {
		return text, bad("Write the journal entry, under %d characters.", maxJournal)
	}
	return text, nil
}

// ContributionInput is a member's own record of what they did, and their view of each criterion.
type ContributionInput struct {
	Contribution   string            `json:"contribution"`
	SelfAssessment map[string]string `json:"self_assessment"`
}

// CheckContribution cleans a member's contribution and their view of each of the project's criteria.
func CheckContribution(in ContributionInput, criteria []int64) (ContributionInput, error) {
	in.Contribution = strings.TrimSpace(in.Contribution)
	if len(in.Contribution) > maxContribution {
		return in, bad("Keep your contribution under %d characters.", maxContribution)
	}
	work, err := CheckAttempt(AttemptInput{SelfAssessment: in.SelfAssessment}, nil, criteria)
	if err != nil {
		return in, err
	}
	in.SelfAssessment = work.SelfAssessment
	return in, nil
}

// CheckFinalReport cleans a team's final report.
func CheckFinalReport(text string) (string, error) {
	text = strings.TrimSpace(text)
	if len(text) > maxFinalReport {
		return text, bad("Keep the final report under %d characters.", maxFinalReport)
	}
	return text, nil
}

// ReadyForFinal says what stops a team handing in its final report: the report itself, and every milestone handed
// in, with none waiting for changes the teacher asked for.
func ReadyForFinal(report string, milestones []string) error {
	if strings.TrimSpace(report) == "" {
		return bad("Write your final report before you hand it in.")
	}
	for _, status := range milestones {
		switch status {
		case "needs_work":
			return bad("Hand in again the milestones your teacher asked you to improve first.")
		case "submitted", "accepted":
		default:
			return bad("Hand in every milestone before the final report.")
		}
	}
	return nil
}

// MemberInput is a learner a teacher puts in a group, with their responsibility.
type MemberInput struct {
	LearnerID      int64  `json:"learner_id"`
	Responsibility string `json:"responsibility"`
}

// GroupInput is a group a teacher forms for a group project.
type GroupInput struct {
	Name    string        `json:"name"`
	Members []MemberInput `json:"members"`
}

// CheckGroup cleans a group: one to size members, each once.
func CheckGroup(in GroupInput, size int16) (GroupInput, error) {
	in.Name = strings.TrimSpace(in.Name)
	switch {
	case len(in.Name) > maxGroupName:
		return in, bad("Keep the group's name under %d characters.", maxGroupName)
	case len(in.Members) == 0:
		return in, bad("Put at least one learner in the group.")
	case len(in.Members) > int(size):
		return in, bad("A group for this project has at most %d learners.", size)
	}
	seen := make([]int64, 0, len(in.Members))
	members := make([]MemberInput, 0, len(in.Members))
	for _, m := range in.Members {
		m.Responsibility = strings.TrimSpace(m.Responsibility)
		switch {
		case m.LearnerID <= 0:
			return in, bad("Choose each learner from the list.")
		case slices.Contains(seen, m.LearnerID):
			return in, bad("A learner is in the group once.")
		case len(m.Responsibility) > maxResponsibility:
			return in, bad("Keep each responsibility under %d characters.", maxResponsibility)
		}
		seen = append(seen, m.LearnerID)
		members = append(members, m)
	}
	in.Members = members
	return in, nil
}
