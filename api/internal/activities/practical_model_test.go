package activities

import (
	"strings"
	"testing"
)

// boilingPractical is a supervised practical ready to publish.
func boilingPractical() ActivityInput {
	return ActivityInput{
		Kind: KindPractical, Title: "Boiling water with and without a lid", ClassLevelID: 9, SubjectID: 7,
		Practical: &PracticalInput{Objectives: []string{" Measure boiling time ", ""}, Safety: " Hold pans with a cloth. "},
		Tasks:     []string{"Heat the first pan", "Heat the second pan with a lid"}, Materials: "Two pans, a stove",
		EvidenceKinds: []string{"observations", "data_calculations", "analysis", "conclusion"},
		TopicIDs:      []int64{11}, CompetencyIDs: []int64{41},
		Rubric:  RubricInput{Criteria: []CriterionInput{criterion("Records the readings")}},
		Publish: true,
	}
}

func TestCheckActivityKeepsAPublishablePractical(t *testing.T) {
	in, err := CheckActivity(boilingPractical())
	if err != nil {
		t.Fatalf("CheckActivity: %v", err)
	}
	p := in.Practical
	if p.Supervision != SupervisionSupervised || len(p.Objectives) != 1 || p.Objectives[0] != "Measure boiling time" || p.Safety != "Hold pans with a cloth." {
		t.Fatalf("the brief = %+v", p)
	}
}

func TestCheckActivityRefusesAnUnfinishedPractical(t *testing.T) {
	cases := []struct {
		name   string
		change func(*ActivityInput)
		want   string
	}{
		{"no brief", func(in *ActivityInput) { in.Practical = nil }, "brief"},
		{"a project's brief too", func(in *ActivityInput) { in.Project = &ProjectInput{} }, "brief"},
		{"no objective", func(in *ActivityInput) { in.Practical.Objectives = nil }, "objective"},
		{"no materials", func(in *ActivityInput) { in.Materials = "" }, "materials"},
		{"no safety", func(in *ActivityInput) { in.Practical.Safety = " " }, "safety"},
		{"no procedure", func(in *ActivityInput) { in.Tasks = nil }, "procedure"},
		{"no evidence", func(in *ActivityInput) { in.EvidenceKinds = nil }, "record"},
		{"an integration's evidence", func(in *ActivityInput) { in.EvidenceKinds = []string{"recommended_solution"} }, "analysis"},
		{"an unknown supervision", func(in *ActivityInput) { in.Practical.Supervision = "remote" }, "watch"},
		{"nine objectives", func(in *ActivityInput) { in.Practical.Objectives = strings.Split("a b c d e f g h i", " ") }, "objectives"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := boilingPractical()
			c.change(&in)
			if msg := badMessage(t, refusal(CheckActivity(in))); !strings.Contains(msg, c.want) {
				t.Errorf("message %q lacks %q", msg, c.want)
			}
		})
	}
}

func TestADraftPracticalNeedsOnlyItsBrief(t *testing.T) {
	in := boilingPractical()
	in.Publish, in.Tasks, in.Materials, in.Practical.Safety = false, nil, "", ""
	if _, err := CheckActivity(in); err != nil {
		t.Fatalf("a draft practical: %v", err)
	}
	water := waterActivity()
	water.Practical = &PracticalInput{}
	if msg := badMessage(t, refusal(CheckActivity(water))); !strings.Contains(msg, "practical") {
		t.Errorf("an Activity of Integration with a practical's brief: %q", msg)
	}
}

func TestCheckVerification(t *testing.T) {
	seen := &VerificationInput{Method: "in_person", Note: "  Watched both pans. "}
	cases := []struct {
		name                 string
		v                    *VerificationInput
		kind, outcome        string
		supervised, recorded bool
		want                 string // "" when allowed
	}{
		{"a supervised practical seen in person", seen, KindPractical, "assessed", true, false, ""},
		{"a supervised practical verified before", nil, KindPractical, "assessed", true, true, ""},
		{"returned without verification", nil, KindPractical, "returned", true, false, ""},
		{"an independent practical", nil, KindPractical, "assessed", false, false, ""},
		{"nobody saw it", nil, KindPractical, "assessed", true, false, "how you saw"},
		{"from a video", &VerificationInput{Method: "video"}, KindPractical, "assessed", true, false, "video"},
		{"an Activity of Integration", seen, KindIntegration, "assessed", false, false, "Only a practical"},
		{"a long note", &VerificationInput{Method: "live_lesson", Note: strings.Repeat("x", maxVerificationNote+1)}, KindPractical, "assessed", true, false, "note"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			v, err := CheckVerification(c.v, c.kind, c.supervised, c.recorded, c.outcome)
			if c.want == "" {
				if err != nil {
					t.Fatalf("refused: %v", err)
				}
				if c.v == seen && v.Note != "Watched both pans." {
					t.Errorf("note = %q", v.Note)
				}
				return
			}
			if msg := badMessage(t, err); !strings.Contains(msg, c.want) {
				t.Errorf("message %q lacks %q", msg, c.want)
			}
		})
	}
}
