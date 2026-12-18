package reminders

import (
	"slices"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

func TestAStudyTimeIsDueForThreeHoursFromItsStart(t *testing.T) {
	at := func(day, hour, minute int) time.Time {
		return time.Date(2026, 10, day, hour, minute, 0, 0, schoolday.Zone)
	}
	cases := []struct {
		name string
		now  time.Time
		want []string
	}{
		{"a Monday before school", at(26, 6, 10), []string{"before_school"}},
		{"a Monday after school", at(26, 16, 45), []string{"after_school"}},
		{"a Monday evening", at(26, 21, 59), []string{"evening"}},
		{"a Monday night, too late for the evening", at(26, 22, 0), nil},
		{"a Saturday morning: weekends, not before school", at(31, 9, 30), []string{"weekends"}},
		{"a Sunday evening", at(25, 19, 5), []string{"evening"}},
		{"a Monday at noon", at(26, 12, 0), nil},
	}
	for _, c := range cases {
		if got := dueStudyTimes(c.now); !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}
