package main

import (
	"encoding/json"
	"slices"
	"testing"
)

// A cut of the teacher's marking sample as the app exports it.
const markingExport = `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [
  {"id": "learner-8", "name": "Amina Nakato", "face": {"$asset": "assets/images/mock/act-face-amina.jpg"}, "status": "awaiting", "score": null, "submitted": "2026-12-24"},
  {"id": "learner-1", "name": "Daniel Okello", "face": {"$asset": "assets/images/mock/role-daniel.png"}, "status": "assessed", "score": 16, "submitted": "2026-12-24"},
  {"id": "learner-7", "name": "David Mugisha", "face": null, "status": "missing", "score": null, "submitted": ""},
  {"id": "learner-4", "name": "Grace Nakato", "face": {"$asset": "assets/images/mock/th-grace.jpg"}, "status": "follow_up", "score": 11, "submitted": "2026-12-24"},
  {"id": "learner-3", "name": "Joshua Kato", "face": null, "status": "ai_ready", "score": null, "submitted": "2026-12-24"},
  {"id": "learner-5", "name": "Samuel Ouma", "face": null, "status": "resubmitted", "score": null, "submitted": "2026-12-26"}],
  "today": "2026-12-25",
  "submission": {"working": {"lines": [{"id": "percentage-profit", "label": "calculation", "text": "60,000 ÷ 390,000 × 100 = 15.38%", "comments": ["Use total cost, not sales, as the denominator."]}]}},
  "followUps": [{"id": "f1", "title": "Percentage profit practice", "kind": "Exercise", "due": "2026-12-29", "status": "scheduled"}],
  "followUpsDone": [
    {"id": "f0", "title": "Percentage profit video", "kind": "Video lesson", "due": "2026-12-26", "status": "completed"},
    {"id": "f1", "title": "Percentage profit practice", "kind": "Exercise", "due": "2026-12-29", "status": "completed"},
    {"id": "f2", "title": "Study Squad discussion", "kind": "Study Squad", "due": "2026-12-28", "status": "completed"},
    {"id": "f3", "title": "Independent assessment", "kind": "Independent reassessment", "due": "2026-12-30", "status": "assessed"},
    {"id": "f4", "title": "Retention review", "kind": "Retention assessment", "due": "2027-01-13", "status": "upcoming"}],
  "followUpPlan": {
    "gap": {"subtopic": "Percentage profit", "competency": "Developing", "difficulty": "Incorrect percentage profit denominator", "intervention": "Targeted revision and independent practice"},
    "resources": [
      {"id": "r1", "title": "Understanding Percentage Profit", "kind": "Video lesson", "minutes": 8, "why": "Revises the correct denominator"},
      {"id": "r2", "title": "Business Arithmetic, pages 42–47", "kind": "Book or textbook", "minutes": 15, "why": "Explains expenditure"},
      {"id": "r3", "title": "Profit and Loss Exercise", "kind": "Exercise", "minutes": 10, "why": "Practises calculations"},
      {"id": "r4", "title": "Business Arithmetic Study Squad", "kind": "Study Squad", "minutes": 30, "why": "Develops mathematical explanations"},
      {"id": "r5", "title": "Comparing Printing Suppliers", "kind": "Independent reassessment", "minutes": 15, "why": "Tests independent application"}],
    "schedule": {"start": "2026-12-26", "deadline": "2026-12-29", "reassessment": "2026-12-30", "retention": "2027-01-13"},
    "criteria": ["Correctly calculate total expenditure.", "Use the appropriate denominator."],
    "toLearner": "Review the percentage profit lesson.",
    "toParent": "Please encourage Daniel to explain how transport costs affect profit. Ask him to demonstrate his method."}}}`

func markingFixture(t *testing.T, export string) (markingSample, error) {
	t.Helper()
	return markingSampleFromExport(pagesExport{Pages: map[string]json.RawMessage{"teacher": json.RawMessage(export)}})
}

