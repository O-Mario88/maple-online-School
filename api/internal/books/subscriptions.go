package books

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maple Command › Finance › Subscription Management: every school and learner on a plan priced per payer,
// with Maple's recurring revenue. The page's figures are what the records add up to plus what the platform
// brought forward from before them (maple_brought_forward, page "subscriptions"). MRR and ARR are
// contracted recurring value, not cash collected or revenue earned.

const (
	subscriptionsPath = "/api/v1/command/subscriptions/"
	subscriptionsPage = "subscriptions"
	// accessMinorPerUGX: the access plans and the payment providers count UGX, which has no smaller unit, in whole
	// shillings.
	accessMinorPerUGX       = 1
	subscriptionTrendMonths = 12
	renewalWindowDays       = 30
	trialWarningDays        = 7
	activityShown           = 50 // the page shows six until View All
	hoursADay               = 24
)

// cycleMonths is how many months each billing cycle pays for.
var cycleMonths = map[string]int{"Monthly": 1, "Termly": 4, "Annual": 12}

type SubscriptionPlan struct {
	ID          string `json:"id"`
	Payer       string `json:"payer"`
	Name        string `json:"name"`
	MonthlyUGX  int64  `json:"monthly_ugx"`
	Summary     string `json:"summary"`
	Subscribers int64  `json:"subscribers"`
}

// Subscription is one school or learner on a plan. AmountUGX is what each billing cycle charges (nothing
// during a trial); EndsOn is the last day a cancelled subscription keeps access.
type Subscription struct {
	ID             int64  `json:"id"`
	Reference      string `json:"reference"`
	Name           string `json:"name"`
	Payer          string `json:"payer"`
	PhotoURL       string `json:"photo_url"`
	Plan           string `json:"plan"`
	Billing        string `json:"billing"`
	StartedOn      string `json:"started_on"`
	RenewsOn       string `json:"renews_on"`
	EndsOn         string `json:"ends_on"`
	Status         string `json:"status"`
	FailedAttempts int32  `json:"failed_attempts"`
	CancelReason   string `json:"cancel_reason"`
	MonthlyUGX     int64  `json:"monthly_ugx"`
	AmountUGX      int64  `json:"amount_ugx"`
}

type SubscriptionLastMonth struct {
	Active int64 `json:"active"`
	MRRUGX int64 `json:"mrr_ugx"`
	ARRUGX int64 `json:"arr_ugx"`
}

type SubscriptionFigures struct {
	Active       int64                 `json:"active"`
	Schools      int64                 `json:"schools"`
	Learners     int64                 `json:"learners"`
	MRRUGX       int64                 `json:"mrr_ugx"`
	ARRUGX       int64                 `json:"arr_ugx"`
	RenewalsDue  int64                 `json:"renewals_due"`
	Failed       int64                 `json:"failed"`
	Cancelled    int64                 `json:"cancelled"`
	TrialsEnding int64                 `json:"trials_ending"`
	LastMonth    SubscriptionLastMonth `json:"last_month"`
}

// SubscriptionMonth is a month's MRR and ARR ÷ 12.
type SubscriptionMonth struct {
	Period string `json:"period"`
	MRRUGX int64  `json:"mrr_ugx"`
	ARRUGX int64  `json:"arr_ugx"`
}

type RecurringRevenue struct {
	Base          int64 `json:"base"`
	Upgrades      int64 `json:"upgrades"`
	Downgrades    int64 `json:"downgrades"`
	Cancellations int64 `json:"cancellations"`
}

type SubscriptionActivity struct {
	Kind string    `json:"kind"`
	Note string    `json:"note"`
	At   time.Time `json:"at"`
}

type SubscriptionsPage struct {
	AsOf          string              `json:"as_of"`
	Figures       SubscriptionFigures `json:"figures"`
	Plans         []SubscriptionPlan  `json:"plans"`
	Subscriptions []Subscription      `json:"subscriptions"`
	Trend         []SubscriptionMonth `json:"trend"`
	Revenue       struct {
		Month RecurringRevenue `json:"month"`
		Year  RecurringRevenue `json:"year"`
	} `json:"revenue"`
	Activity []SubscriptionActivity `json:"activity"`
}

// trialEnds is the day a free month ends: the same date a month on, or that month's last day (as access does).
func trialEnds(start time.Time) time.Time {
	y, m, d := start.Date()
	first := time.Date(y, m+1, 1, 0, 0, 0, 0, time.UTC)
	last := first.AddDate(0, 1, -1).Day()
	return time.Date(first.Year(), first.Month(), min(d, last), 0, 0, 0, 0, time.UTC)
}

