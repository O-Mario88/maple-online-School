package main

import (
	"testing"
	"time"
)

// Daniel's earlier live classes fall on school days from the term's second day, two a day, all before the window the
// teacher's Earnings counts, so his Fees & learning progress page reads them without changing Earnings.
func TestDanielsEarlierLiveClassesFallOnSchoolDaysBeforeTheEarningsWindow(t *testing.T) {
	opens := time.Date(2026, 10, 19, 8, 0, 0, 0, seedZone) // a Monday
	cutoff := time.Date(2026, 11, 6, 0, 0, 0, 0, seedZone)

	slots := earlyLiveSlots(opens, cutoff, 16)
	if len(slots) != 16 {
		t.Fatalf("slots = %d, want 16", len(slots))
	}
	if want := time.Date(2026, 10, 20, 8, 0, 0, 0, seedZone); !slots[0].Equal(want) {
		t.Errorf("first = %v, want %v", slots[0], want)
	}
	if want := time.Date(2026, 10, 20, 10, 20, 0, 0, seedZone); !slots[1].Equal(want) {
		t.Errorf("second = %v, want %v", slots[1], want)
	}
	for _, at := range slots {
		if wd := at.Weekday(); wd == time.Saturday || wd == time.Sunday {
			t.Errorf("%v falls on a weekend", at)
		}
		if !at.Before(cutoff) {
			t.Errorf("%v is inside the Earnings window", at)
		}
	}
	// No room: as many as fit.
	if got := earlyLiveSlots(opens, opens.AddDate(0, 0, 2), 16); len(got) != 2 {
		t.Errorf("a two-day window gave %d slots, want 2", len(got))
	}
}
