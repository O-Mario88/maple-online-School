package activities

import (
	"strings"
	"testing"
)

// gardenProject is a group project ready to publish.
func gardenProject() ActivityInput {
	size := int16(4)
	weeks := int16(6)
	due := "2027-03-12"
	return ActivityInput{
		Kind: "project", Title: " Growing a Greener School ", ClassLevelID: 9, SubjectID: 7,
		Scenario:       "Our school compound has bare ground that erodes in the rains.",
		ExpectedOutput: "A planted garden bed and a final report with growth records.",
		TopicIDs:       []int64{11}, CompetencyIDs: []int64{41},
		Rubric: RubricInput{Criteria: []CriterionInput{criterion("Planning"), criterion("Data and findings")}},
		Project: &ProjectInput{
			Type: "environmental", Grouping: "group", GroupSize: &size, Weeks: &weeks,
			DrivingQuestion: " How can we stop our compound washing away in the rains? ",
			Objectives:      []string{" Choose plants suited to our soil ", "", "Record growth for four weeks"},
			Safety:          "Wear gloves when handling manure.",
			Milestones: []MilestoneInput{
				{Title: " Research suitable plants ", EvidenceKind: "research_notes"},
				{Title: "Growth records", EvidenceKind: "observation_records", DueOn: &due},
			},
		},
		Publish: true,
	}
}

func TestCheckActivityKeepsAPublishableProject(t *testing.T) {
	got, err := CheckActivity(gardenProject())
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	p := got.Project
	if len(p.Objectives) != 2 || p.Objectives[0] != "Choose plants suited to our soil" {
		t.Errorf("objectives should be trimmed without blanks: %q", p.Objectives)
	}
	if p.Milestones[0].Title != "Research suitable plants" {
		t.Errorf("milestone title %q", p.Milestones[0].Title)
	}
	if !p.NeedsProposal() {
		t.Error("a project asks for a proposal unless the teacher says otherwise")
	}
	if p.DrivingQuestion != "How can we stop our compound washing away in the rains?" {
		t.Errorf("driving question should be trimmed: %q", p.DrivingQuestion)
	}
}

// The Project-Based Learning standards (docs/curriculum-ncdc.md section 10, N4b) advise a teacher; a project without a
// driving question still publishes.
func TestAProjectPublishesWithoutADrivingQuestion(t *testing.T) {
	in := gardenProject()
	in.Project.DrivingQuestion = "  "
	got, err := CheckActivity(in)
	if err != nil || got.Project.DrivingQuestion != "" {
		t.Fatalf("driving question %q, err %v", got.Project.DrivingQuestion, err)
	}
}

func TestCheckActivityDefaultsToAnActivityOfIntegration(t *testing.T) {
	got, err := CheckActivity(waterActivity())
	if err != nil || got.Kind != "integration" || got.Project != nil {
		t.Fatalf("kind %q, project %v, err %v", got.Kind, got.Project, err)
	}
}

func TestCheckActivityRefusesAProjectThatIsNotRight(t *testing.T) {
	cases := map[string]func(*ActivityInput){
		"unknown kind":                func(in *ActivityInput) { in.Kind = "quiz" },
		"no brief":                    func(in *ActivityInput) { in.Project = nil },
		"no project type":             func(in *ActivityInput) { in.Project.Type = "" },
		"unknown grouping":            func(in *ActivityInput) { in.Project.Grouping = "pairs" },
		"group without a size":        func(in *ActivityInput) { in.Project.GroupSize = nil },
		"individual with a size":      func(in *ActivityInput) { in.Project.Grouping = "individual" },
		"group of nine":               func(in *ActivityInput) { n := int16(9); in.Project.GroupSize = &n },
		"too many weeks":              func(in *ActivityInput) { n := int16(41); in.Project.Weeks = &n },
		"task steps":                  func(in *ActivityInput) { in.Tasks = []string{"Plant"} },
		"evidence kinds":              func(in *ActivityInput) { in.EvidenceKinds = []string{"written_report"} },
		"minutes":                     func(in *ActivityInput) { n := int32(40); in.Minutes = &n },
		"untitled milestone":          func(in *ActivityInput) { in.Project.Milestones[0].Title = " " },
		"unknown milestone evidence":  func(in *ActivityInput) { in.Project.Milestones[0].EvidenceKind = "photo" },
		"bad milestone date":          func(in *ActivityInput) { d := "12/03/2027"; in.Project.Milestones[1].DueOn = &d },
		"thirteen milestones":         func(in *ActivityInput) { in.Project.Milestones = make([]MilestoneInput, 13) },
		"long driving question":       func(in *ActivityInput) { in.Project.DrivingQuestion = strings.Repeat("why ", 76) },
		"publish without a problem":   func(in *ActivityInput) { in.Scenario = "" },
		"publish without objectives":  func(in *ActivityInput) { in.Project.Objectives = nil },
		"publish without deliverable": func(in *ActivityInput) { in.ExpectedOutput = "" },
		"publish without duration":    func(in *ActivityInput) { in.Project.Weeks = nil },
		"publish without milestones":  func(in *ActivityInput) { in.Project.Milestones = nil },
		"publish without a topic":     func(in *ActivityInput) { in.TopicIDs, in.CompetencyIDs = nil, nil },
	}
	for name, change := range cases {
		in := gardenProject()
		change(&in)
		if _, err := CheckActivity(in); err == nil {
			t.Errorf("%s: should be refused", name)
		} else {
			badMessage(t, err)
		}
	}
}

