package activities

import (
	"errors"
	"strings"
	"testing"
)

func criterion(name string) CriterionInput {
	outcome := int64(41)
	return CriterionInput{Name: name, CompetencyID: &outcome, Evidence: "The written report", Descriptors: Descriptors{
		FurtherPractice: "Names one cause of wastage", Developing: "Names several causes", Demonstrating: "Explains causes with measurements",
	}}
}

// waterActivity is the reference's illustrative activity, ready to publish.
func waterActivity() ActivityInput {
	return ActivityInput{
		Title: "  Solving Our School's Water Problem ", Framing: "Community-based problem-solving activity",
		ClassLevelID: 9, SubjectID: 7,
		Scenario:      "Your school experiences water shortages during the dry season.",
		Tasks:         []string{"Identify the causes of water wastage.", " ", "Collect and analyse relevant information."},
		EvidenceKinds: []string{"written_report", "data_calculations", "written_report"},
		TopicIDs:      []int64{11}, CompetencyIDs: []int64{41}, ElementIDs: []int64{3, 3},
		Rubric:  RubricInput{Criteria: []CriterionInput{criterion("Problem identification"), criterion("Analysis")}},
		Publish: true,
	}
}

func badMessage(t *testing.T, err error) string {
	t.Helper()
	var bad ErrBad
	if !errors.As(err, &bad) {
		t.Fatalf("want a refusal, got %v", err)
	}
	return bad.Msg
}

func refusal(_ ActivityInput, err error) error { return err }

func TestCheckActivityCleansAndKeepsAPublishableActivity(t *testing.T) {
	got, err := CheckActivity(waterActivity())
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	if got.Title != "Solving Our School's Water Problem" {
		t.Errorf("title %q", got.Title)
	}
	if len(got.Tasks) != 2 || len(got.EvidenceKinds) != 2 || len(got.ElementIDs) != 1 {
		t.Errorf("blank steps and repeats should go: %+v", got)
	}
	if got.Rubric.Title != "Solving Our School's Water Problem" {
		t.Errorf("the rubric takes the activity's title, got %q", got.Rubric.Title)
	}
	if !got.Revision() {
		t.Error("learners may improve and resubmit unless the teacher says otherwise")
	}
}

func TestCheckActivityLetsADraftBeIncomplete(t *testing.T) {
	draft := ActivityInput{Title: "Water", ClassLevelID: 9, SubjectID: 7}
	if _, err := CheckActivity(draft); err != nil {
		t.Fatalf("a draft needs only its title, class and subject: %v", err)
	}
	draft.Title = " "
	if msg := badMessage(t, refusal(CheckActivity(draft))); !strings.Contains(msg, "title") {
		t.Errorf("message %q", msg)
	}
}

// Acceptance audit A38: an activity with no outcome was published, and full marks on it counted towards nothing.
func TestPublishedWorkAssessesALearningOutcome(t *testing.T) {
	kinds := map[string]func() ActivityInput{"activity": waterActivity, "practical": boilingPractical, "project": gardenProject}
	for kind, ready := range kinds {
		none := ready()
		none.CompetencyIDs = nil
		for i := range none.Rubric.Criteria {
			none.Rubric.Criteria[i].CompetencyID = nil
		}
		if msg := badMessage(t, refusal(CheckActivity(none))); !strings.Contains(msg, "learning outcome") {
			t.Errorf("%s with no outcome: %q", kind, msg)
		}

		untied := ready()
		for i := range untied.Rubric.Criteria {
			untied.Rubric.Criteria[i].CompetencyID = nil
		}
		if msg := badMessage(t, refusal(CheckActivity(untied))); !strings.Contains(msg, untied.Rubric.Criteria[0].Name) {
			t.Errorf("%s whose criteria assess none of its outcomes: %q, want the criterion named", kind, msg)
		}
		untied.Publish = false
		if _, err := CheckActivity(untied); err != nil {
			t.Errorf("%s kept as a draft: %v", kind, err)
		}
	}

	// A criterion may still score something no outcome covers, beside one that does.
	mixed := waterActivity()
	mixed.Rubric.Criteria[1].CompetencyID = nil
	if _, err := CheckActivity(mixed); err != nil {
		t.Errorf("one criterion assesses an outcome: %v", err)
	}
}

