package usergrowth

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// awayDays is how long without coming makes someone gone.
	awayDays = monthLength
	// trialDays is a free month and the fortnight after it, when paying is judged.
	trialDays = 45
	// cutOffMinutes is how much of someone's last week Maple couldn't be reached before that is why they left.
	cutOffMinutes = 3
	termMonths    = 3
	// termsRead are the page's four terms and the one a year before the last.
	termsRead = 5
	// termSettles is how far into a term those coming back are counted.
	termSettles = monthLength
	termMeasure = "term_return"
)

// joinedDay is the East African day an account was made.
const joinedDay = "(u.date_joined AT TIME ZONE 'Africa/Nairobi')::date"

// retentionCounts is what the analytics service is told: how many people, and nobody's name.
type retentionCounts struct {
	Days    int    `json:"days"`
	Through string `json:"through"`
	Began   string `json:"began"`
	By      string `json:"by"`
	Span    string `json:"span"`
	// People are [joined days ago, last seen days ago, at a school, how many].
	People []cohortGroup `json:"people"`
	Churn  churnCount    `json:"churn"`
	// Trials are [days before the last sign-ups to be judged, how many, how many paid].
	Trials  [][3]int64    `json:"trials"`
	Terms   []termCount   `json:"terms"`
	Reasons []reasonCount `json:"reasons"`
}

type cohortGroup [4]any

// churnCount is everyone gone in the period (Lost), and of the Base active as it began how many are Gone.
type churnCount struct {
	Base int64 `json:"base"`
	Gone int64 `json:"gone"`
	Lost int64 `json:"lost"`
}

type termCount struct {
	Start    string `json:"start"`
	Eligible int64  `json:"eligible"`
	Returned int64  `json:"returned"`
}

type reasonCount struct {
	Key    string `json:"key"`
	People int64  `json:"people"`
}

// cohortStarts are the day each person's cohort is counted from, of those whose every day since is kept.
var cohortStarts = map[string]string{
	"signup": `SELECT u.id, ` + joinedDay + ` AS began FROM accounts_user u WHERE ` + joinedDay + ` >= %[1]s::date`,
	"lesson": `SELECT a.user_id, min(a.day) FROM user_activity_days a JOIN accounts_user u ON u.id = a.user_id
		WHERE a.video_visits + a.live_visits > 0 AND ` + joinedDay + ` >= %[1]s::date GROUP BY a.user_id`,
	"paid": `SELECT p.user_id, p.paid_on FROM account_first_payments p WHERE p.paid_on >= %[1]s::date`,
}

func (h *Handler) readCohorts(ctx context.Context, seg segment, win dayWindow, basis string, began time.Time, counts *retentionCounts) error {
	var a arguments
	through := a.add(win.through)
	starts := fmt.Sprintf(cohortStarts[basis], a.add(began))
	rows, err := h.pool.Query(ctx, `WITH s (id, began) AS MATERIALIZED (`+starts+`)
		SELECT `+through+`::date - s.began, `+through+`::date - GREATEST(s.began, l.day), `+memberOf("s.id", "")+`, count(*)
		FROM s LEFT JOIN LATERAL (SELECT day FROM user_activity_days d WHERE d.user_id = s.id ORDER BY day DESC LIMIT 1) l ON true
		WHERE s.began <= `+through+`::date`+seg.people("s.id", &a)+` GROUP BY 1, 2, 3`, a.list...)
	if err != nil {
		return fmt.Errorf("cohorts by %s: %w", basis, err)
	}
	counts.People = []cohortGroup{}
	var joined, last int
	var school bool
	var n int64
	if _, err = pgx.ForEachRow(rows, []any{&joined, &last, &school, &n}, func() error {
		counts.People = append(counts.People, cohortGroup{joined, last, school, n})
		return nil
	}); err != nil {
		return fmt.Errorf("cohorts by %s: %w", basis, err)
	}
	return nil
}

// lostSQL is everyone whose last day is 30 days or more ago, and became so within the window.
const lostSQL = `SELECT u.id, l.day AS last FROM accounts_user u
	JOIN LATERAL (SELECT day FROM user_activity_days d WHERE d.user_id = u.id ORDER BY day DESC LIMIT 1) l ON true
	WHERE l.day <= %[1]s::date - %[3]d AND l.day > %[1]s::date - %[3]d - %[2]s::int`

