package main

// Maple Command › Users & Growth › Regions as the design draws it (mock commandCenter.regions): the first payments of
// people who joined before Retention's, the schools, revenue and districts from before Maple kept them by country, how
// each cell of its servers answered over a day, where each launch stands and who is waiting for a curriculum. The page
// counts the people themselves.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// cellDay is how many minutes of readings each cell has.
	cellDay = 24 * 60
	// cellSteady is how many of the last minutes answered exactly as usual; before them the time to answer rises and
	// falls by cellSwing.
	cellSteady = 15
	cellSwing  = 0.08
	// waitingDays is how far back those waiting asked, inside the half year the page counts.
	waitingDays = 170
)

type regionsSample struct {
	Evidence struct {
		Markets []regionMarket `json:"markets"`
		Waiting []struct {
			Country    string `json:"country"`
			Curriculum string `json:"curriculum"`
			People     int    `json:"people"`
		} `json:"waiting"`
		Cells []struct {
			Cell     string `json:"cell"`
			Requests int    `json:"requests"`
			Latency  int    `json:"latency"`
			// Failing is how many in a thousand requests fail.
			Failing int `json:"failing"`
		} `json:"cells"`
		Launches []struct {
			Country    string   `json:"country"`
			Stage      string   `json:"stage"`
			Curriculum string   `json:"curriculum"`
			Board      string   `json:"board"`
			Rails      []string `json:"rails"`
			Tax        string   `json:"tax"`
		} `json:"launches"`
		// Districts are each country's biggest districts and the share of its people and schools in each.
		Districts map[string][]districtShare `json:"districts"`
		// Rates are how much of each currency a shilling of Uganda buys.
		Rates map[string]float64 `json:"rates"`
	} `json:"evidence"`
}

type districtShare struct {
	Name  string  `json:"name"`
	Share float64 `json:"share"`
}

func regionsFromExport(pages pagesExport) (regionsSample, error) {
	var center struct {
		Regions regionsSample `json:"regions"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return regionsSample{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Regions.Evidence
	if len(e.Markets) == 0 || len(e.Waiting) == 0 || len(e.Cells) == 0 || len(e.Launches) == 0 || len(e.Districts) == 0 {
		return center.Regions, errors.New("the Regions sample has no markets, waiting list, cells, launches or districts")
	}
	return center.Regions, nil
}

// wantedOf is a count of each market's.
func wantedOf(markets []regionMarket, count func(regionMarket) int, have map[string]int) map[string]int {
	out := make(map[string]int, len(markets))
	for _, m := range markets {
		out[m.Code] = count(m) - have[m.Code]
	}
	return out
}

func (g *growthSeeder) storeRegions(ctx context.Context) error {
	e := g.regions.Evidence
	for _, m := range e.Markets {
		if err := g.payEarlier(ctx, m); err != nil {
			return fmt.Errorf("who paid in %s: %w", m.Code, err)
		}
		if err := g.carryMarket(ctx, m, e.Districts[m.Code]); err != nil {
			return fmt.Errorf("what %s brings forward: %w", m.Code, err)
		}
	}
	if err := g.storeReadings(ctx); err != nil {
		return err
	}
	for _, l := range e.Launches {
		if _, err := g.tx.Exec(ctx, `INSERT INTO country_launches (country, stage, curriculum, board, rails, tax_residency) VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (country) DO UPDATE SET stage = EXCLUDED.stage, curriculum = EXCLUDED.curriculum, board = EXCLUDED.board, rails = EXCLUDED.rails, tax_residency = EXCLUDED.tax_residency`,
			l.Country, l.Stage, l.Curriculum, l.Board, l.Rails, l.Tax); err != nil {
			return fmt.Errorf("the launch in %s: %w", l.Country, err)
		}
	}
	for _, w := range e.Waiting {
		if _, err := g.tx.Exec(ctx, `INSERT INTO launch_waitlist (country, curriculum, created_at)
			SELECT $1, $2, $3::timestamptz - n * interval '1 day' * $4::float8 / $5::int FROM generate_series(1, $5::int) n`, w.Country, w.Curriculum, g.now, waitingDays, w.People); err != nil {
			return fmt.Errorf("who waits for %s in %s: %w", w.Curriculum, w.Country, err)
		}
	}
	for currency, rate := range e.Rates {
		if _, err := g.tx.Exec(ctx, `INSERT INTO maple_fx_rates (currency, per_ugx) VALUES ($1, $2) ON CONFLICT (currency) DO NOTHING`, currency, rate); err != nil {
			return fmt.Errorf("the rate for %s: %w", currency, err)
		}
	}
	return nil
}

// payEarlier stores first payments for enough of the learners and teachers who joined before Retention's follow-up,
// so the share whose free month became a plan is the market's. They paid within a month of joining and before Maple
// began to keep people's days, so none is in a cohort that starts with a payment. Those Retention says stopped at a
// payment never made one.
func (g *growthSeeder) payEarlier(ctx context.Context, m regionMarket) error {
	const paid = `(EXISTS (SELECT 1 FROM account_first_payments p WHERE p.user_id = u.id) OR EXISTS (SELECT 1 FROM institutions_institutionmembership m
		JOIN access_subscriptions s ON s.payer = 'school' AND s.school_id = m.institution_id AND s.plan_id IS NOT NULL AND s.cancelled_on IS NULL AND s.paid_until >= $2::date
		WHERE m.user_id = u.id AND m.status = 'active'))`
	const joined = `(u.date_joined AT TIME ZONE 'Africa/Nairobi')::date`
	var trialled, payers int
	if err := g.tx.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE `+paid+`) FROM accounts_user u
		WHERE u.role IN ('student', 'teacher') AND u.country_code = $1 AND `+joined+` <= $2::date - $3::int`, m.Code, g.through(), freeDays).Scan(&trialled, &payers); err != nil {
		return err
	}
	need := scaled(trialled, m.Conversion) - payers
	if need < 0 {
		return fmt.Errorf("%d of %d have paid, more than %.0f%%", payers, trialled, m.Conversion*100)
	}
	tag, err := g.tx.Exec(ctx, `INSERT INTO account_first_payments (user_id, paid_on)
		SELECT id, LEAST(joined + $4::int + (id * 13 % $5::int)::int, $2::date - $3::int) FROM (
			SELECT u.id, `+joined+` AS joined, row_number() OVER (ORDER BY md5(u.id::text)) AS n FROM accounts_user u
			WHERE u.role IN ('student', 'teacher') AND u.country_code = $1 AND `+joined+` < $2::date - $3::int AND u.email LIKE '%' || $6 AND NOT `+paid+`
				AND NOT EXISTS (SELECT 1 FROM access_pass_orders o WHERE o.learner_id = u.id)) x WHERE n <= $7`,
		m.Code, g.through(), paidDays+2, firstPaid, freeDays-firstPaid, growthPeopleEmail, need)
	if err != nil {
		return err
	}
	if int(tag.RowsAffected()) != need {
		return fmt.Errorf("%d more should have paid and only %d can", need, tag.RowsAffected())
	}
	return nil
}

