package ledger

import (
	"testing"
	"time"
)

func onDay(s string) time.Time {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return d
}

// Easter falls where the Gregorian computus puts it.
func TestEasterIsComputed(t *testing.T) {
	for year, want := range map[int]string{2024: "2024-03-31", 2025: "2025-04-20", 2026: "2026-04-05", 2027: "2027-03-28", 2038: "2038-04-25"} {
		if got := Easter(year).Format(time.DateOnly); got != want {
			t.Errorf("Easter %d: %s, want %s", year, got, want)
		}
	}
}

// A deadline on a weekend or Ugandan public holiday counts down to the business day before it (the tax alerts spec,
// section 1); gazetted holidays such as Idd count too.
func TestADeadlineOnAWeekendOrHolidayMovesToTheBusinessDayBefore(t *testing.T) {
	gazetted := map[time.Time]string{onDay("2026-03-20"): "Idd el Fitr"}
	for due, want := range map[string]string{
		"2026-12-15": "2026-12-15", // a Tuesday
		"2026-08-15": "2026-08-14", // a Saturday
		"2026-03-15": "2026-03-13", // a Sunday
		"2027-01-26": "2027-01-25", // Liberation Day
		"2026-04-06": "2026-04-02", // Easter Monday, back over Easter and Good Friday
		"2026-03-20": "2026-03-19", // Idd, gazetted
		"2026-06-09": "2026-06-08", // Heroes Day
		"2026-12-26": "2026-12-24", // Boxing Day, a Saturday, back over Christmas
	} {
		if got := EffectiveDue(onDay(due), gazetted).Format(time.DateOnly); got != want {
			t.Errorf("due %s: %s, want %s", due, got, want)
		}
	}
}

// Each obligation's statutory deadline (the tax alerts spec, section 2), and its roles.
func TestEachObligationHasItsStatutoryDeadline(t *testing.T) {
	for _, c := range []struct{ kind, period, due string }{
		{ObligationWHT, "2026-11", "2026-12-15"},
		{ObligationWHT, "2026-12", "2027-01-15"},
		{ObligationCITM6, "FY2026-27", "2026-12-31"},
		{ObligationCITM12, "FY2026-27", "2027-06-30"},
		{ObligationCITFinal, "FY2026-27", "2027-12-31"},
	} {
		got, ok := StatutoryDue(c.kind, c.period)
		if !ok || got.Format(time.DateOnly) != c.due {
			t.Errorf("%s %s: %v %v, want %s", c.kind, c.period, got, ok, c.due)
		}
	}
	if _, ok := StatutoryDue(ObligationWHT, "FY2026-27"); ok {
		t.Error("a monthly tax with a fiscal year for its period")
	}
	if r := ObligationRoles[ObligationCITM12]; len(r) != 2 || r[0] != RoleFinanceManager || r[1] != RoleCFO {
		t.Errorf("the month 12 roles: %v", r)
	}
}
