package main

import (
	"encoding/json"
	"slices"
	"testing"
)

const sampleAccount = `{
  "profile": {"name": "Daniel Okello", "grade": "S3", "learnerId": "MLP-UG-2026-004812", "phone": "+256 772 ••• 418"},
  "subjects": ["Entrepreneurship", "Kiswahili"],
  "goals": [15, 30, 45, 60], "goal": 30,
  "studyTimes": ["Before school", "After school", "Evening", "Weekends"], "studyTime": "After school"
}`

func TestTheSampleAccountBecomesTheLearnersRecordsAndPreferences(t *testing.T) {
	a, err := accountFromExport(json.RawMessage(sampleAccount))
	if err != nil {
		t.Fatal(err)
	}
	// The sample shows the phone masked; its hidden digits are stored as zeros, which the page masks again.
	if a.learnerID != "MLP-UG-2026-004812" || a.phone != "+256 772 000 418" {
		t.Errorf("the school's records: %+v", a)
	}
	if a.goal != 30 || a.studyTime != "after_school" {
		t.Errorf("the learner's preferences, as the API names them: %+v", a)
	}
	// The subjects the page offers as chips are the electives the learner's school teaches in their class.
	if a.class != "S3" || !slices.Equal(a.electives, []string{"Entrepreneurship", "Kiswahili"}) {
		t.Errorf("the school's electives: %+v", a)
	}
}

func TestTheSampleAccountMustHaveAGoalAndStudyTime(t *testing.T) {
	for _, raw := range []string{`{"profile": {}, "goal": 20, "studyTime": "Evening"}`, `{"profile": {}, "goal": 30, "studyTime": "Lunchtime"}`, `[]`} {
		if _, err := accountFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