func lost(through, days string) string { return fmt.Sprintf(lostSQL, through, days, awayDays) }

// readChurn counts who joined, who came back and who left. Someone away since before Maple kept days came back too, if
// it has kept them long enough to say.
func (h *Handler) readChurn(ctx context.Context, seg segment, win dayWindow, began time.Time, out *Retention, counts *retentionCounts) error {
	var a arguments
	through, days := a.add(win.through), a.add(win.days)
	first, away := a.add(began), a.add(awayDays)
	from := "(" + through + "::date - " + days + "::int + 1)"
	where := func(column string) string { return seg.people(column, &a) }
	err := h.pool.QueryRow(ctx, `WITH lost AS (`+lost(through, days)+where("u.id")+`),
		base AS (SELECT DISTINCT d.user_id AS id FROM user_activity_days d WHERE d.day < `+from+` AND d.day >= `+from+` - `+away+`::int`+where("d.user_id")+`),
		here AS (SELECT d.user_id AS id, min(d.day) AS came FROM user_activity_days d WHERE d.day >= `+from+` AND d.day <= `+through+`::date`+where("d.user_id")+` GROUP BY 1),
		back AS (SELECT 1 FROM here h JOIN accounts_user u ON u.id = h.id
			LEFT JOIN LATERAL (SELECT day FROM user_activity_days d WHERE d.user_id = h.id AND d.day < h.came ORDER BY day DESC LIMIT 1) l ON true
			WHERE COALESCE(h.came - l.day > `+away+`::int, `+joinedDay+` < h.came - `+away+`::int AND `+first+`::date <= h.came - `+away+`::int))
		SELECT (SELECT count(*) FROM accounts_user u WHERE `+joinedDay+` BETWEEN `+from+` AND `+through+`::date`+where("u.id")+`),
			(SELECT count(*) FROM back), (SELECT count(*) FROM lost), (SELECT count(*) FROM base),
			(SELECT count(*) FROM base WHERE id IN (SELECT id FROM lost))`, a.list...).
		Scan(&out.New, &out.Returned, &counts.Churn.Lost, &counts.Churn.Base, &counts.Churn.Gone)
	if err != nil {
		return fmt.Errorf("churn: %w", err)
	}
	out.Lost = counts.Churn.Lost
	out.Net = out.New + out.Returned - out.Lost
	return nil
}

// readReasons says where each person who left had got to, the plainest sign first: a payment that didn't go through, an
// assignment begun and never handed in, Maple out of reach in their last week, or never having joined a class.
func (h *Handler) readReasons(ctx context.Context, seg segment, win dayWindow, counts *retentionCounts) error {
	var a arguments
	through, days := a.add(win.through), a.add(win.days)
	rows, err := h.pool.Query(ctx, `WITH l AS MATERIALIZED (`+lost(through, days)+seg.people("u.id", &a)+`)
		SELECT CASE
			WHEN EXISTS (SELECT 1 FROM access_pass_orders o WHERE o.learner_id = l.id AND o.status <> 'paid')
				AND NOT EXISTS (SELECT 1 FROM account_first_payments p WHERE p.user_id = l.id) THEN 'checkout'
			WHEN EXISTS (SELECT 1 FROM learner_work_drafts d WHERE d.student_id = l.id) THEN 'assignment'
			WHEN EXISTS (SELECT 1 FROM user_activity_days d WHERE d.user_id = l.id AND d.day > l.last - `+a.add(weekLength)+`::int AND d.missed_min >= `+a.add(cutOffMinutes)+`::int) THEN 'access'
			WHEN NOT EXISTS (SELECT 1 FROM user_activity_days d WHERE d.user_id = l.id AND d.live_visits > 0)
				AND NOT EXISTS (SELECT 1 FROM b2c_live_attendance b WHERE b.user_id = l.id) THEN 'class'
			ELSE '' END, count(*) FROM l GROUP BY 1`, a.list...)
	if err != nil {
		return fmt.Errorf("why people left: %w", err)
	}
	if counts.Reasons, err = pgx.CollectRows(rows, pgx.RowToStructByPos[reasonCount]); err != nil {
		return fmt.Errorf("why people left: %w", err)
	}
	return nil
}

