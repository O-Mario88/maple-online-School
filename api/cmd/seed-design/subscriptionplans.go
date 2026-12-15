package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The Subscription Management page (commandCenter.platformFinance.subscriptions): Maple's per-school plans and what
// each plan includes, the ten newest subscriptions with their payers' pictures, the recent activity, and the platform
// figures. The subscriptions are stored (access_subscriptions); the rest of each figure is brought forward
// (maple_brought_forward, page "subscriptions": "all" for today's figures, a month for the trend and this month's
// revenue, the year for the year's). Dates move with the sample's today. Sample schools Maple doesn't have yet are
// stored unverified and sample learners inactive, so the public pages' counts don't change.

const (
	subscriptionsPage = "subscriptions"
	subscriberPhotos  = "subscribers/"
	accessMinor       = 1 // access keeps UGX in whole shillings
)

// sampleLearnerPlans maps the sample's learner plan ids to the plans on sale.
var sampleLearnerPlans = map[string]string{"plus": "basic", "pro": "pro", "learner-premium": "premium"}

// sampleEventKinds maps the activity's icons to what happened.
var sampleEventKinds = map[string]string{"arrowUp": "upgrade", "sync": "renewed", "userPlus": "created", "close": "cancelled"}

type sampleSubscriptions struct {
	Today    string `json:"TODAY"`
	Activity []struct {
		Text string `json:"text"`
		When string `json:"when"`
		Icon string `json:"icon"`
	} `json:"activity"`
	Plans []struct {
		ID          string `json:"id"`
		Name        string `json:"name"`
		Type        string `json:"type"`
		Price       int64  `json:"price"`
		Limit       string `json:"limit"`
		Subscribers int64  `json:"subscribers"`
	} `json:"plans"`
	Revenue map[string]books.RecurringRevenue `json:"revenue"`
	Stats   []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
	} `json:"stats"`
	Subs []struct {
		Ref            string   `json:"ref"`
		Subscriber     string   `json:"subscriber"`
		Kind           string   `json:"kind"`
		Plan           string   `json:"plan"`
		Billing        string   `json:"billing"`
		Start          string   `json:"start"`
		NextRenewal    string   `json:"nextRenewal"`
		Status         string   `json:"status"`
		FailedAttempts int32    `json:"failedAttempts"`
		EndsOn         string   `json:"endsOn"`
		CancelReason   string   `json:"cancelReason"`
		Avatar         assetRef `json:"avatar"`
	} `json:"subs"`
	Totals map[string]int64 `json:"totals"`
	Trend  struct {
		Labels []string  `json:"labels"`
		MRR    []float64 `json:"mrr"`
		ARR    []float64 `json:"arr"`
	} `json:"trend"`
}

func subscriptionsFromExport(pages pagesExport) (sampleSubscriptions, error) {
	var center struct {
		PlatformFinance struct {
			Subscriptions sampleSubscriptions `json:"subscriptions"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return sampleSubscriptions{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	s := center.PlatformFinance.Subscriptions
	if len(s.Subs) == 0 || len(s.Plans) == 0 || len(s.Trend.Labels) != len(s.Trend.MRR) || len(s.Trend.Labels) != len(s.Trend.ARR) {
		return s, fmt.Errorf("the sample subscriptions: %d subscriptions, %d plans, %d trend months", len(s.Subs), len(s.Plans), len(s.Trend.Labels))
	}
	return s, nil
}

// planOnSale is the id the sample's plan is on sale under.
func planOnSale(id, kind string) string {
	if kind == "Learner" {
		return sampleLearnerPlans[id]
	}
	return id
}

// dayShift is how many days the sample's dates move so its today is the seed's.
func dayShift(sampleToday string, now time.Time) (int, error) {
	t, err := time.Parse(time.DateOnly, sampleToday)
	if err != nil {
		return 0, fmt.Errorf("the sample's today %q: %w", sampleToday, err)
	}
	y, m, d := now.In(eat).Date()
	return int(time.Date(y, m, d, 0, 0, 0, 0, time.UTC).Sub(t).Hours() / 24), nil
}

func movedDate(iso string, days int) (any, error) {
	if iso == "" {
		return nil, nil
	}
	t, err := time.Parse(time.DateOnly, iso)
	if err != nil {
		return nil, fmt.Errorf("the date %q: %w", iso, err)
	}
	return t.AddDate(0, 0, days), nil
}

// storeSamplePlans puts the per-school plans on sale and gives every sample plan what it includes.
func storeSamplePlans(ctx context.Context, tx pgx.Tx, s sampleSubscriptions) error {
	for i, p := range s.Plans {
		if p.Type == "School" {
			if _, err := tx.Exec(ctx, `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, summary, position)
				VALUES ($1, 'school', $2, $3, true, $4, $5)
				ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, monthly_minor = EXCLUDED.monthly_minor, per_school = true,
				  summary = EXCLUDED.summary, position = EXCLUDED.position, active = true`,
				p.ID, p.Name, p.Price*accessMinor, p.Limit, 100+i); err != nil {
				return fmt.Errorf("plan %s: %w", p.Name, err)
			}
			continue
		}
		var name string
		var price int64
		err := tx.QueryRow(ctx, `UPDATE access_plans SET summary = $2 WHERE id = $1
			RETURNING COALESCE(NULLIF(short, ''), name), monthly_minor`, planOnSale(p.ID, p.Type), p.Limit).Scan(&name, &price)
		if err != nil {
			return fmt.Errorf("the learner plan %s: %w", p.Name, err)
		}
		if name != p.Name || price != p.Price*accessMinor {
			return fmt.Errorf("the sample's %s at UGX %d is on sale as %s at UGX %d", p.Name, p.Price, name, price/accessMinor)
		}
	}
	return nil
}

// samplePayer is the school or learner a sample subscription belongs to, stored if Maple doesn't have them.
func samplePayer(ctx context.Context, tx pgx.Tx, name, kind string) (int64, error) {
	var id int64
	if kind == "School" {
		err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, name).Scan(&id)
		if err == pgx.ErrNoRows {
			err = tx.QueryRow(ctx, `INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
				  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period)
				VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'mixed', false) RETURNING id`, name).Scan(&id)
		}
		if err != nil {
			return 0, fmt.Errorf("the school %s: %w", name, err)
		}
		_, err = tx.Exec(ctx, `DELETE FROM access_subscriptions WHERE school_id = $1`, id)
		return id, err
	}
	err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE full_name = $1 AND role = 'student' ORDER BY id LIMIT 1`, name).Scan(&id)
	if err == pgx.ErrNoRows {
		err = tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
			  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified)
			VALUES ('!', false, $1, $2, 'UG', 'student', false, false, false, now(), true) RETURNING id`, emailFor(name), name).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("the learner %s: %w", name, err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM access_subscriptions WHERE payer = 'learner' AND user_id = $1`, id)
	return id, err
}

