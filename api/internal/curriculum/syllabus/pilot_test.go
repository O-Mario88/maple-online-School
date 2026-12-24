package syllabus

import (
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
