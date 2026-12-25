package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

func TestASampleSessionComesOnItsNextDay(t *testing.T) {
	friday := time.Date(2026, 12, 25, 18, 0, 0, 0, schoolday.Zone)
	for _, c := range []struct{ when, want string }{
		{"Mon, 2 Nov • 7:00 PM – 8:00 PM", "2026-12-28 19:00"},
		{"Fri, 6 Nov • 7:00 PM – 8:00 PM", "2026-12-25 19:00"},
		{"Fri, 6 Nov • 5:00 PM – 6:00 PM", "2027-01-01 17:00"},
	} {
		starts, ends, err := comingAt(c.when, friday)
		if err != nil || starts.Format("2006-01-02 15:04") != c.want || ends.Sub(starts) != time.Hour {
			t.Errorf("%s = %v to %v, %v; want %s for an hour", c.when, starts, ends, err, c.want)
		}
	}
	if _, _, err := comingAt("Soon", friday); err == nil {
		t.Error("a time with no day is taken")
	}
}
