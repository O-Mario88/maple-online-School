package schoollessons

import (
	"testing"
	"time"
)

func TestALessonsStateComesFromWhatMapleKeeps(t *testing.T) {
	start := time.Date(2026, 12, 21, 8, 0, 0, 0, kampala)
	base := record{status: "scheduled", provider: "google_meet", starts: start, minutes: 60}
	with := func(change func(*record)) record { r := base; change(&r); return r }
	online := func(r *record) { r.provider = teams }
	for _, c := range []struct {
		name  string
		r     record
		after time.Duration
		want  string
	}{
		{"before it starts", base, -time.Minute, stateUpcoming},
		{"started, nobody seen", base, 10 * time.Minute, stateWaiting},
		{"started with its teacher", with(func(r *record) { r.hosted = true }), 10 * time.Minute, stateLive},
		{"its teacher is early", with(func(r *record) { r.hosted = true }), -10 * time.Minute, stateUpcoming},
		{"ended, nobody seen", base, 2 * time.Hour, stateMissed},
		{"ended, its teacher came", with(func(r *record) { r.hosted = true }), 2 * time.Hour, stateHeld},
		{"ended, its register was taken", with(func(r *record) { r.marked = true }), 2 * time.Hour, stateHeld},
		{"its recording completed it", with(func(r *record) { r.status = stateCompleted }), 2 * time.Hour, stateCompleted},
		{"its teacher ended it early", with(func(r *record) { r.hosted = true; at := start.Add(20 * time.Minute); r.ended = &at }), 30 * time.Minute, stateHeld},
		{"cancelled", with(func(r *record) { r.status = stateCancelled; r.hosted = true }), 2 * time.Hour, stateCancelled},
		{"Teams hasn't reported", with(online), 2 * time.Hour, stateChecking},
		{"Teams reported nobody", with(func(r *record) { online(r); r.synced = true }), 2 * time.Hour, stateMissed},
		{"Teams never reported", with(online), 26 * time.Hour, stateMissed},
	} {
		t.Run(c.name, func(t *testing.T) {
			if got := c.r.state(start.Add(c.after)); got != c.want {
				t.Errorf("got %s, want %s", got, c.want)
			}
		})
	}
}

func TestATeacherIsLateAfterFiveMinutes(t *testing.T) {
	start := time.Date(2026, 12, 21, 8, 0, 0, 0, kampala)
	for after, want := range map[time.Duration]int{-20 * time.Minute: 0, 5 * time.Minute: 0, 12 * time.Minute: 12} {
		at := start.Add(after)
		if got := lateBy(start, &at); got != want {
			t.Errorf("%v after the start: %d minutes late, want %d", after, got, want)
		}
	}
	if lateBy(start, nil) != 0 {
		t.Error("a teacher whose time isn't known isn't late")
	}
}

func TestThePeriodsStartWhereTheirNamesSay(t *testing.T) {
	now := time.Date(2026, 1, 1, 9, 0, 0, 0, kampala) // a Thursday
	for _, c := range []struct {
		period     string
		back       int
		start, end string
	}{
		{periodDay, 0, "2026-01-01", "2026-01-02"},
		{periodDay, 1, "2025-12-31", "2026-01-01"},
		{periodWeek, 0, "2025-12-29", "2026-01-05"},
		{periodWeek, 2, "2025-12-15", "2025-12-22"},
		{periodMonth, 0, "2026-01-01", "2026-02-01"},
		{periodMonth, 3, "2025-10-01", "2025-11-01"},
	} {
		got := spanOf(c.period, now, c.back)
		if s, e := got.start.Format(time.DateOnly), got.end.Format(time.DateOnly); s != c.start || e != c.end {
			t.Errorf("%s %d back: %s to %s, want %s to %s", c.period, c.back, s, e, c.start, c.end)
		}
	}
}

func TestTheTrendHasEveryDayOrWeek(t *testing.T) {
	week := spanOf(periodWeek, time.Date(2026, 12, 21, 9, 0, 0, 0, kampala), 0)
	lesson := Lesson{StartsAt: week.start.Add(32 * time.Hour), State: stateHeld, Register: true, Expected: 4, Attended: 3}
	got := trendOf([]Lesson{lesson, {StartsAt: week.start, State: stateMissed}}, periodWeek, week)
	if len(got) != 7 || got[0].Missed != 1 || got[1].Held != 1 || got[1].Attendance != (Share{3, 4}) {
		t.Errorf("week: %+v", got)
	}
	// December 2026 begins on a Tuesday, so its first week starts in November.
	month := spanOf(periodMonth, time.Date(2026, 12, 21, 9, 0, 0, 0, kampala), 0)
	weeks := trendOf([]Lesson{{StartsAt: month.start, State: stateHeld}}, periodMonth, month)
	if len(weeks) != 5 || weeks[0].Start != "2026-11-30" || weeks[0].Held != 1 {
		t.Errorf("month: %+v", weeks)
	}
}