// readTrials counts who paid after a free month, by the day they signed up. It goes back no further than the first
// payment Maple kept, and leaves out schools' people, whose school pays.
func (h *Handler) readTrials(ctx context.Context, seg segment, win dayWindow, counts *retentionCounts) error {
	var a arguments
	last := a.add(win.through.AddDate(0, 0, -trialDays))
	rows, err := h.pool.Query(ctx, `WITH s AS MATERIALIZED (SELECT u.id, `+joinedDay+` AS joined FROM accounts_user u
			WHERE u.role IN ('student', 'teacher') AND `+joinedDay+` <= `+last+`::date AND `+joinedDay+` > `+last+`::date - `+a.add(2*win.days)+`::int
				AND `+joinedDay+` >= (SELECT min(paid_on) FROM account_first_payments)`+seg.people("u.id", &a)+`)
		SELECT (`+last+`::date - s.joined)::bigint, count(*), count(*) FILTER (WHERE p.paid_on <= s.joined + `+a.add(trialDays)+`::int)
		FROM s LEFT JOIN account_first_payments p ON p.user_id = s.id WHERE NOT `+memberOf("s.id", "")+` GROUP BY 1`, a.list...)
	if err != nil {
		return fmt.Errorf("free months: %w", err)
	}
	counts.Trials, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) ([3]int64, error) {
		var x [3]int64
		return x, row.Scan(&x[0], &x[1], &x[2])
	})
	if err != nil {
		return fmt.Errorf("free months: %w", err)
	}
	return nil
}

// termStarts are the first days of the last terms, oldest first: the quarters of the year, since countries' own terms
// differ. The present one is among them once its people have had a month to come back.
func termStarts(through time.Time) []time.Time {
	last := time.Date(through.Year(), (through.Month()-1)/termMonths*termMonths+1, 1, 0, 0, 0, 0, time.UTC)
	if through.Before(last.AddDate(0, 0, termSettles)) {
		last = last.AddDate(0, -termMonths, 0)
	}
	out := make([]time.Time, termsRead)
	for i := range out {
		out[i] = last.AddDate(0, -termMonths*(termsRead-1-i), 0)
	}
	return out
}

// readTerms counts the schools' people of each term and those who came back in the next: from people's days where the
// term before is all kept, and otherwise from what Maple brought forward, which knows countries and nothing else.
func (h *Handler) readTerms(ctx context.Context, seg segment, win dayWindow, began time.Time, counts *retentionCounts) error {
	counts.Terms = []termCount{}
	if seg.context == "independent" {
		return nil
	}
	seg.context = "school"
	for _, start := range termStarts(win.through) {
		t := termCount{Start: start.Format(time.DateOnly)}
		before := start.AddDate(0, -termMonths, 0)
		var a arguments
		var sql string
		switch {
		case !before.Before(began):
			sql = `SELECT count(*), count(*) FILTER (WHERE EXISTS (SELECT 1 FROM user_activity_days d WHERE d.user_id = u.id AND d.day >= ` + a.add(start) + `::date AND d.day < ` + a.add(start.AddDate(0, termMonths, 0)) + `::date))
				FROM accounts_user u WHERE EXISTS (SELECT 1 FROM user_activity_days d WHERE d.user_id = u.id AND d.day >= ` + a.add(before) + `::date AND d.day < ` + a.add(start) + `::date)` + seg.people("u.id", &a)
		case seg.onlyCountries():
			sql = `SELECT COALESCE(sum(amount) FILTER (WHERE item = 'eligible'), 0)::bigint, COALESCE(sum(amount) FILTER (WHERE item = 'returned'), 0)::bigint
				FROM growth_history WHERE measure = ` + a.add(termMeasure) + ` AND day = ` + a.add(start) + `::date`
			if seg.countries != nil {
				sql += " AND country = ANY(" + a.add(seg.countries) + ")"
			}
		default:
			counts.Terms = append(counts.Terms, t)
			continue
		}
		if err := h.pool.QueryRow(ctx, sql, a.list...).Scan(&t.Eligible, &t.Returned); err != nil {
			return fmt.Errorf("term from %s: %w", t.Start, err)
		}
		counts.Terms = append(counts.Terms, t)
	}
	return nil
}

// onlyCountries is whether nothing but where people are narrows the segment, besides being at a school.
func (s segment) onlyCountries() bool {
	return s.school == 0 && strings.Join([]string{s.role, s.curriculum, s.class, s.platform, s.source, s.plan}, "") == ""
}
