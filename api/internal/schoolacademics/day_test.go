package schoolacademics

import (
	"testing"
	"time"
)

// A term can be closed from its last day in Kampala, where a day begins three hours before it does in UTC.
func TestTheSchoolsDayIsKampalas(t *testing.T) {
	justAfterMidnight := time.Date(2026, 12, 30, 21, 50, 0, 0, time.UTC)
	if got := dayOf(justAfterMidnight).Format(time.DateOnly); got != "2026-12-31" {
		t.Errorf("dayOf = %s, want 2026-12-31", got)
	}
}
