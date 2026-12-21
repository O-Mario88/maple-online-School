package main

import (
	"encoding/json"
	"slices"
	"testing"

	learneraccount "github.com/O-Mario88/maple-online-School/api/internal/account"
)

const sampleAccount = `{
  "profile": {"name": "Daniel Okello", "grade": "S3", "learnerId": "MLP-UG-2026-004812", "phone": "+256 772 ••• 418"},
  "subjects": ["Entrepreneurship", "Kiswahili"],
  "goals": [15, 30, 45, 60], "goal": 30,
  "studyTimes": ["Before school", "After school", "Evening", "Weekends"], "studyTime": "After school",
  "settings": [
    {"label": "Low-data mode", "on": true},
    {"label": "Download lessons on Wi-Fi only", "on": true},
    {"label": "Study reminders", "on": true},
    {"label": "Show me on squad leaderboards", "on": false},
    {"label": "Messages from teachers by SMS", "on": false}
  ]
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
	// The switches are stored as the sample shows them, by their labels.
	want := learneraccount.Settings{LowData: true, WifiOnlyDownloads: true, StudyReminders: true, SquadLeaderboard: false, SmsFromTeachers: false}
	if a.settings != want {
		t.Errorf("the switches: %+v", a.settings)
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

func TestASampleSwitchMapleDoesNotKnowIsRefused(t *testing.T) {
	raw := `{"profile": {}, "goal": 30, "studyTime": "Evening", "settings": [{"label": "Dark mode", "on": true}]}`
	if _, err := accountFromExport(json.RawMessage(raw)); err == nil {
		t.Error("want an error for a switch Maple has no setting for")
	}
}

// The five design accounts get the same ids on every run (the learner is always 1), so a link or a test that names
// one by id works on any fresh seed; a map's order changes from run to run.
func TestTheDesignAccountsAreCreatedInTheSameOrderEveryRun(t *testing.T) {
	accounts := map[string]account{"admin": {}, "parent": {}, "zeta": {}, "institution": {}, "student": {}, "alpha": {}, "teacher": {}}
	want := []string{"student", "teacher", "parent", "institution", "admin", "alpha", "zeta"}
	for range 20 {
		if got := accountOrder(accounts); !slices.Equal(got, want) {
			t.Fatalf("accountOrder = %v, want %v", got, want)
		}
	}
}

// The parent's children are linked in the sample API's order, so her first child (and every sample that names no
// child) is the same learner on every run.
func TestTheParentsChildrenAreLinkedInTheSampleOrder(t *testing.T) {
	fake := map[int64]string{14: "samuel n", 3: "daniel okello", 9: "mary n", 11: "grace n"}
	want := []string{"daniel okello", "mary n", "grace n", "samuel n"}
	for range 20 {
		if got := childrenInSampleOrder(fake); !slices.Equal(got, want) {
			t.Fatalf("childrenInSampleOrder = %v, want %v", got, want)
		}
	}
}