func dateText(d pgtype.Date) string {
	if !d.Valid {
		return ""
	}
	return d.Time.Format(time.DateOnly)
}

func daysBetween(from, to time.Time) int { return int(to.Sub(from).Hours() / hoursADay) }

// subscriptionState is where a subscription stands on a day: its status and next renewal.
type subscriptionState struct {
	status  string
	renews  time.Time
	endsOn  string
	monthly int64
}

func stateOf(cancelled, paidUntil, renewsOn, trialStart pgtype.Date, failed int32, monthlyMinor int64, today time.Time) subscriptionState {
	st := subscriptionState{monthly: monthlyMinor / accessMinorPerUGX, renews: trialEnds(trialStart.Time)}
	if paidUntil.Valid {
		st.renews = paidUntil.Time
	}
	if renewsOn.Valid {
		st.renews = renewsOn.Time
	}
	switch {
	case cancelled.Valid:
		st.status = "Cancelled"
		st.endsOn = dateText(paidUntil)
		if st.endsOn == "" {
			st.endsOn = dateText(cancelled)
		}
	case failed > 0:
		st.status = "Past Due"
	case paidUntil.Valid && !paidUntil.Time.Before(today):
		st.status = "Active"
	case trialEnds(trialStart.Time).After(today):
		st.status = "Trial"
	default:
		st.status = "Past Due"
	}
	return st
}

// recurring is what a subscription adds to MRR: its monthly price while active or past due.
func (st subscriptionState) recurring() int64 {
	if st.status == "Active" || st.status == "Past Due" {
		return st.monthly
	}
	return 0
}

func subscriptionOf(x dbgen.CommandSubscriptionListRow, today time.Time) Subscription {
	st := stateOf(x.CancelledOn, x.PaidUntil, x.RenewsOn, x.TrialStart, x.FailedAttempts, x.MonthlyMinor, today)
	amount := st.monthly * int64(cycleMonths[x.Billing])
	if st.status == "Trial" {
		amount = 0
	}
	return Subscription{
		ID: x.ID, Reference: x.Reference, Name: x.Name, Payer: x.Payer, PhotoURL: photo(x.PhotoKey), Plan: x.PlanID, Billing: x.Billing,
		StartedOn: dateText(x.StartedOn), RenewsOn: st.renews.Format(time.DateOnly), EndsOn: st.endsOn, Status: st.status,
		FailedAttempts: x.FailedAttempts, CancelReason: x.CancelReason, MonthlyUGX: st.monthly, AmountUGX: amount,
	}
}

// recordedFigures is what the subscriptions on record add up to on a day.
func recordedFigures(list []Subscription, today time.Time) SubscriptionFigures {
	var f SubscriptionFigures
	for _, s := range list {
		renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
		left := daysBetween(today, renews)
		switch s.Status {
		case "Active":
			f.Active++
			if s.Payer == "school" {
				f.Schools++
			} else {
				f.Learners++
			}
		case "Past Due":
			f.Failed++
		case "Trial":
			if left >= 0 && left <= trialWarningDays {
				f.TrialsEnding++
			}
		}
		if s.Status == "Active" || s.Status == "Past Due" {
			f.MRRUGX += s.MonthlyUGX
		}
		if s.Status != "Cancelled" && left >= 0 && left <= renewalWindowDays {
			f.RenewalsDue++
		}
	}
	f.ARRUGX = f.MRRUGX * monthsAYear
	return f
}

// withSubscriptionForward adds what the platform brought forward to what the records add up to.
func withSubscriptionForward(r SubscriptionFigures, cancelledThisMonth int64, f forwardOf, month string) SubscriptionFigures {
	all := allPeriods
	out := SubscriptionFigures{
		Active: r.Active + f.get("active", all), Schools: r.Schools + f.get("schools", all), Learners: r.Learners + f.get("learners", all),
		MRRUGX: r.MRRUGX + f.get("mrr", all), RenewalsDue: r.RenewalsDue + f.get("renewals", all), Failed: r.Failed + f.get("failed", all),
		Cancelled: cancelledThisMonth + f.get("cancelled", month), TrialsEnding: r.TrialsEnding + f.get("trials_ending", all),
		LastMonth: SubscriptionLastMonth{Active: f.get("last_month:active", all), MRRUGX: f.get("last_month:mrr", all), ARRUGX: f.get("last_month:arr", all)},
	}
	out.ARRUGX = out.MRRUGX * monthsAYear
	return out
}