func TestCheckActivityRefusesToPublishWithoutItsParts(t *testing.T) {
	cases := map[string]func(*ActivityInput){
		"situation": func(a *ActivityInput) { a.Scenario = "" },
		"step":      func(a *ActivityInput) { a.Tasks = []string{" "} },
		"evidence":  func(a *ActivityInput) { a.EvidenceKinds = nil },
		"topic": func(a *ActivityInput) {
			a.TopicIDs, a.CompetencyIDs = nil, nil
			a.Rubric.Criteria[0].CompetencyID, a.Rubric.Criteria[1].CompetencyID = nil, nil
		},
		"criterion": func(a *ActivityInput) { a.Rubric.Criteria = nil },
	}
	for want, change := range cases {
		a := waterActivity()
		change(&a)
		if msg := badMessage(t, refusal(CheckActivity(a))); !strings.Contains(strings.ToLower(msg), want) {
			t.Errorf("%s: message %q", want, msg)
		}
	}
}

func TestCheckActivityRefusesWhatTheCurriculumCannotHold(t *testing.T) {
	cases := map[string]func(*ActivityInput){
		"unknown evidence":          func(a *ActivityInput) { a.EvidenceKinds = []string{"video"} },
		"outcome without topic":     func(a *ActivityInput) { a.TopicIDs = nil },
		"criterion outcome not set": func(a *ActivityInput) { id := int64(99); a.Rubric.Criteria[0].CompetencyID = &id },
		"descriptor missing":        func(a *ActivityInput) { a.Rubric.Criteria[1].Descriptors.Developing = "" },
		"marks too high":            func(a *ActivityInput) { m := int16(101); a.Rubric.Criteria[0].MaxMarks = &m },
		"too short":                 func(a *ActivityInput) { m := int32(5); a.Minutes = &m },
		"too many steps":            func(a *ActivityInput) { a.Tasks = filled(11) },
	}
	for name, change := range cases {
		a := waterActivity()
		change(&a)
		if _, err := CheckActivity(a); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func filled(n int) []string {
	s := make([]string, n)
	for i := range s {
		s[i] = "Step"
	}
	return s
}

func TestCheckAttemptKeepsOnlyTheActivitysEvidenceAndCriteria(t *testing.T) {
	kinds := []string{"written_report", "data_calculations"}
	criteria := []int64{5, 6}
	in := AttemptInput{
		Plan:           " Measure the taps ",
		Evidence:       map[string]EvidenceEntry{"written_report": {Text: " Report "}, "data_calculations": {Text: "  "}},
		SelfAssessment: map[string]string{"5": "developing"},
	}
	got, err := CheckAttempt(in, kinds, criteria)
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	if got.Plan != "Measure the taps" || got.Evidence["written_report"].Text != "Report" {
		t.Errorf("not trimmed: %+v", got)
	}
	if _, ok := got.Evidence["data_calculations"]; ok {
		t.Error("empty evidence should be dropped")
	}
	for name, bad := range map[string]AttemptInput{
		"other evidence":  {Evidence: map[string]EvidenceEntry{"observations": {Text: "x"}}},
		"other criterion": {SelfAssessment: map[string]string{"7": "developing"}},
		"other level":     {SelfAssessment: map[string]string{"5": "excellent"}},
	} {
		if _, err := CheckAttempt(bad, kinds, criteria); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestReadyToSubmitNeedsEveryExpectedKindOfEvidence(t *testing.T) {
	kinds := []string{"written_report", "data_calculations"}
	work := AttemptInput{Evidence: map[string]EvidenceEntry{"written_report": {Text: "Report"}}}
	if msg := badMessage(t, ReadyToSubmit(work, kinds)); !strings.Contains(msg, "data and calculations") {
		t.Errorf("message %q", msg)
	}
	work.Evidence["data_calculations"] = EvidenceEntry{Text: "40 litres a day"}
	if err := ReadyToSubmit(work, kinds); err != nil {
		t.Errorf("refused complete work: %v", err)
	}
}

func TestCheckAssessmentNeedsALevelForEveryCriterion(t *testing.T) {
	five := int16(5)
	rubric := []RubricCriterion{{ID: 1, MaxMarks: &five}, {ID: 2}}
	good := AssessmentInput{Outcome: "assessed", Feedback: " Well measured. ", Criteria: []CriterionResult{
		{CriterionID: 1, Level: "demonstrating", Marks: ptr(int16(4))}, {CriterionID: 2, Level: "developing", Comment: " Compare costs "},
	}}
	got, err := CheckAssessment(good, rubric, true, false)
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	if got.Feedback != "Well measured." || got.Criteria[1].Comment != "Compare costs" {
		t.Errorf("not trimmed: %+v", got)
	}
	cases := map[string]func(*AssessmentInput){
		"missing criterion": func(a *AssessmentInput) { a.Criteria = a.Criteria[:1] },
		"repeated":          func(a *AssessmentInput) { a.Criteria[1].CriterionID = 1 },
		"other level":       func(a *AssessmentInput) { a.Criteria[0].Level = "excellent" },
		"marks above":       func(a *AssessmentInput) { a.Criteria[0].Marks = ptr(int16(6)) },
		"marks without":     func(a *AssessmentInput) { a.Criteria[1].Marks = ptr(int16(1)) },
		"outcome":           func(a *AssessmentInput) { a.Outcome = "passed" },
		"return no words":   func(a *AssessmentInput) { a.Outcome = "returned"; a.Feedback = " " },
	}
	for name, change := range cases {
		a := good
		a.Criteria = append([]CriterionResult(nil), good.Criteria...)
		change(&a)
		if _, err := CheckAssessment(a, rubric, true, false); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	returned := good
	returned.Outcome = "returned"
	if _, err := CheckAssessment(returned, rubric, false, false); err == nil {
		t.Error("returned work the activity does not let learners resubmit")
	}
}

func ptr[T any](v T) *T { return &v }

func TestCheckGuidance(t *testing.T) {
	long := strings.Repeat("a", maxPrompt+1)
	cases := []struct {
		name string
		in   GuidanceInput
		ok   bool
	}{
		{"guided with prompts", GuidanceInput{Mode: ModeGuided, Prompts: map[string]string{"plan": " Compare the two. "}, PlaybookAllowed: true}, true},
		{"guided without prompts", GuidanceInput{Mode: ModeGuided}, true},
		{"independent with notes", GuidanceInput{Mode: ModeIndependent, PlaybookAllowed: true}, true},
		{"exam", GuidanceInput{Mode: ModeExam}, true},
		{"blank prompts are no prompts", GuidanceInput{Mode: ModeExam, Prompts: map[string]string{"solve": "  "}}, true},
		{"no mode", GuidanceInput{}, false},
		{"unknown mode", GuidanceInput{Mode: "open book"}, false},
		{"a prompt for no step", GuidanceInput{Mode: ModeGuided, Prompts: map[string]string{"check": "Check it."}}, false},
		{"a prompt too long", GuidanceInput{Mode: ModeGuided, Prompts: map[string]string{"plan": long}}, false},
		{"prompts on independent work", GuidanceInput{Mode: ModeIndependent, Prompts: map[string]string{"plan": "Compare."}}, false},
		{"notes in an exam", GuidanceInput{Mode: ModeExam, PlaybookAllowed: true}, false},
	}
	for _, c := range cases {
		out, err := CheckGuidance(c.in)
		if (err == nil) != c.ok {
			t.Errorf("%s: err = %v, want ok %v", c.name, err, c.ok)
		}
		if c.name == "guided with prompts" && out.Prompts["plan"] != "Compare the two." {
			t.Errorf("%s: prompt = %q, want it trimmed", c.name, out.Prompts["plan"])
		}
	}
}
