package offline

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
)

func day(s string) *time.Time {
	t, _ := time.Parse(time.DateOnly, s)
	return &t
}

func TestOnlyPaidPremiumOpensOffline(t *testing.T) {
	now := time.Date(2026, 12, 5, 9, 0, 0, 0, kampala)
	for name, c := range map[string]struct {
		sub  access.Subscription
		want bool
	}{
		"the free month":              {access.Subscription{TrialStart: now.AddDate(0, 0, -3)}, false},
		"Basic":                       {access.Subscription{Tier: "basic", PaidUntil: day("2027-01-05")}, false},
		"Pro":                         {access.Subscription{Tier: "pro", PaidUntil: day("2027-01-05")}, false},
		"Premium":                     {access.Subscription{Tier: "premium", PaidUntil: day("2027-01-05")}, true},
		"Premium to the end of today": {access.Subscription{Tier: "premium", PaidUntil: day("2026-12-05")}, true},
		"Premium that ended":          {access.Subscription{Tier: "premium", PaidUntil: day("2026-12-04")}, false},
	} {
		if _, got := PremiumUntil(c.sub, now); got != c.want {
			t.Errorf("%s: %v", name, got)
		}
	}
	end, _ := PremiumUntil(access.Subscription{Tier: "premium", PaidUntil: day("2026-12-05")}, now)
	if want := time.Date(2026, 12, 6, 0, 0, 0, 0, kampala); !end.Equal(want) {
		t.Errorf("Premium paid to a day lasts to that day's end in Kampala: %v", end)
	}
}

func TestALicenceLastsSevenDaysAtMostAndNeverPastPremium(t *testing.T) {
	now := time.Date(2026, 12, 5, 9, 0, 0, 0, kampala)
	if got := Expiry(now, now.AddDate(0, 1, 0)); !got.Equal(now.Add(168 * time.Hour)) {
		t.Errorf("seven days from now: %v", got)
	}
	ends := time.Date(2026, 12, 8, 0, 0, 0, 0, kampala)
	if got := Expiry(now, ends); !got.Equal(ends) {
		t.Errorf("Premium ending sooner ends the licence with it: %v", got)
	}
}
