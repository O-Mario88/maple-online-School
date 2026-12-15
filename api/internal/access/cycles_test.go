package access

import "testing"

func TestALearnersLongerPassesCostLessAMonth(t *testing.T) {
	for _, c := range []struct {
		payer, billing string
		want           int64
	}{
		{"learner", "Monthly", 90000},
		{"learner", "Termly", 324000}, // 4 months at 10% off
		{"learner", "Annual", 864000}, // 12 months at 20% off
		{"school", "Termly", 360000},  // schools' plans are priced per school, without the learner discount
		{"school", "Annual", 1080000},
		{"learner", "Weekly", 0}, // not a cycle
	} {
		if got := CycleCharge(c.payer, 90000, c.billing); got != c.want {
			t.Errorf("%s %s: %d, want %d", c.payer, c.billing, got, c.want)
		}
	}
	if CycleMonths("Termly") != 4 || CycleMonths("Annual") != 12 || CycleMonths("Monthly") != 1 {
		t.Fatal("a Termly Pass is 4 months and an Annual one 12")
	}
}
