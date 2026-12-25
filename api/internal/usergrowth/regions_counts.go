package usergrowth

import (
	"context"
	"fmt"
	"math"
	"slices"

	"github.com/jackc/pgx/v5"
)

const (
	// keptDay is the day the Regions page compares countries' retention on, and keptJudged how long after joining it is
	// judged: a week later, as the Retention page does.
	keptDay    = 30
	keptJudged = keptDay + 6
	// What Maple brought forward from before it kept these by country.
	schoolsMeasure         = "schools"
	mrrMeasure             = "mrr"
	districtUsersMeasure   = "district_users"
	districtSchoolsMeasure = "district_schools"
)

// currencies are the countries' own.
var currencies = map[string]string{
	"UG": "UGX", "KE": "KES", "TZ": "TZS", "RW": "RWF", "NG": "NGN", "GH": "GHS", "ZA": "ZAR", "GB": "GBP",
}

// regionCounts is what the analytics service is told: how many people, and nobody's name.
type regionCounts struct {
	Countries []countryTally `json:"countries"`
}

type countryTally struct {
	Code     string `json:"code"`
	Users    int64  `json:"users"`
	Joined   int64  `json:"joined"`
	Before   int64  `json:"before"`
	Trialled int64  `json:"trialled"`
	Paid     int64  `json:"paid"`
	Judged   int64  `json:"judged"`
	Kept     int64  `json:"kept"`
	MRRUGX   int64  `json:"mrr_ugx"`
}

func cellOf(country string) string {
	for cell, countries := range cells {
		if slices.Contains(countries, country) {
			return cell
		}
	}
	return ""
}

// readCountries counts the people and schools of every country anyone on Maple is in.
func (h *Handler) readCountries(ctx context.Context, win dayWindow, out *Regions, counts *regionCounts) error {
	var a arguments
	through, days := a.add(win.through), a.add(win.days)
	// Everyone on Maple now, and who and which schools joined in the days up to now, as User Management counts them.
	from, before := a.add(h.now().AddDate(0, 0, -win.days)), a.add(h.now().AddDate(0, 0, -2*win.days))
	free, judged, mark := a.add(monthLength), a.add(keptJudged), a.add(keptDay)
	rows, err := h.pool.Query(ctx, `WITH pays AS MATERIALIZED (
			SELECT p.user_id FROM account_first_payments p
			UNION SELECT m.user_id FROM institutions_institutionmembership m
				JOIN access_subscriptions s ON s.payer = 'school' AND s.school_id = m.institution_id AND s.plan_id IS NOT NULL
					AND s.cancelled_on IS NULL AND s.paid_until >= `+through+`::date
				WHERE m.status = 'active'),
		seen AS MATERIALIZED (SELECT user_id, max(day) AS last FROM user_activity_days GROUP BY user_id),
		began AS (SELECT min(day) AS day FROM user_activity_days),
		people AS (SELECT u.country_code AS code, u.role, u.is_active, u.email_verified, u.verified_at, u.date_joined AS at, `+joinedDay+` AS joined,
				p.user_id IS NOT NULL AS pays, s.last
			FROM accounts_user u LEFT JOIN pays p ON p.user_id = u.id LEFT JOIN seen s ON s.user_id = u.id
			WHERE u.country_code <> ''),
		schools AS (SELECT country_code AS code, count(*) AS n, count(*) FILTER (WHERE created_at > `+from+`) AS fresh
			FROM institutions_institution WHERE is_active GROUP BY 1),
		carried AS (SELECT country AS code, sum(amount) AS n, sum(amount) FILTER (WHERE day > (`+from+` AT TIME ZONE 'Africa/Nairobi')::date) AS fresh FROM growth_history WHERE measure = '`+schoolsMeasure+`' GROUP BY 1)
		SELECT p.code, count(*),
			count(*) FILTER (WHERE p.role = 'student' AND p.is_active AND p.email_verified),
			count(*) FILTER (WHERE p.role = 'teacher' AND p.is_active AND p.verified_at IS NOT NULL),
			(COALESCE(max(s.n), 0) + COALESCE(max(c.n), 0))::bigint, (COALESCE(max(s.fresh), 0) + COALESCE(max(c.fresh), 0))::bigint,
			count(*) FILTER (WHERE p.at > `+from+`), count(*) FILTER (WHERE p.at <= `+from+` AND p.at > `+before+`),
			count(*) FILTER (WHERE p.role IN ('student', 'teacher') AND p.joined <= `+through+`::date - `+free+`::int),
			count(*) FILTER (WHERE p.role IN ('student', 'teacher') AND p.joined <= `+through+`::date - `+free+`::int AND p.pays),
			count(*) FILTER (WHERE p.joined <= `+through+`::date - `+judged+`::int AND p.joined > `+through+`::date - `+judged+`::int - `+days+`::int AND p.joined >= b.day),
			count(*) FILTER (WHERE p.joined <= `+through+`::date - `+judged+`::int AND p.joined > `+through+`::date - `+judged+`::int - `+days+`::int AND p.joined >= b.day
				AND p.last - p.joined >= `+mark+`::int)
		FROM people p CROSS JOIN began b LEFT JOIN schools s USING (code) LEFT JOIN carried c USING (code)
		GROUP BY p.code ORDER BY 2 DESC, 1`, a.list...)
	if err != nil {
		return fmt.Errorf("countries: %w", err)
	}
	out.Countries, counts.Countries = []CountryCounts{}, []countryTally{}
	var c CountryCounts
	var t countryTally
	if _, err := pgx.ForEachRow(rows, []any{&c.Code, &c.Users, &c.ActiveLearners, &c.Teachers, &c.Schools, &c.SchoolsJoined, &c.Joined,
		&t.Before, &t.Trialled, &t.Paid, &t.Judged, &t.Kept}, func() error {
		c.Cell, c.Currency, c.Districts = cellOf(c.Code), currencies[c.Code], []DistrictCounts{}
		t.Code, t.Users, t.Joined = c.Code, c.Users, c.Joined
		if c.Cell == diasporaCell {
			out.Diaspora += c.Users
		}
		out.Countries, counts.Countries = append(out.Countries, c), append(counts.Countries, t)
		return nil
	}); err != nil {
		return fmt.Errorf("countries: %w", err)
	}
	return nil
}