func TestCheckActivityLetsAProjectDraftBeIncomplete(t *testing.T) {
	draft := ActivityInput{Kind: "project", Title: "Garden", ClassLevelID: 9, SubjectID: 7,
		Project: &ProjectInput{Type: "environmental", Grouping: "individual"}}
	if _, err := CheckActivity(draft); err != nil {
		t.Fatalf("a draft needs only its title, class, subject and kind of project: %v", err)
	}
}

func TestCheckProposal(t *testing.T) {
	got, err := CheckProposal(ProposalInput{Title: " Beans ", Aim: " Grow beans ", Method: "Plant and measure"}, true)
	if err != nil || got.Title != "Beans" || got.Aim != "Grow beans" {
		t.Fatalf("got %+v, %v", got, err)
	}
	if _, err := CheckProposal(ProposalInput{Title: "Beans"}, false); err != nil {
		t.Errorf("a saved proposal may be unfinished: %v", err)
	}
	msg := badMessage(t, refusalOf(CheckProposal(ProposalInput{Aim: "Grow beans"}, true)))
	if !strings.Contains(msg, "how") {
		t.Errorf("sending a proposal needs its method: %q", msg)
	}
	if _, err := CheckProposal(ProposalInput{Aim: strings.Repeat("a", 2001)}, false); err == nil {
		t.Error("an aim over 2000 characters should be refused")
	}
}

func TestCheckReviews(t *testing.T) {
	if _, err := CheckReview(ReviewInput{Decision: "approved"}, "proposal"); err != nil {
		t.Errorf("approving needs no words: %v", err)
	}
	for _, c := range []struct {
		in    ReviewInput
		stage string
	}{
		{ReviewInput{Decision: "returned"}, "proposal"},
		{ReviewInput{Decision: "needs_work", Feedback: "  "}, "milestone"},
		{ReviewInput{Decision: "accepted"}, "proposal"},
		{ReviewInput{Decision: "approved"}, "milestone"},
		{ReviewInput{Decision: "returned"}, "final"},
	} {
		if _, err := CheckReview(c.in, c.stage); err == nil {
			t.Errorf("%s %+v should be refused", c.stage, c.in)
		}
	}
	got, err := CheckReview(ReviewInput{Decision: "returned", Feedback: " Add your data table. "}, "final")
	if err != nil || got.Feedback != "Add your data table." {
		t.Errorf("got %+v, %v", got, err)
	}
}

func TestCheckGroup(t *testing.T) {
	got, err := CheckGroup(GroupInput{Name: " Team Beans ", Members: []MemberInput{{LearnerID: 5, Responsibility: " Records "}, {LearnerID: 6}}}, 4)
	if err != nil || got.Name != "Team Beans" || got.Members[0].Responsibility != "Records" {
		t.Fatalf("got %+v, %v", got, err)
	}
	for name, in := range map[string]GroupInput{
		"no members":      {Name: "A"},
		"too many":        {Members: []MemberInput{{LearnerID: 1}, {LearnerID: 2}, {LearnerID: 3}, {LearnerID: 4}, {LearnerID: 5}}},
		"a learner twice": {Members: []MemberInput{{LearnerID: 1}, {LearnerID: 1}}},
		"no learner":      {Members: []MemberInput{{LearnerID: 0}}},
	} {
		if _, err := CheckGroup(in, 4); err == nil {
			t.Errorf("%s: should be refused", name)
		}
	}
}

func TestReadyForFinal(t *testing.T) {
	if err := ReadyForFinal(" ", []string{"accepted"}); err == nil {
		t.Error("the final report can't be empty")
	}
	if err := ReadyForFinal("Report", []string{"accepted", "in_progress"}); err == nil {
		t.Error("every milestone must be handed in first")
	}
	if err := ReadyForFinal("Report", []string{"accepted", "needs_work"}); err == nil {
		t.Error("a milestone needing work must be handed in again first")
	}
	if err := ReadyForFinal("Report", []string{"accepted", "submitted"}); err != nil {
		t.Errorf("handed-in milestones are enough: %v", err)
	}
}

func refusalOf[T any](_ T, err error) error { return err }