// storeSampleSubscriptions stores the sample's subscriptions, oldest-listed first so the page lists them in its
// order, and returns their ids by subscriber and the pictures to store.
func storeSampleSubscriptions(ctx context.Context, tx pgx.Tx, s sampleSubscriptions, shift int, today time.Time) (map[string]int64, map[string]string, error) {
	ids, photos := map[string]int64{}, map[string]string{}
	for i := len(s.Subs) - 1; i >= 0; i-- {
		x := s.Subs[i]
		payer, err := samplePayer(ctx, tx, x.Subscriber, x.Kind)
		if err != nil {
			return nil, nil, err
		}
		start, err := movedDate(x.Start, shift)
		if err != nil {
			return nil, nil, err
		}
		renews, err := movedDate(x.NextRenewal, shift)
		if err != nil {
			return nil, nil, err
		}
		paid, trial, cancelled := renews, start, any(nil)
		switch x.Status {
		case "Trial":
			paid, trial = nil, today
		case "Cancelled":
			if paid, err = movedDate(x.EndsOn, shift); err != nil {
				return nil, nil, err
			}
			cancelled = today.AddDate(0, 0, -1)
		}
		photo := ""
		if x.Avatar.Path != "" {
			photo = subscriberPhotos + strings.ToLower(x.Ref) + path.Ext(x.Avatar.Path)
			photos[photo] = x.Avatar.Path
		}
		school, user, kind := any(nil), any(nil), "learner"
		if x.Kind == "School" {
			school, kind = payer, "school"
		} else {
			user = payer
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO access_subscriptions (payer, user_id, school_id, trial_start, plan_id, paid_until, billing,
			  started_on, renews_on, failed_attempts, cancelled_on, cancel_reason, reference, photo_key)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
			kind, user, school, trial, planOnSale(x.Plan, x.Kind), paid, x.Billing, start, renews, x.FailedAttempts, cancelled,
			x.CancelReason, x.Ref, photo).Scan(&id); err != nil {
			return nil, nil, fmt.Errorf("the subscription %s: %w", x.Ref, err)
		}
		ids[x.Subscriber] = id
	}
	return ids, photos, nil
}

// storeSampleActivity records the sample's recent activity against the subscriptions it names, at its times today.
func storeSampleActivity(ctx context.Context, tx pgx.Tx, s sampleSubscriptions, ids map[string]int64, today time.Time) error {
	for _, a := range s.Activity {
		kind, ok := sampleEventKinds[a.Icon]
		if !ok {
			return fmt.Errorf("the activity icon %q", a.Icon)
		}
		var id int64
		for name, sub := range ids {
			if strings.Contains(a.Text, name) {
				id = sub
			}
		}
		if id == 0 {
			return fmt.Errorf("the activity %q names no sample subscription", a.Text)
		}
		at := today.AddDate(0, 0, -1).Add(12 * time.Hour)
		if a.When != "Yesterday" {
			clock, err := time.Parse("3:04 PM", a.When)
			if err != nil {
				return fmt.Errorf("the activity time %q: %w", a.When, err)
			}
			at = today.Add(time.Duration(clock.Hour())*time.Hour + time.Duration(clock.Minute())*time.Minute)
		}
		y, m, d := at.Date()
		when := time.Date(y, m, d, at.Hour(), at.Minute(), 0, 0, eat)
		if _, err := tx.Exec(ctx, `INSERT INTO access_subscription_events (subscription_id, kind, note, at) VALUES ($1, $2, $3, $4)`,
			id, kind, a.Text, when); err != nil {
			return fmt.Errorf("the activity %q: %w", a.Text, err)
		}
	}
	return nil
}

