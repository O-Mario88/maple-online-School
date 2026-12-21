package schoolday

import (
	"testing"
	"time"
)

func date(s string) time.Time {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return d
}

// justAfterMidnight is five past midnight in Kampala, when it is still the day before in UTC.
func justAfterMidnight(s string) time.Time {
	d := date(s)
	return time.Date(d.Year(), d.Month(), d.Day(), 0, 5, 0, 0, Zone)
}

func TestAnAgeTurnsAtMidnightInKampala(t *testing.T) {
	for _, c := range []struct {
		born string
		at   time.Time
		want int
	}{
		{"2014-12-22", justAfterMidnight("2026-12-22"), 12},
		{"2014-12-22", justAfterMidnight("2026-12-22").UTC(), 12},
		{"2014-12-22", justAfterMidnight("2026-12-21"), 11},
		{"2008-03-01", justAfterMidnight("2026-03-01"), 18}, // born in a leap year
		{"2008-02-29", justAfterMidnight("2026-02-28"), 17},
	} {
		if got := AgeOn(date(c.born), c.at); got != c.want {
			t.Errorf("born %s, at %s: %d, want %d", c.born, c.at, got, c.want)
		}
	}
}

func TestDaysSinceCountsKampalaDays(t *testing.T) {
	for _, c := range []struct {
		from string
		at   time.Time
		want int
	}{
		{"2026-11-10", justAfterMidnight("2026-12-22"), 42},
		{"2026-11-10", justAfterMidnight("2026-12-22").Add(23 * time.Hour), 42},
		{"2026-12-22", justAfterMidnight("2026-12-22"), 0},
	} {
		if got := DaysSince(date(c.from), c.at); got != c.want {
			t.Errorf("from %s to %s: %d days, want %d", c.from, c.at, got, c.want)
		}
	}
}
