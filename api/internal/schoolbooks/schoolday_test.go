package schoolbooks

import (
	"testing"
	"time"
)

// A payroll approved just after midnight in Uganda is checked against that day, though a server on UTC is still
// on the day before.
func TestTheSchoolDayIsUgandasDay(t *testing.T) {
	for _, c := range []struct {
		at   time.Time
		want string
	}{
		{time.Date(2026, 12, 24, 20, 59, 0, 0, time.UTC), "2026-12-24"},
		{time.Date(2026, 12, 24, 21, 0, 0, 0, time.UTC), "2026-12-25"},
		{time.Date(2026, 12, 31, 23, 30, 0, 0, time.UTC), "2027-01-01"},
	} {
		if got := schoolDay(c.at); !got.Valid || got.Time.Format(time.DateOnly) != c.want {
			t.Errorf("%s: want %s, got %v", c.at, c.want, got.Time)
		}
	}
}