// subscriptionTrend is the last twelve months' MRR and ARR ÷ 12: what was brought forward for each month,
// with this month's subscriptions on record added to this month.
func subscriptionTrend(recordedMRR int64, f forwardOf, today time.Time) []SubscriptionMonth {
	out := make([]SubscriptionMonth, 0, subscriptionTrendMonths)
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-subscriptionTrendMonths, 0)
	for i := range subscriptionTrendMonths {
		p := first.AddDate(0, i, 0).Format("2006-01")
		m := SubscriptionMonth{Period: p, MRRUGX: f.get("mrr", p), ARRUGX: f.get("arr", p)}
		if i == subscriptionTrendMonths-1 {
			m.MRRUGX += recordedMRR
			m.ARRUGX += recordedMRR
		}
		out = append(out, m)
	}
	return out
}

// revenueSince is the period's recurring revenue: brought forward, this month's recorded MRR, and the
// plan changes and cancellations recorded since the period began.
func revenueSince(ctx context.Context, q *dbgen.Queries, f forwardOf, period string, since time.Time, recordedMRR int64) (RecurringRevenue, error) {
	rows, err := q.SubscriptionEventTotals(ctx, pgDate(since))
	if err != nil {
		return RecurringRevenue{}, err
	}
	r := RecurringRevenue{Base: f.get("base", period) + recordedMRR, Upgrades: f.get("upgrades", period),
		Downgrades: f.get("downgrades", period), Cancellations: f.get("cancellations", period)}
	for _, x := range rows {
		switch x.Kind {
		case "upgrade":
			r.Upgrades += x.Amount
		case "downgrade":
			r.Downgrades += x.Amount
		case "cancelled":
			r.Cancellations += x.Amount
		}
	}
	return r, nil
}

// subscriptionsOn is the page on a day, with what the platform brought forward.
func subscriptionsOn(ctx context.Context, q *dbgen.Queries, f forwardOf, today time.Time) (SubscriptionsPage, error) {
	rows, err := q.CommandSubscriptionList(ctx)
	if err != nil {
		return SubscriptionsPage{}, err
	}
	plans, err := q.CommandSubscriptionPlans(ctx)
	if err != nil {
		return SubscriptionsPage{}, err
	}
	events, err := q.SubscriptionEvents(ctx, activityShown)
	if err != nil {
		return SubscriptionsPage{}, err
	}
	page := SubscriptionsPage{AsOf: today.Format(time.DateOnly), Subscriptions: make([]Subscription, 0, len(rows)),
		Plans: make([]SubscriptionPlan, 0, len(plans)), Activity: make([]SubscriptionActivity, 0, len(events))}
	month := today.Format("2006-01")
	var cancelled int64
	for _, x := range rows {
		page.Subscriptions = append(page.Subscriptions, subscriptionOf(x, today))
		if x.CancelledOn.Valid && x.CancelledOn.Time.Format("2006-01") == month {
			cancelled++
		}
	}
	recorded := recordedFigures(page.Subscriptions, today)
	page.Figures = withSubscriptionForward(recorded, cancelled, f, month)
	for _, p := range plans {
		page.Plans = append(page.Plans, SubscriptionPlan{ID: p.ID, Payer: p.Payer, Name: p.Name, MonthlyUGX: p.MonthlyMinor / accessMinorPerUGX,
			Summary: p.Summary, Subscribers: p.Subscribers + f.get("plan:"+p.ID, allPeriods)})
	}
	page.Trend = subscriptionTrend(recorded.MRRUGX, f, today)
	monthStart := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	if page.Revenue.Month, err = revenueSince(ctx, q, f, month, monthStart, recorded.MRRUGX); err != nil {
		return SubscriptionsPage{}, err
	}
	yearStart := time.Date(today.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	if page.Revenue.Year, err = revenueSince(ctx, q, f, today.Format("2006"), yearStart, recorded.MRRUGX); err != nil {
		return SubscriptionsPage{}, err
	}
	for _, e := range events {
		page.Activity = append(page.Activity, SubscriptionActivity{Kind: e.Kind, Note: e.Note, At: e.At.Time})
	}
	return page, nil
}

// RecordedSubscriptions is the page as the records alone make it on a day, with nothing brought forward:
// the design seeder brings forward the rest of each sample figure.
func RecordedSubscriptions(ctx context.Context, db dbgen.DBTX, today time.Time) (SubscriptionsPage, error) {
	return subscriptionsOn(ctx, dbgen.New(db), forwardOf{}, today)
}

func (h *Handler) subscriptions(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleBroughtForward(r.Context(), subscriptionsPage)
	if err != nil {
		fail(w, "subscriptions forward", err)
		return
	}
	page, err := subscriptionsOn(r.Context(), q, forwardFrom(rows), h.today())
	if err != nil {
		fail(w, "subscriptions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
