package studyrecs

import "testing"

// A learner may say a link is broken, or ask for help, after they have finished with it. The teacher is told; what
// the learner has done stays done.
func TestAReportNeverUndoesFinishedStudy(t *testing.T) {
	for _, c := range []struct{ current, kind, want string }{
		{"assigned", "broken_link", "blocked"},
		{"started", "ask_teacher", "blocked"},
		{"attempted", "broken_link", "attempted"},
		{"awaiting_marking", "broken_link", "awaiting_marking"},
		{"reassessed", "ask_teacher", "reassessed"},
		{"retained", "no_data_or_device", "retained"},
		{"assigned", "opened", "started"},
		{"awaiting_marking", "opened", "awaiting_marking"},
		{"blocked", "finished", "awaiting_marking"},
	} {
		if got := stateAfter(c.current, c.kind); got != c.want {
			t.Errorf("%s after %s: %s, want %s", c.current, c.kind, got, c.want)
		}
	}
}
