package main

// Maple Command › Users & Growth › Retention as the design draws it (mock commandCenter.retention): what the plan's
// people left behind them where they stopped, their first payments, and the terms before Maple kept people's days. The
// cohorts, curves and churn are then counted from the same days as Engagement's.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	termsKept   = 5
	termMonths  = 3
	termSettles = 30
	// termPeople is how many of the schools' people a term brought forward stands for.
	termPeople = 29_840
	// cutOff is how many minutes someone who left for want of a connection couldn't reach Maple on their last day.
	cutOff = 4
)

type retentionSample struct {
	Evidence struct {
		SchoolKept []keptShare   `json:"schoolKept"`
		Trials     trialShares   `json:"trials"`
		Reasons    []leaveReason `json:"reasons"`
		// Terms are the shares who came back in each of the last terms, the latest last.
		Terms []float64 `json:"terms"`
	} `json:"evidence"`
}

func retentionFromExport(pages pagesExport) (retentionSample, error) {
	var center struct {
		Retention retentionSample `json:"retention"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return retentionSample{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Retention.Evidence
	if len(e.SchoolKept) == 0 || len(e.Reasons) == 0 || len(e.Terms) != termsKept || e.Trials.Last == 0 {
		return center.Retention, errors.New("the Retention sample has no curve, reasons, terms or trials")
	}
	return center.Retention, nil
}

// lastTerms are the first days of the page's terms, the latest last: quarters, once a month old.
func lastTerms(through time.Time) []time.Time {
	last := time.Date(through.Year(), (through.Month()-1)/termMonths*termMonths+1, 1, 0, 0, 0, 0, time.UTC)
	if through.Before(last.AddDate(0, 0, termSettles)) {
		last = last.AddDate(0, -termMonths, 0)
	}
	out := make([]time.Time, termsKept)
	for i := range out {
		out[i] = last.AddDate(0, -termMonths*(termsKept-1-i), 0)
	}
	return out
}

// daysAgo is how many days before the last full day a day was.
func (g *growthSeeder) daysAgo(day time.Time) int {
	return int(math.Round(g.through().Sub(day).Hours() / 24))
}

// settleTerms makes the plan's people come back to school as the sample says where their days cover the term before,
// and brings the other terms forward.
func (g *growthSeeder) settleTerms(ctx context.Context, users []activeUser, shares []float64) error {
	people := 0
	for _, c := range g.s.Countries {
		people += c.Users
	}
	for i, start := range lastTerms(g.through()) {
		before := start.AddDate(0, -termMonths, 0)
		if g.daysAgo(before) < recentDays {
			if err := settleTerm(users, g.daysAgo(before), g.daysAgo(start)+1, shares[i]); err != nil {
				return fmt.Errorf("the term from %s: %w", start.Format(time.DateOnly), err)
			}
			continue
		}
		for _, c := range g.s.Countries {
			eligible := termPeople * c.Users / people
			for item, n := range map[string]int{"eligible": eligible, "returned": scaled(eligible, shares[i])} {
				if _, err := g.tx.Exec(ctx, `INSERT INTO growth_history (measure, day, country, context, item, amount) VALUES ('term_return', $1, $2, 'school', $3, $4)`,
					start, c.Code, item, n); err != nil {
					return fmt.Errorf("the term from %s: %w", start.Format(time.DateOnly), err)
				}
			}
		}
	}
	return nil
}

// learners are the made-up ones.
func (g *growthSeeder) learners(ctx context.Context) (map[int64]bool, error) {
	rows, err := g.tx.Query(ctx, `SELECT id FROM accounts_user WHERE role = 'student' AND email LIKE '%' || $1`, growthPeopleEmail)
	if err != nil {
		return nil, fmt.Errorf("made-up learners: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("made-up learners: %w", err)
	}
	out := make(map[int64]bool, len(ids))
	for _, id := range ids {
		out[id] = true
	}
	return out, nil
}

// storeWhyLeft leaves the payment that failed or the assignment begun on the last day of whoever stopped there.
func (g *growthSeeder) storeWhyLeft(ctx context.Context, users []activeUser, why map[int64]string) error {
	var plan string
	var price, assignment int64
	if err := g.tx.QueryRow(ctx, `SELECT id, monthly_minor / $1 FROM access_plans WHERE payer = 'learner' AND active ORDER BY position LIMIT 1`, accessMinor).Scan(&plan, &price); err != nil {
		return fmt.Errorf("the plan people tried to pay for: %w", err)
	}
	if err := g.tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, $1, 'Work through each question and show your steps.', false, 'Fractions and ratios') RETURNING id`, g.now.AddDate(0, 0, -recentDays)).Scan(&assignment); err != nil {
		return fmt.Errorf("the assignment left unfinished: %w", err)
	}
	var orders, drafts [][]any
	for _, u := range users {
		if why[u.id] != "checkout" && why[u.id] != "assignment" {
			continue
		}
		date := g.through().AddDate(0, 0, -u.days[0].day)
		at := time.Date(date.Year(), date.Month(), date.Day(), daysEnd-1, 0, 0, 0, eat)
		if why[u.id] == "assignment" {
			drafts = append(drafts, []any{assignment, u.id, at})
			continue
		}
		orders = append(orders, []any{u.id, plan, "Monthly", price, []string{"mtn_momo", "airtel_money"}[u.id%2], "failed", "The payment was not approved in time.", at, at.Add(5 * time.Minute)})
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"access_pass_orders"}, strings.Fields("learner_id plan_id billing amount_ugx method status reason created_at settled_at"), pgx.CopyFromRows(orders)); err != nil {
		return fmt.Errorf("payments that failed: %w", err)
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"learner_work_drafts"}, strings.Fields("assessment_id student_id saved_at"), pgx.CopyFromRows(drafts)); err != nil {
		return fmt.Errorf("assignments left unfinished: %w", err)
	}
	return nil
}

