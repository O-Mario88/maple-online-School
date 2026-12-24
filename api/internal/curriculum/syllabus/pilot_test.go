package syllabus

import (
	"slices"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
)

// Senior One Business Arithmetic carries the pilot's task of the critical thinking and independent learning brief
// (docs/learning-framework.md): six criteria marked out of 20, the last of them for a second part the learner meets
// only after handing in their first answer, with the key to both parts in notes a learner never receives.
func TestSeniorOneBusinessArithmeticCarriesThePilotsTask(t *testing.T) {
	f, err := Load("data/ug-lower-secondary/s1/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	topic := f.Topics[12]
	if topic.Code != "s1-math-13" || topic.Name != "Business Arithmetic" || topic.Term != 3 {
		t.Fatalf("topic 13 = %s %s, term %d", topic.Code, topic.Name, topic.Term)
	}
	aoi, err := activities.CheckActivity(integrationInput(1, 1, topic, &placeholders{}))
	if err != nil {
		t.Fatal(err)
	}
	marks := []int16{3, 3, 6, 4, 2, 2}
	if len(aoi.Rubric.Criteria) != len(marks) {
		t.Fatalf("%d criteria, want %d", len(aoi.Rubric.Criteria), len(marks))
	}
	total := 0
	for i, c := range aoi.Rubric.Criteria {
		if c.MaxMarks == nil || *c.MaxMarks != marks[i] || c.SecondPart != (i == len(marks)-1) {
			t.Errorf("criterion %d %q: marks %v, second part %t", i+1, c.Name, c.MaxMarks, c.SecondPart)
			continue
		}
		total += int(*c.MaxMarks)
	}
	if total != 20 {
		t.Errorf("the criteria total %d marks, want 20", total)
	}
	if aoi.SecondPart == nil || !strings.Contains(aoi.SecondPart.Prompt, "15,000") || !strings.Contains(aoi.SecondPart.TeacherNotes, "13.04%") {
		t.Fatalf("the second part = %+v", aoi.SecondPart)
	}
	// The key stays with the teacher: nothing a learner is shown first gives a result of either part.
	shown := strings.Join(append([]string{aoi.Scenario, aoi.SupportingInfo, aoi.ExpectedOutput}, aoi.Tasks...), " ")
	for _, result := range []string{"17.65", "18.18", "13.04", "60,000", "340,000", "330,000", "15,000"} {
		if strings.Contains(shown, result) {
			t.Errorf("the task as a learner first reads it gives away %s", result)
		}
	}
}

// Business Arithmetic also carries the pilot's independent transfer task: the same two outcomes in a new setting,
// as a follow-up task no learner finds in their lists, with its key in the teacher's notes.
func TestSeniorOneBusinessArithmeticCarriesAnIndependentTransferTask(t *testing.T) {
	f, err := Load("data/ug-lower-secondary/s1/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	topic := f.Topics[12]
	if topic.Transfer == nil {
		t.Fatal("Business Arithmetic has no transfer task")
	}
	if transferCode(topic) != "s1-math-13-transfer" {
		t.Errorf("its code = %s", transferCode(topic))
	}
	task, err := activities.CheckActivity(transferInput(1, 1, topic, &placeholders{}))
	if err != nil {
		t.Fatal(err)
	}
	if task.FollowUpOnly == nil || !*task.FollowUpOnly || !task.Publish || task.Kind != activities.KindIntegration {
		t.Errorf("the transfer task is a published follow-up task: follow-up %v, publish %t, kind %s", task.FollowUpOnly, task.Publish, task.Kind)
	}
	// It can follow Maize or beans?: both assess profit with every expense and profit as a percentage.
	assessed := map[string]bool{}
	for _, c := range topic.Transfer.Criteria {
		assessed[c.Outcome] = true
	}
	if !assessed["s1-math-13-a"] || !assessed["s1-math-13-b"] {
		t.Errorf("the transfer task's criteria assess %v, want outcomes a and b", assessed)
	}
	// A new setting, with no result given away and nothing that says how to go about it.
	shown := strings.ToLower(strings.Join(append([]string{task.Title, task.Scenario, task.SupportingInfo, task.ExpectedOutput}, task.Tasks...), " "))
	for _, word := range []string{"maize", "beans", "bags", "60%", "53.85", "45.45", "90,000", "84,000", "56,000", "50,000", "100 programmes", "break"} {
		if strings.Contains(shown, word) {
			t.Errorf("the transfer task as a learner reads it has %q", word)
		}
	}
	for _, result := range []string{"60%", "53.85%", "45.45%", "100 programmes"} {
		if !strings.Contains(task.TeacherNotes, result) {
			t.Errorf("the teacher's notes lack %s", result)
		}
	}
}

// A transfer task must be able to follow its topic's Activity of Integration, so it assesses an outcome that
// activity assesses.
func TestATransferTaskAssessesAnOutcomeItsActivityOfIntegrationAssesses(t *testing.T) {
	f, err := Load("data/ug-lower-secondary/s1/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	moved := *f.Topics[12].Transfer
	moved.Outcomes = []string{"s1-math-13-c"}
	moved.Criteria = slices.Clone(moved.Criteria)
	for i := range moved.Criteria {
		if moved.Criteria[i].Outcome != "" {
			moved.Criteria[i].Outcome = "s1-math-13-c"
		}
	}
	f.Topics = slices.Clone(f.Topics)
	f.Topics[12].Transfer = &moved
	if err := f.Validate(); err == nil || !strings.Contains(err.Error(), "topic s1-math-13: transfer task: assesses no outcome its Activity of Integration assesses") {
		t.Errorf("Validate() = %v", err)
	}
}
