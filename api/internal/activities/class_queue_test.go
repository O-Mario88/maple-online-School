package activities

import "testing"

// Where work stands is read from what is stored about it, and from nothing else: a draft counts as nothing handed
// in, a second hand-in is told from a first, and only assessed work can owe a follow-up.
func TestStandingReadsWhereWorkStands(t *testing.T) {
	cases := []struct {
		name          string
		status        string
		submissions   int32
		overdue, owed bool
		want          string
	}{
		{"nothing handed in before the due date", "", 0, false, false, StandingNotHandedIn},
		{"nothing handed in after the due date", "", 0, true, false, StandingMissing},
		{"a first hand-in", "submitted", 1, false, false, StandingAwaiting},
		{"a first hand-in after the due date", "submitted", 1, true, false, StandingAwaiting},
		{"handed in again", "submitted", 2, false, false, StandingResubmitted},
		{"returned", "returned", 1, true, false, StandingReturned},
		{"assessed", "assessed", 1, true, false, StandingAssessed},
		{"assessed with a follow-up owed", "assessed", 1, false, true, StandingFollowUp},
		{"waiting work never owes a follow-up", "submitted", 1, false, true, StandingAwaiting},
	}
	for _, c := range cases {
		if got := Standing(c.status, c.submissions, c.overdue, c.owed); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}
