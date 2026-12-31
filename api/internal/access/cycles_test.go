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
	// Maple's three learner plans at each length, as Edwin set them (31 Dec 2026).
	for monthly, want := range map[int64][2]int64{60_000: {216_000, 576_000}, 90_000: {324_000, 864_000}, 150_000: {540_000, 1_440_000}} {
		if term, year := CycleCharge("learner", monthly, "Termly"), CycleCharge("learner", monthly, "Annual"); term != want[0] || year != want[1] {
			t.Errorf("%d a month: %d a term and %d a year, want %v", monthly, term, year, want)
		}
	}
	if CycleMonths("Termly") != 4 || CycleMonths("Annual") != 12 || CycleMonths("Monthly") != 1 {
		t.Fatal("a Termly Pass is 4 months and an Annual one 12")
	}
}
