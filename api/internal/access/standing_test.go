package access

import (
	"testing"
	"time"
)

func day(s string) time.Time {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return t
}

func TestTheFreeMonthEndsOnTheSameDateNextMonth(t *testing.T) {
	for start, want := range map[string]string{
		"2026-10-20": "2026-11-20",
		"2026-01-31": "2026-02-28", // a shorter month ends on its last day
		"2026-12-15": "2027-01-15",
	} {
		if got := TrialEnd(day(start)).Format(time.DateOnly); got != want {
			t.Errorf("%s: %s, want %s", start, got, want)
		}
	}
}

func TestStanding(t *testing.T) {
	today := day("2026-11-07")
	paid := day("2026-12-01")
	lapsed := day("2026-11-06")
	cases := []struct {
		name string
		sub  Subscription
		want Standing
	}{
		{"in the free month", Subscription{TrialStart: day("2026-10-20")}, Standing{Phase: "trial", TrialEnds: "2026-11-20", DaysLeft: 13}},
		{"the free month is over", Subscription{TrialStart: day("2026-09-01")}, Standing{Phase: "locked", TrialEnds: "2026-10-01"}},
		{"paid", Subscription{TrialStart: day("2026-09-01"), PaidUntil: &paid, Tier: "pro"}, Standing{Phase: "paid", TrialEnds: "2026-10-01", Tier: "pro", PaidUntil: "2026-12-01"}},
		{"paid without a tier is Basic", Subscription{TrialStart: day("2026-09-01"), PaidUntil: &paid}, Standing{Phase: "paid", TrialEnds: "2026-10-01", Tier: "basic", PaidUntil: "2026-12-01"}},
		{"paid with free days left keeps them", Subscription{TrialStart: day("2026-10-20"), PaidUntil: &paid, Tier: "basic"}, Standing{Phase: "paid", TrialEnds: "2026-11-20", DaysLeft: 13, Tier: "basic", PaidUntil: "2026-12-01"}},
		{"a plan that ran out", Subscription{TrialStart: day("2026-09-01"), PaidUntil: &lapsed, Tier: "pro"}, Standing{Phase: "locked", TrialEnds: "2026-10-01"}},
		{"the last day of the free month is still open", Subscription{TrialStart: day("2026-10-08")}, Standing{Phase: "trial", TrialEnds: "2026-11-08", DaysLeft: 1}},
	}
	for _, c := range cases {
		if got := standingOn(c.sub, today); got != c.want {
			t.Errorf("%s: %+v, want %+v", c.name, got, c.want)
		}
	}
}
