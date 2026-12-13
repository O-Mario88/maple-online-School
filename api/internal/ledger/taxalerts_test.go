package ledger

import (
	"slices"
	"testing"
	"time"
)

// The escalation ladder (the tax alerts spec, section 3): the level, who hears and how, by the days left.
func TestTheAlertLevelRisesAsTheDeadlineNears(t *testing.T) {
	for days, want := range map[int]string{30: LevelInfoPrep, 15: LevelInfoPrep, 14: LevelActionDue, 6: LevelActionDue,
		5: LevelUrgent, 1: LevelUrgent, 0: LevelP1, -3: LevelP1} {
		if got := TaxAlertLevel(days); got != want {
			t.Errorf("%d days left: %s, want %s", days, got, want)
		}
	}
	if r := AlertRoles(LevelP1, []string{RoleFinanceManager, RoleCFO}); !slices.Contains(r, RoleCEO) || !slices.Contains(r, RoleAccountant) {
		t.Errorf("a P1's roles: %v", r)
	}
	if r := AlertRoles(LevelInfoPrep, []string{RoleFinanceManager}); !slices.Contains(r, RoleTaxOfficer) || !slices.Contains(r, RoleFinanceManager) || slices.Contains(r, RoleCFO) {
		t.Errorf("preparation's roles: %v", r)
	}
	if c := AlertChannels(LevelUrgent); !slices.Contains(c, ChannelSMS) || slices.Contains(c, ChannelSlack) {
		t.Errorf("urgent channels: %v", c)
	}
}

// Alerts go at 07:30 EAT, and again at 16:00 for what is due or overdue.
func TestAlertsGoAtHalfPastSevenAndFourOClock(t *testing.T) {
	eat := time.FixedZone("EAT", 3*60*60)
	for clock, want := range map[string][]string{"07:29": nil, "07:30": {SlotMorning}, "15:59": {SlotMorning}, "16:00": {SlotMorning, SlotAfternoon}} {
		at, _ := time.ParseInLocation("2006-01-02 15:04", "2026-12-14 "+clock, eat)
		day, slots := TaxAlertSlots(at)
		if !slices.Equal(slots, want) || day.Format(time.DateOnly) != "2026-12-14" {
			t.Errorf("%s: %v %v, want %v", clock, day, slots, want)
		}
	}
}
