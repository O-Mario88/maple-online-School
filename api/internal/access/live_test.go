package access

import (
	"testing"
	"time"
)

func TestALiveClassWeekRunsMondayToSundayInKampala(t *testing.T) {
	for at, want := range map[string]string{
		"2026-12-02T10:00:00+03:00": "2026-11-30", // a Wednesday
		"2026-11-30T00:00:00+03:00": "2026-11-30", // Monday's first minute
		"2026-12-06T23:59:00+03:00": "2026-11-30", // Sunday's last
		"2026-12-06T21:30:00Z":      "2026-12-07", // already Monday in Kampala
	} {
		when, err := time.Parse(time.RFC3339, at)
		if err != nil {
			t.Fatal(err)
		}
		if got := weekStart(when).Format(time.DateOnly); got != want {
			t.Errorf("%s: week starts %s, want %s", at, got, want)
		}
	}
}

func TestOnlyTheFreeMonthAndProPlansOpenEveryLiveClass(t *testing.T) {
	for _, c := range []struct {
		standing Standing
		open     bool
	}{
		{Standing{Phase: "trial", DaysLeft: 1}, true},
		{Standing{Phase: "paid", Tier: "basic", DaysLeft: 1}, true},
		{Standing{Phase: "paid", Tier: "pro"}, true},
		{Standing{Phase: "paid", Tier: "premium"}, true},
		{Standing{Phase: "paid", Tier: "basic"}, false},
		{Standing{Phase: "locked"}, false},
	} {
		if got := opensLive(c.standing); got != c.open {
			t.Errorf("%+v opens every live class: %v, want %v", c.standing, got, c.open)
		}
	}
}
