// Package access is who may open what on Maple: every payer (a learner, a teacher or a school)
// starts with a free month of everything; after it only the free tier opens until they pay, and a
// plan opens its level and below. It mirrors mobile/src/lib/access/trial.ts, the rules the sample
// pages follow, so a real account sees the same strip, locks and plans.
package access

import "time"

// Subscription is a payer's free month and plan: the day the month started, and what they paid for.
type Subscription struct {
	TrialStart time.Time
	PaidUntil  *time.Time
	Tier       string
	PlanID     string
	// Billing is Monthly, Termly or Annual; RenewsOn the next renewal; Cancelled a plan that won't renew.
	Billing   string
	RenewsOn  *time.Time
	Cancelled bool
	// NextPlan and NextBilling are a cheaper pass the learner chose, waiting for the renewal date.
	NextPlan, NextBilling string
}

// Standing is where a payer stands on a day.
type Standing struct {
	Phase     string `json:"phase"` // trial, paid or locked
	TrialEnds string `json:"trial_ends"`
	// DaysLeft is what is left of the free month, in which everything is open whether or not a plan is paid.
	DaysLeft  int    `json:"days_left"`
	Tier      string `json:"tier,omitempty"`
	PaidUntil string `json:"paid_until,omitempty"`
}

const dayHours = 24

// TrialEnd is the day the free month ends: the same date a month on, or that month's last day.
func TrialEnd(start time.Time) time.Time {
	y, m, d := start.Date()
	first := time.Date(y, m+1, 1, 0, 0, 0, 0, time.UTC)
	last := first.AddDate(0, 1, -1).Day()
	return time.Date(first.Year(), first.Month(), min(d, last), 0, 0, 0, 0, time.UTC)
}

func dateOnly(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// standingOn is a payer's standing on a calendar day (the school's day in Kampala).
func standingOn(s Subscription, today time.Time) Standing {
	today = dateOnly(today)
	ends := TrialEnd(dateOnly(s.TrialStart))
	out := Standing{TrialEnds: ends.Format(time.DateOnly), DaysLeft: max(0, int(ends.Sub(today).Hours()/dayHours))}
	if s.PaidUntil != nil && !dateOnly(*s.PaidUntil).Before(today) {
		out.Phase = "paid"
		out.Tier = s.Tier
		if out.Tier == "" {
			out.Tier = "basic"
		}
		out.PaidUntil = dateOnly(*s.PaidUntil).Format(time.DateOnly)
		return out
	}
	if out.DaysLeft > 0 {
		out.Phase = "trial"
		return out
	}
	out.Phase = "locked"
	return out
}