// tileBase is last month's figure behind a tile's change ("6.8%").
func tileBase(s sampleSubscriptions, label string, now int64) (int64, error) {
	for _, t := range s.Stats {
		if t.Label == label {
			return lastYearsSpending(now, t.Delta, false)
		}
	}
	return 0, fmt.Errorf("the sample has no %q tile", label)
}

// subscriptionForward is what the page brings forward, by period and measure: the sample's figures less what the
// stored subscriptions count.
func subscriptionForward(s sampleSubscriptions, rec books.SubscriptionsPage, today time.Time) (map[string]map[string]int64, error) {
	t, f := s.Totals, rec.Figures
	all := map[string]int64{
		"active": t["active"] - f.Active, "schools": t["schools"] - f.Schools, "learners": t["learners"] - f.Learners,
		"mrr": t["mrr"] - f.MRRUGX, "renewals": t["renewals"] - f.RenewalsDue, "failed": t["failed"] - f.Failed,
		"trials_ending": t["trialsEnding"] - f.TrialsEnding,
	}
	var err error
	if all["last_month:active"], err = tileBase(s, "Total Active Subscriptions", t["active"]); err != nil {
		return nil, err
	}
	if all["last_month:mrr"], err = tileBase(s, "Monthly Recurring Revenue (MRR)", t["mrr"]); err != nil {
		return nil, err
	}
	if all["last_month:arr"], err = tileBase(s, "Annual Recurring Revenue (ARR)", t["mrr"]*12); err != nil {
		return nil, err
	}
	counted := map[string]int64{}
	for _, p := range rec.Plans {
		counted[p.ID] = p.Subscribers
	}
	for _, p := range s.Plans {
		id := planOnSale(p.ID, p.Type)
		all["plan:"+id] = p.Subscribers - counted[id]
	}
	month, year := today.Format("2006-01"), today.Format("2006")
	out := map[string]map[string]int64{"all": all, month: {"cancelled": t["cancelled"] - f.Cancelled}, year: {}}
	for period, label := range map[string]string{month: "This Month", year: "Year to Date"} {
		sample, ok := s.Revenue[label]
		if !ok {
			return nil, fmt.Errorf("the sample has no %s revenue", label)
		}
		got := rec.Revenue.Month
		if period == year {
			got = rec.Revenue.Year
		}
		out[period]["base"] = sample.Base - got.Base
		out[period]["upgrades"] = sample.Upgrades - got.Upgrades
		out[period]["downgrades"] = sample.Downgrades - got.Downgrades
		out[period]["cancellations"] = sample.Cancellations - got.Cancellations
	}
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-len(s.Trend.Labels), 0)
	for i := range s.Trend.Labels {
		p := first.AddDate(0, i, 0).Format("2006-01")
		if out[p] == nil {
			out[p] = map[string]int64{}
		}
		mrr, arr := int64(math.Round(s.Trend.MRR[i]*million)), int64(math.Round(s.Trend.ARR[i]*million))
		if i == len(s.Trend.Labels)-1 {
			mrr, arr = mrr-f.MRRUGX, arr-f.MRRUGX
		}
		out[p]["mrr"], out[p]["arr"] = mrr, arr
	}
	return out, nil
}

// seedSubscriptionPlans stores the Subscription Management page's plans, subscriptions, pictures and activity and
// brings its figures forward; it returns how many subscriptions it stored.
func seedSubscriptionPlans(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (int, error) {
	s, err := subscriptionsFromExport(pages)
	if err != nil {
		return 0, err
	}
	shift, err := dayShift(s.Today, now)
	if err != nil {
		return 0, err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSamplePlans(ctx, tx, s); err != nil {
			return err
		}
		ids, photos, err := storeSampleSubscriptions(ctx, tx, s, shift, today)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		if err := storeSampleActivity(ctx, tx, s, ids, today); err != nil {
			return err
		}
		if err := storeSchoolPlan(ctx, tx, pages); err != nil {
			return err
		}
		rec, err := books.RecordedSubscriptions(ctx, tx, today)
		if err != nil {
			return fmt.Errorf("count the stored subscriptions: %w", err)
		}
		forward, err := subscriptionForward(s, rec, today)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, subscriptionsPage); err != nil {
			return fmt.Errorf("clear the subscriptions page's figures: %w", err)
		}
		for period, measures := range forward {
			for measure, amount := range measures {
				if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, $3, $4)`,
					subscriptionsPage, measure, period, amount); err != nil {
					return fmt.Errorf("bring forward %s for %s: %w", measure, period, err)
				}
			}
		}
		return nil
	})
	return len(s.Subs), err
}