// carryMarket brings a country's schools, revenue and districts forward: what the records don't already hold.
func (g *growthSeeder) carryMarket(ctx context.Context, m regionMarket, districts []districtShare) error {
	var schools, opened, mrr, users int
	if err := g.tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM institutions_institution WHERE is_active AND country_code = $1),
			(SELECT count(*) FROM institutions_institution WHERE is_active AND country_code = $1 AND created_at > $4),
			(SELECT COALESCE(sum(p.monthly_minor / $2), 0) FROM access_subscriptions s JOIN access_plans p ON p.id = s.plan_id AND (p.per_school OR p.payer = 'learner')
				LEFT JOIN accounts_user u ON u.id = s.user_id LEFT JOIN institutions_institution i ON i.id = s.school_id
				WHERE s.payer IN ('school', 'learner') AND s.cancelled_on IS NULL AND COALESCE(u.country_code, i.country_code) = $1
					AND (s.failed_attempts > 0 OR s.paid_until >= $3::date OR s.trial_start + interval '1 month' <= $3::date))::bigint,
			(SELECT count(*) FROM accounts_user WHERE country_code = $1)`, m.Code, accessMinor, g.now.In(eat), g.now.AddDate(0, 0, -growthWindow)).Scan(&schools, &opened, &mrr, &users); err != nil {
		return err
	}
	if schools > m.Schools || mrr > m.MRR {
		return fmt.Errorf("the records hold %d schools and UGX %d a month, more than the sample's %d and %d", schools, mrr, m.Schools, m.MRR)
	}
	on := func(day time.Time, measure, item string, amount int) error {
		_, err := g.tx.Exec(ctx, `INSERT INTO growth_history (measure, day, country, item, amount) VALUES ($1, $2, $3, $4, $5)`, measure, day, m.Code, item, amount)
		return err
	}
	carry := func(measure, item string, amount int) error { return on(g.through(), measure, item, amount) }
	fresh := min(max(0, m.Opened-opened), m.Schools-schools)
	if err := errors.Join(on(g.through().AddDate(-1, 0, 0), "schools", "", m.Schools-schools-fresh), carry("schools", "", fresh), carry("mrr", "", m.MRR-mrr)); err != nil {
		return err
	}
	for _, d := range districts {
		var people, there int
		if err := g.tx.QueryRow(ctx, `SELECT (SELECT count(DISTINCT m.user_id) FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id AND u.country_code = $1
				JOIN network_profiles n ON n.school_id = m.institution_id WHERE m.status = 'active' AND COALESCE(NULLIF(n.district, ''), n.town) = $2),
			(SELECT count(*) FROM institutions_institution i JOIN network_profiles n ON n.school_id = i.id WHERE i.is_active AND i.country_code = $1 AND COALESCE(NULLIF(n.district, ''), n.town) = $2)`,
			m.Code, d.Name).Scan(&people, &there); err != nil {
			return err
		}
		if err := errors.Join(carry("district_users", d.Name, max(0, scaled(users, d.Share)-people)), carry("district_schools", d.Name, max(0, scaled(m.Schools, d.Share)-there))); err != nil {
			return err
		}
	}
	return nil
}

// storeReadings stores a day of each cell's minutes, the last a minute ago.
func (g *growthSeeder) storeReadings(ctx context.Context) error {
	last := g.now.UTC().Truncate(time.Minute)
	var rows [][]any
	for _, c := range g.regions.Evidence.Cells {
		for i := range cellDay {
			took := float64(c.Latency)
			if i >= cellSteady {
				took *= 1 + cellSwing*math.Sin(float64(i)/90)
			}
			failed := (i+1)*c.Requests*c.Failing/1000 - i*c.Requests*c.Failing/1000
			rows = append(rows, []any{c.Cell, last.Add(-time.Duration(i) * time.Minute), c.Requests, int64(math.Round(took * float64(c.Requests))), failed})
		}
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"cell_readings"}, []string{"cell", "at", "requests", "total_ms", "failed"}, pgx.CopyFromRows(rows)); err != nil {
		return fmt.Errorf("the cells' readings: %w", err)
	}
	return nil
}