// storePayments stores the first payments of learners and teachers outside the schools.
func (g *growthSeeder) storePayments(ctx context.Context, users []activeUser, why map[int64]string, s trialShares) error {
	last := make(map[int64]int, len(users))
	for _, u := range users {
		last[u.id] = u.last
	}
	rows, err := g.tx.Query(ctx, `SELECT u.id, $1::date - (u.date_joined AT TIME ZONE 'Africa/Nairobi')::date FROM accounts_user u
		WHERE u.role IN ('student', 'teacher') AND u.email LIKE '%' || $2 AND u.date_joined > $3
			AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id) ORDER BY u.id`,
		g.through(), growthPeopleEmail, g.now.AddDate(0, 0, -paidDays-2))
	if err != nil {
		return fmt.Errorf("who had a free month: %w", err)
	}
	people, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (trialPerson, error) {
		p := trialPerson{}
		err := row.Scan(&p.id, &p.joined)
		p.stay, p.failed = older, why[p.id] == "checkout"
		if day, ok := last[p.id]; ok && p.joined < recentDays {
			p.stay = p.joined - day
		}
		return p, err
	})
	if err != nil {
		return fmt.Errorf("who had a free month: %w", err)
	}
	after, paid := planPayments(people, s), [][]any{}
	for _, p := range people {
		if days, ok := after[p.id]; ok {
			paid = append(paid, []any{p.id, pgtype.Date{Time: g.through().AddDate(0, 0, days-p.joined), Valid: true}})
		}
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"account_first_payments"}, []string{"user_id", "paid_on"}, pgx.CopyFromRows(paid)); err != nil {
		return fmt.Errorf("first payments: %w", err)
	}
	return nil
}

// linkVisits says which account each finished sign-up visit made, so people can be followed by how they came.
func (g *growthSeeder) linkVisits(ctx context.Context) error {
	// Without counts of the rows just stored, or with two columns to match, Postgres pairs them one by one, which
	// takes minutes.
	if _, err := g.tx.Exec(ctx, "ANALYZE accounts_user, signup_journeys"); err != nil {
		return fmt.Errorf("the accounts' statistics: %w", err)
	}
	if _, err := g.tx.Exec(ctx, `WITH j AS (SELECT id, role || row_number() OVER (PARTITION BY role ORDER BY completed_at DESC, id) AS spot FROM signup_journeys WHERE completed_at IS NOT NULL AND user_id IS NULL),
			p AS (SELECT id, role || row_number() OVER (PARTITION BY role ORDER BY date_joined DESC, id) AS spot FROM accounts_user WHERE email LIKE '%' || $1)
		UPDATE signup_journeys s SET user_id = p.id FROM j JOIN p USING (spot) WHERE s.id = j.id`, growthPeopleEmail); err != nil {
		return fmt.Errorf("the accounts visits made: %w", err)
	}
	return nil
}
