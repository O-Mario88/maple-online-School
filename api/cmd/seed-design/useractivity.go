package main

// Maple Command › Users & Growth › Engagement as the design draws it (mock commandCenter.engagement): the days and
// minutes of the people User Management's seeder stored, the class each learner chose, assessed mastery for the
// learners of the effort chart, and what teachers and families did before Maple kept it. Every figure on the page is
// then counted from these.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	// staffMonths is how many 30-day months of teachers' and families' history there are: a term and the one before.
	staffMonths = 9
	staffShrink = 0.97
	// schoolShare is the part of teaching and family activity that belongs to schools.
	schoolShare = 0.7
	// daysEnd is the hour a finished day's last report is stored at.
	daysEnd      = 20
	masterySkill = "design-sample"
)

type staffFigure struct {
	Measure string `json:"measure"`
	Item    string `json:"item"`
	Now     int    `json:"now"`
	Before  int    `json:"before"`
}

type engagementSample struct {
	Evidence struct {
		Activity activitySample `json:"activity"`
		Learners [][2]int       `json:"learners"`
		Staff    []staffFigure  `json:"staff"`
	} `json:"evidence"`
}

func engagementFromExport(pages pagesExport) (engagementSample, error) {
	var center struct {
		Engagement engagementSample `json:"engagement"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return engagementSample{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Engagement.Evidence
	if e.Activity.Monthly == 0 || len(e.Learners) == 0 || len(e.Staff) == 0 {
		return center.Engagement, errors.New("the Engagement sample has no activity, learners or staff figures")
	}
	return center.Engagement, nil
}

// through is the last full day in East Africa.
func (g *growthSeeder) through() time.Time {
	t := g.now.In(eat)
	return time.Date(t.Year(), t.Month(), t.Day()-1, 0, 0, 0, 0, time.UTC)
}

// storeActivity returns how many days of use it stored.
func (g *growthSeeder) storeActivity(ctx context.Context, s engagementSample, r retentionSample) (int, error) {
	recent, longer, err := g.whoComes(ctx)
	if err != nil {
		return 0, err
	}
	use := s.Evidence.Activity
	use.SchoolKept = r.Evidence.SchoolKept
	users, err := planActivity(use, recent, longer)
	if err != nil {
		return 0, err
	}
	if err := g.settleTerms(ctx, users, r.Evidence.Terms); err != nil {
		return 0, err
	}
	learners, err := g.learners(ctx)
	if err != nil {
		return 0, err
	}
	why, err := whyLeft(users, learners, r.Evidence.Reasons)
	if err != nil {
		return 0, err
	}
	if err := g.storeWhyLeft(ctx, users, why); err != nil {
		return 0, err
	}
	if err := g.storePayments(ctx, users, why, r.Evidence.Trials); err != nil {
		return 0, err
	}
	if err := g.chooseClasses(ctx); err != nil {
		return 0, err
	}
	if err := g.storeMastery(ctx, users, s.Evidence.Learners); err != nil {
		return 0, err
	}
	n, err := g.storeDays(ctx, users, why)
	if err != nil {
		return 0, err
	}
	return n, g.storeStaff(ctx, s.Evidence.Staff)
}

// whoComes are the people with a confirmed address: those the plan follows from their first day, and the rest,
// whoever signed in last first.
func (g *growthSeeder) whoComes(ctx context.Context) (recent, longer []activePerson, err error) {
	rows, err := g.tx.Query(ctx, `SELECT id, $1::date - (date_joined AT TIME ZONE 'Africa/Nairobi')::date, email LIKE '%' || $2,
			EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.status = 'active') FROM accounts_user u
		WHERE email_verified AND is_active ORDER BY last_login DESC NULLS LAST, id`, g.through(), growthPeopleEmail)
	if err != nil {
		return nil, nil, fmt.Errorf("who uses Maple: %w", err)
	}
	var id int64
	var joined int
	var bulk, school bool
	_, err = pgx.ForEachRow(rows, []any{&id, &joined, &bulk, &school}, func() error {
		p := activePerson{id: id, joined: joined, bulk: bulk, school: school}
		if joined < recentDays {
			recent = append(recent, p)
		} else {
			longer = append(longer, p)
		}
		return nil
	})
	if err != nil {
		return nil, nil, fmt.Errorf("who uses Maple: %w", err)
	}
	return recent, longer, nil
}

// chooseClasses gives made-up learners the class they learn in: Kenya's curriculum in Kenya, Uganda's in Uganda, and
// elsewhere either, since a learner may follow a curriculum from another country.
func (g *growthSeeder) chooseClasses(ctx context.Context) error {
	_, err := g.tx.Exec(ctx, `WITH c AS (SELECT c.id, l.track_id, t.code AS country, row_number() OVER (PARTITION BY l.track_id ORDER BY c.id) - 1 AS n, count(*) OVER (PARTITION BY l.track_id) AS of
			FROM curriculum_classlevel c JOIN curriculum_educationlevel l ON l.id = c.level_id JOIN curriculum_curriculumtrack k ON k.id = l.track_id AND k.status = 'published'
			JOIN curriculum_country t ON t.id = k.country_id WHERE l.name <> 'Nursery')
		INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT u.id, c.track_id, c.id FROM accounts_user u JOIN c ON c.country = CASE WHEN u.country_code IN ('UG', 'KE') THEN u.country_code WHEN u.id % 3 = 0 THEN 'KE' ELSE 'UG' END
			AND c.n = (u.id / 3) % c.of
		WHERE u.role = 'student' AND u.email LIKE '%' || $1 ON CONFLICT DO NOTHING`, growthPeopleEmail)
	if err != nil {
		return fmt.Errorf("learners' classes: %w", err)
	}
	return nil
}

// storeMastery picks learners outside the sample's schools for the effort chart, those already nearest its minutes,
// stores what each has mastered and makes their month's minutes the chart's.
func (g *growthSeeder) storeMastery(ctx context.Context, users []activeUser, chart [][2]int) error {
	rows, err := g.tx.Query(ctx, `SELECT id FROM accounts_user u WHERE role = 'student' AND email LIKE '%' || $1
		AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id)`, growthPeopleEmail)
	if err != nil {
		return fmt.Errorf("learners to assess: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("learners to assess: %w", err)
	}
	picked, err := matchMinutes(users, ids, chart)
	if err != nil {
		return err
	}
	for id, mastery := range picked {
		status := "developing"
		if mastery >= 80 {
			status = "mastered"
		}
		if _, err := g.tx.Exec(ctx, `INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, status, evidence_sufficiency, latest_evidence_at)
			VALUES ($1, $2, 'mathematics', $3, $4, 'sufficient', $5)`, id, masterySkill, mastery, status, g.now.AddDate(0, 0, -2)); err != nil {
			return fmt.Errorf("mastery of %d: %w", id, err)
		}
	}
	return nil
}

// matchMinutes finds a learner for each of the chart's points and scales the minutes of their last 30 days to it. It
// answers each one's mastery.
func matchMinutes(users []activeUser, learners []int64, chart [][2]int) (map[int64]int, error) {
	may := make(map[int64]bool, len(learners))
	for _, id := range learners {
		may[id] = true
	}
	type learner struct{ user, minutes int }
	var list []learner
	for i, u := range users {
		if m := monthMinutes(u); may[u.id] && m > 0 {
			list = append(list, learner{i, m})
		}
	}
	if len(list) < len(chart) {
		return nil, fmt.Errorf("%d learners studied and the chart has %d", len(list), len(chart))
	}
	slices.SortStableFunc(list, func(a, b learner) int { return b.minutes - a.minutes })
	points := slices.Clone(chart)
	slices.SortStableFunc(points, func(a, b [2]int) int { return b[0] - a[0] })
	picked, next := make(map[int64]int, len(points)), 0
	for i, x := range points {
		for list[next].minutes > x[0] && len(list)-next > len(points)-i {
			next++
		}
		u := &users[list[next].user]
		scaleMonth(u, list[next].minutes, x[0])
		picked[u.id] = x[1]
		next++
	}
	return picked, nil
}

func monthMinutes(u activeUser) int {
	total := 0
	for _, d := range u.days {
		if d.day >= 0 && d.day < blockDays {
			for _, m := range d.minutes {
				total += m
			}
		}
	}
	return total
}

// scaleMonth stretches a person's minutes over the last 30 days from one total to another.
func scaleMonth(u *activeUser, from, to int) {
	seen, given := 0, 0
	days := slices.Clone(u.days)
	for i := range days {
		if days[i].day < 0 || days[i].day >= blockDays {
			continue
		}
		for k, m := range days[i].minutes {
			seen += m
			days[i].minutes[k] = seen*to/from - given
			given = seen * to / from
		}
	}
	u.days = days
}

// storeDays copies the plan's days into the table the app reports to.
func (g *growthSeeder) storeDays(ctx context.Context, users []activeUser, why map[int64]string) (int, error) {
	columns := []string{"user_id", "day", "platform"}
	for _, k := range []string{"reading", "video", "live", "practice", "squads"} {
		columns = append(columns, k+"_min", k+"_visits")
	}
	columns = append(columns, "missed_min", "seen_at")
	through, now := g.through(), g.now
	user, day := 0, 0
	n, err := g.tx.CopyFrom(ctx, pgx.Identifier{"user_activity_days"}, columns, pgx.CopyFromFunc(func() ([]any, error) {
		for user < len(users) && day == len(users[user].days) {
			user, day = user+1, 0
		}
		if user == len(users) {
			return nil, nil
		}
		u, d := users[user], users[user].days[day]
		day++
		date := through.AddDate(0, 0, -d.day)
		seen := time.Date(date.Year(), date.Month(), date.Day(), daysEnd, 0, 0, 0, eat)
		if d.day == activityToday {
			seen = now.Add(-time.Hour)
		}
		row := []any{u.id, pgtype.Date{Time: date, Valid: true}, platformOf(u.id)}
		for k := range productCount {
			row = append(row, int16(d.minutes[k]), int16(d.visits[k]))
		}
		missed := int16(0)
		if day == 1 && why[u.id] == "access" {
			missed = cutOff
		}
		return append(row, missed, seen), nil
	}))
	if err != nil {
		return 0, fmt.Errorf("store people's days: %w", err)
	}
	return int(n), nil
}

// platformOf is what a person uses Maple on: most a phone, many a browser.
func platformOf(id int64) string {
	switch n := id * 7 % 20; {
	case n < 10:
		return "android"
	case n < 17:
		return "web"
	default:
		return "ios"
	}
}

// storeStaff brings forward teaching and family activity day by day, divided between the countries by their people and
// between schools and independent teaching.
func (g *growthSeeder) storeStaff(ctx context.Context, figures []staffFigure) error {
	type place struct {
		country, context string
		share            float64
	}
	var places []place
	people := 0
	for _, c := range g.s.Countries {
		people += c.Users
	}
	for _, c := range g.s.Countries {
		part := float64(c.Users) / float64(people)
		places = append(places, place{c.Code, "school", part * schoolShare}, place{c.Code, "independent", part * (1 - schoolShare)})
	}
	var rows [][]any
	through := g.through()
	for _, f := range figures {
		for m := range staffMonths {
			total := f.Now
			if m > 0 {
				total = scaled(f.Before, math.Pow(staffShrink, float64(m-1)))
			}
			seen, given := 0.0, 0
			for d := range blockDays {
				for _, x := range places {
					seen += x.share / blockDays
					upTo := int(math.Round(seen * float64(total)))
					if amount := upTo - given; amount > 0 {
						rows = append(rows, []any{f.Measure, through.AddDate(0, 0, -m*blockDays-d), x.country, x.context, f.Item, int64(amount)})
					}
					given = upTo
				}
			}
			if given != total {
				return fmt.Errorf("%s %s: %d of %d placed", f.Measure, f.Item, given, total)
			}
		}
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"growth_history"}, strings.Fields("measure day country context item amount"), pgx.CopyFromRows(rows)); err != nil {
		return fmt.Errorf("teachers' and families' history: %w", err)
	}
	return nil
}
