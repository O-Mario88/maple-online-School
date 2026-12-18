package teacherhome

import "testing"

// A learner with no marked work has no average to show, so the list puts the
// learners whose marks are low ahead of them instead of reading their "0%" as the lowest mark.
func TestFlaggedLearnersWithLowMarksComeBeforeThoseWithNone(t *testing.T) {
	got := orderFlagged([]flaggedCandidate{
		{rank: 1, row: FlaggedRow{Name: "Agnes P.", Score: 0}},
		{rank: 1, hasAverage: true, row: FlaggedRow{Name: "Peter M.", Score: 50}},
		{rank: 0, hasAverage: true, row: FlaggedRow{Name: "Aisha N.", Score: 38}},
		{rank: 1, hasAverage: true, row: FlaggedRow{Name: "Emmanuel K.", Score: 42}},
		{rank: 1, row: FlaggedRow{Name: "Amina Nakato", Score: 0}},
	})
	want := []string{"Aisha N.", "Emmanuel K.", "Peter M.", "Agnes P.", "Amina Nakato"}
	for i, name := range want {
		if got[i].row.Name != name {
			t.Fatalf("position %d is %s, want %s (order %v)", i, got[i].row.Name, name, got)
		}
	}
}
