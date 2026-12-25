package squadweek

import (
	"slices"
	"testing"
	"time"
)

func TestAStreakCountsTheDaysTheSquadKept(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2026, 12, d, 0, 0, 0, 0, time.UTC) }
	monday, friday := day(21), day(25)
	for _, c := range []struct {
		name string
		kept []int
		days int
		week []string
	}{
		{"nothing yet", nil, 0, []string{missed, missed, missed, missed, today, next, next}},
		{"up to yesterday, with today still to come", []int{19, 20, 21, 22, 23, 24}, 6, []string{done, done, done, done, today, next, next}},
		{"today too", []int{24, 25}, 2, []string{missed, missed, missed, done, done, next, next}},
		{"broken yesterday", []int{21, 22, 23}, 0, []string{done, done, done, missed, today, next, next}},
	} {
		kept := map[time.Time]bool{}
		for _, d := range c.kept {
			kept[day(d)] = true
		}
		if days, week := streak(kept, friday, monday); days != c.days || !slices.Equal(week, c.week) {
			t.Errorf("%s = %d %v, want %d %v", c.name, days, week, c.days, c.week)
		}
	}
}