func TestTheMarkingSamplesClassIsReadAsTheQueueListsIt(t *testing.T) {
	m, err := markingFixture(t, markingExport)
	if err != nil {
		t.Fatal(err)
	}
	if m.ClassLabel != "Senior 1 East" || len(m.Learners) != 6 || m.Learners[1].Name != "Daniel Okello" || m.Learners[1].Score == nil || *m.Learners[1].Score != 16 {
		t.Fatalf("the class: %+v", m.Learners)
	}
	if got := m.pictures(); len(got) != 3 || got["activity/th-grace.jpg"] != "assets/images/mock/th-grace.jpg" {
		t.Errorf("the faces to store: %v", got)
	}
	// What the server will say of each learner: it has no standing for a suggestion that waits, and nothing handed in
	// is missing only once the due date has passed.
	want := []string{"awaiting", "assessed", "not_handed_in", "follow_up", "awaiting", "resubmitted"}
	for i, l := range m.Learners {
		if got := l.standing(false); got != want[i] {
			t.Errorf("%s stands %s, want %s", l.Name, got, want[i])
		}
	}
	if got := m.Learners[2].standing(true); got != "missing" {
		t.Errorf("past the due date, nothing handed in is %s", got)
	}
}

func TestAMarkingSampleThatCannotBeStoredIsRefused(t *testing.T) {
	for name, export := range map[string]string{
		"no workspace":             `{}`,
		"no learners":              `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": []}}`,
		"no name for the class":    `{"markingWorkspace": {"learners": [{"name": "A B", "status": "missing", "score": null}]}}`,
		"a standing nobody knows":  `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [{"name": "A B", "status": "late", "score": null}]}}`,
		"assessed without a score": `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [{"name": "A B", "status": "assessed", "score": null}]}}`,
		"a score on unmarked work": `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [{"name": "A B", "status": "awaiting", "score": 12}]}}`,
		"the same learner twice":   `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [{"name": "A B", "status": "missing", "score": null}, {"name": "A B", "status": "missing", "score": null}]}}`,
	} {
		if _, err := markingFixture(t, export); err == nil {
			t.Errorf("%s: the sample was read", name)
		}
	}
}

// The sample gives a marked learner a score, not the marks on each criterion. The seeder shares the score among the
// criteria by the marks each carries, in whole marks, the odd marks going where the share was cut most (the earlier
// criterion first), so the marks are within each criterion and the same every time.
func TestAScoreIsSpreadOverTheCriteria(t *testing.T) {
	carried := []int16{3, 3, 6, 4, 2, 2}
	for score, want := range map[int16][]int16{20: {3, 3, 6, 4, 2, 2}, 16: {2, 2, 5, 3, 2, 2}, 9: {1, 1, 3, 2, 1, 1}, 0: {0, 0, 0, 0, 0, 0}} {
		got, err := marksFor(score, carried)
		if err != nil || !slices.Equal(got, want) {
			t.Errorf("marksFor(%d) = %v, %v; want %v", score, got, err, want)
		}
	}
	for _, score := range []int16{-1, 21} {
		if _, err := marksFor(score, carried); err == nil {
			t.Errorf("a score of %d out of 20 was spread", score)
		}
	}
}

func TestAMarkedLearnersAssessmentGivesALevelFromTheMarks(t *testing.T) {
	three, two := int16(3), int16(2)
	body, err := scoredAssessment([]pilotCriterion{{id: 1, marks: &three}, {id: 2, marks: &two}, {id: 3, marks: &two}}, 3)
	if err != nil {
		t.Fatal(err)
	}
	rows, _ := body["criteria"].([]map[string]any)
	if body["outcome"] != "assessed" || len(rows) != 3 {
		t.Fatalf("the assessment: %v", body)
	}
	// 3 of 7 shared by the marks carried is 1, 1 and 1.
	for i, level := range []string{levelDev, levelDev, levelDev} {
		if rows[i]["level"] != level || rows[i]["marks"] != int16(1) {
			t.Errorf("criterion %d: %v", i+1, rows[i])
		}
	}
	full, err := scoredAssessment([]pilotCriterion{{id: 1, marks: &three}}, 3)
	if err != nil || full["criteria"].([]map[string]any)[0]["level"] != levelDemo {
		t.Errorf("full marks: %v, %v", full, err)
	}
	none, err := scoredAssessment([]pilotCriterion{{id: 1, marks: &three}}, 0)
	if err != nil || none["criteria"].([]map[string]any)[0]["level"] != levelFurther {
		t.Errorf("no marks: %v, %v", none, err)
	}
	if _, err := scoredAssessment([]pilotCriterion{{id: 1}}, 1); err == nil {
		t.Error("a criterion without marks was given a score")
	}
}