// readRevenue is each country's monthly recurring revenue, as Subscriptions counts it: the monthly price of every plan
// someone or a school there still pays for or owes, and what was brought forward.
func (h *Handler) readRevenue(ctx context.Context, out *Regions, counts *regionCounts) error {
	rows, err := h.pool.Query(ctx, `SELECT currency, per_ugx::float8 FROM maple_fx_rates`)
	if err != nil {
		return fmt.Errorf("exchange rates: %w", err)
	}
	rates := map[string]float64{}
	var currency string
	var rate float64
	if _, err := pgx.ForEachRow(rows, []any{&currency, &rate}, func() error { rates[currency] = rate; return nil }); err != nil {
		return fmt.Errorf("exchange rates: %w", err)
	}
	today := h.now().In(eat)
	rows, err = h.pool.Query(ctx, `SELECT code, sum(ugx)::bigint FROM (
			SELECT COALESCE(u.country_code, i.country_code) AS code, p.monthly_minor AS ugx FROM access_subscriptions s
			JOIN access_plans p ON p.id = s.plan_id AND (p.per_school OR p.payer = 'learner')
			LEFT JOIN accounts_user u ON u.id = s.user_id LEFT JOIN institutions_institution i ON i.id = s.school_id
			WHERE s.payer IN ('school', 'learner') AND s.cancelled_on IS NULL
				AND (s.failed_attempts > 0 OR s.paid_until >= $1::date OR s.trial_start + interval '1 month' <= $1::date)
			UNION ALL SELECT country, amount FROM growth_history WHERE measure = '`+mrrMeasure+`') x GROUP BY code`, today)
	if err != nil {
		return fmt.Errorf("revenue: %w", err)
	}
	var code string
	var ugx int64
	rates["UGX"] = 1
	in := func(currency string) *int64 {
		per, ok := rates[currency]
		if !ok {
			return nil
		}
		v := int64(math.Round(float64(ugx) * per))
		return &v
	}
	if _, err := pgx.ForEachRow(rows, []any{&code, &ugx}, func() error {
		i := slices.IndexFunc(out.Countries, func(c CountryCounts) bool { return c.Code == code })
		if i < 0 {
			return nil
		}
		c := &out.Countries[i]
		c.MRRUGX, c.MRRUSD, c.MRRLocal = ugx, in("USD"), in(c.Currency)
		counts.Countries[i].MRRUGX = ugx
		return nil
	}); err != nil {
		return fmt.Errorf("revenue: %w", err)
	}
	return nil
}

// readDistricts counts people by the district their school gives, since Maple asks nobody where they live.
func (h *Handler) readDistricts(ctx context.Context, out *Regions) error {
	rows, err := h.pool.Query(ctx, `SELECT code, name, sum(users)::bigint, sum(schools)::bigint FROM (
			SELECT i.country_code AS code, COALESCE(NULLIF(n.district, ''), n.town) AS name, 0 AS users, 1 AS schools
			FROM institutions_institution i JOIN network_profiles n ON n.school_id = i.id WHERE i.is_active
			UNION ALL
			SELECT u.country_code, COALESCE(NULLIF(n.district, ''), n.town), 1, 0
			FROM (SELECT DISTINCT ON (user_id) user_id, institution_id FROM institutions_institutionmembership WHERE status = 'active' ORDER BY user_id, id) m
			JOIN accounts_user u ON u.id = m.user_id JOIN network_profiles n ON n.school_id = m.institution_id
			UNION ALL
			SELECT country, item, CASE WHEN measure = '`+districtUsersMeasure+`' THEN amount ELSE 0 END, CASE WHEN measure = '`+districtSchoolsMeasure+`' THEN amount ELSE 0 END
			FROM growth_history WHERE measure IN ('`+districtUsersMeasure+`', '`+districtSchoolsMeasure+`')) x
		WHERE name <> '' GROUP BY 1, 2 ORDER BY 1, 3 DESC, 4 DESC, 2`)
	if err != nil {
		return fmt.Errorf("districts: %w", err)
	}
	var code string
	var d DistrictCounts
	if _, err := pgx.ForEachRow(rows, []any{&code, &d.Name, &d.Users, &d.Schools}, func() error {
		if i := slices.IndexFunc(out.Countries, func(c CountryCounts) bool { return c.Code == code }); i >= 0 {
			out.Countries[i].Districts = append(out.Countries[i].Districts, d)
		}
		return nil
	}); err != nil {
		return fmt.Errorf("districts: %w", err)
	}
	return nil
}
