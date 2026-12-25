package main

// Maple Command › Users & Growth › User Management as the design draws it (mock commandCenter.usersGrowth, Edwin's
// references of 21 Dec 2026): its eight people with their schools, plan, devices and history; enough made-up accounts
// beside everyone the other samples store for its counts by role and country; the visits its sign-up funnel counts;
// the accounts flagged for a look; and the free months that ended before Maple kept them. Every figure on the page is
// then counted from these. Nobody made up can sign in. It runs last, on what the other steps stored.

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
	growthPlan      = "school-pro"
	growthPlanPrice = 1_200_000
	growthPhotoDir  = "accounts/"
	schoolMembers   = 6_000
	// visitWindows are how many of the page's windows of sign-up visits there are: as long as people's days go back.
	visitWindows      = 6
	growthPhone       = "+256700000045"
	resolvedOutcome   = "Checked with the person; nothing wrong."
	trialHistoryDays  = 180
	growthPeopleEmail = "@people.design.maple.test"
)

type growthValue struct {
	Value int `json:"value"`
}

type growthPerson struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Role   string `json:"role"`
	School string `json:"school"`
	Status string `json:"status"`
	Joined string `json:"joined"`
	Signup string `json:"signup"`
}

type usersGrowthSample struct {
	Today   string `json:"today"`
	Schools []struct {
		Name     string `json:"name"`
		Pipeline string `json:"pipeline"`
		Pays     bool   `json:"pays"`
	} `json:"schools"`
	SchoolPlan string          `json:"schoolPlan"`
	People     []growthPerson  `json:"people"`
	Countries  []growthCountry `json:"countries"`
	Summary    struct {
		Roles    []roleCount   `json:"roles"`
		Flagged  growthValue   `json:"flagged"`
		Funnel   []growthStage `json:"funnel"`
		Stops    []growthShare `json:"stops"`
		Channels []growthShare `json:"channels"`
		Signups  struct {
			Value  int     `json:"value"`
			Change float64 `json:"change"`
		} `json:"signups"`
	} `json:"summary"`
	Evidence struct {
		VerifiedNow    float64 `json:"verifiedNow"`
		VerifiedBefore float64 `json:"verifiedBefore"`
		FlaggedBefore  int     `json:"flaggedBefore"`
		Trials         struct {
			Ended       int `json:"ended"`
			Paid        int `json:"paid"`
			EndedBefore int `json:"endedBefore"`
			PaidBefore  int `json:"paidBefore"`
		} `json:"trials"`
		FlagReasons []string `json:"flagReasons"`
	} `json:"evidence"`
	Person struct {
		ID         int64     `json:"id"`
		Photo      assetRef  `json:"photo"`
		LastSignIn time.Time `json:"last_sign_in"`
		Devices    []string  `json:"devices"`
		Billing    struct {
			Until string `json:"until"`
		} `json:"billing"`
		Events []struct {
			At     time.Time `json:"at"`
			Action string    `json:"action"`
		} `json:"events"`
	} `json:"person"`
}

func growthFromExport(pages pagesExport) (usersGrowthSample, error) {
	var center struct {
		UsersGrowth usersGrowthSample `json:"usersGrowth"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return usersGrowthSample{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	s := center.UsersGrowth
	if len(s.People) == 0 || len(s.Schools) == 0 || len(s.Countries) == 0 || len(s.Evidence.FlagReasons) == 0 || s.Person.ID != s.People[0].ID {
		return s, errors.New("the User Management sample has no people, schools, countries, reasons or opened person")
	}
	return s, nil
}

// growthSeeder stores the sample as of now. shift moves its days so its today is the seeder's.
type growthSeeder struct {
	tx      pgx.Tx
	s       usersGrowthSample
	regions regionsSample
	now     time.Time
	shift   int
	schools map[string]int64
}

// growthStored is how many accounts and visits the seeder made up, and how many days of use.
type growthStored struct{ accounts, visits, days int }

func seedUsersGrowth(s *seeder, pages pagesExport, appRoot string, now time.Time) (growthStored, error) {
	var stored growthStored
	sample, err := growthFromExport(pages)
	if err != nil {
		return stored, err
	}
	use, err := engagementFromExport(pages)
	if err != nil {
		return stored, err
	}
	stay, err := retentionFromExport(pages)
	if err != nil {
		return stored, err
	}
	where, err := regionsFromExport(pages)
	if err != nil {
		return stored, err
	}
	shift, err := dayShift(sample.Today, now)
	if err != nil {
		return stored, err
	}
	// Seeded before the hour the sample's day has reached, its day is yesterday.
	if sample.Person.LastSignIn.AddDate(0, 0, shift).After(now) {
		shift--
	}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		g := &growthSeeder{tx: tx, s: sample, regions: where, now: now, shift: shift, schools: map[string]int64{}}
		for _, step := range []func(context.Context) error{
			g.spreadJoins,
			g.storeSchools,
			g.storePeople,
			func(ctx context.Context) error { return g.openedPerson(ctx, appRoot) },
			func(ctx context.Context) (err error) { stored.accounts, err = g.storeBulk(ctx); return },
			func(ctx context.Context) (err error) { stored.visits, err = g.storeVisits(ctx); return },
			func(ctx context.Context) (err error) { stored.days, err = g.storeActivity(ctx, use, stay); return },
			g.storeRegions,
			g.linkVisits,
			g.storeFlags,
			g.storeTrials,
			g.markSample,
		} {
			if err := step(s.ctx); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return growthStored{}, err
	}
	// The directory's pages are chosen by index once the planner knows how many accounts there are.
	_, err = s.pool.Exec(s.ctx, `ANALYZE accounts_user, institutions_institutionmembership, signup_journeys, account_flags, user_activity_days, account_setups, growth_history, account_first_payments, access_pass_orders, learner_work_drafts, launch_waitlist, cell_readings`)
	return stored, err
}

func (g *growthSeeder) day(iso string) (time.Time, error) {
	t, err := time.ParseInLocation(time.DateOnly, iso, eat)
	if err != nil {
		return t, fmt.Errorf("the date %q: %w", iso, err)
	}
	return t.AddDate(0, 0, g.shift), nil
}

// storeSchools adds the sample's schools as tenants, each the pipeline's own row, and what those that pay hold.
func (g *growthSeeder) storeSchools(ctx context.Context) error {
	if _, err := g.tx.Exec(ctx, `INSERT INTO access_plans (id, payer, name, short, tier, monthly_minor, currency, blurb, features, icon, tint, popular, position, active)
		VALUES ($1, 'school', $2, $2, 'pro', $3, 'UGX', '', '{}', 'school', 'navy', false, 90, false)`, growthPlan, g.s.SchoolPlan, growthPlanPrice*accessMinor); err != nil {
		return fmt.Errorf("the plan %s: %w", g.s.SchoolPlan, err)
	}
	until, err := g.day(g.s.Person.Billing.Until)
	if err != nil {
		return err
	}
	for _, x := range g.s.Schools {
		var id int64
		if err := g.tx.QueryRow(ctx, `INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
			  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period)
			VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, $2, '[]', 'mixed', false) RETURNING id`, x.Name, g.now.AddDate(-1, 0, 0)).Scan(&id); err != nil {
			return fmt.Errorf("the school %s: %w", x.Name, err)
		}
		g.schools[x.Name] = id
		tag, err := g.tx.Exec(ctx, `UPDATE command_school_pipeline SET institution_id = $1 WHERE reference = $2 AND name = $3 AND stage = 'Active Tenant'`, id, x.Pipeline, x.Name)
		if err != nil {
			return fmt.Errorf("%s on the pipeline: %w", x.Name, err)
		}
		if tag.RowsAffected() != 1 {
			return fmt.Errorf("the pipeline has no active tenant %s called %s", x.Pipeline, x.Name)
		}
		if x.Pays {
			_, err = g.tx.Exec(ctx, `INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, paid_until, tier, billing, started_on, renews_on)
				VALUES ('school', $1, $2, $3, $4, 'pro', 'Monthly', $2, $4)`, id, until.AddDate(-1, 0, 0), growthPlan, until)
		} else {
			_, err = g.tx.Exec(ctx, `INSERT INTO access_subscriptions (payer, school_id, trial_start) VALUES ('school', $1, $2)`, id, g.now.AddDate(0, 0, -10))
		}
		if err != nil {
			return fmt.Errorf("what %s pays: %w", x.Name, err)
		}
	}
	return nil
}

// memberRoles is the role a person holds at their school; a guardian belongs to it through their child.
var memberRoles = map[string]string{"student": "student", "teacher": "class_teacher", "institution": "registrar"}

// spreadJoins spreads the people the other pages' samples stored, who would all have joined as the seeder ran, over the
// last three weeks, so no day has hundreds. The first of them, whom the samples sign in as, stay the newest: their
// free month has the longest to run.
func (g *growthSeeder) spreadJoins(ctx context.Context) error {
	rows, err := g.tx.Query(ctx, `SELECT id FROM accounts_user WHERE date_joined > $1 ORDER BY id`, g.now.AddDate(0, 0, -1))
	if err != nil {
		return fmt.Errorf("who joined today: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("who joined today: %w", err)
	}
	joined := make([]time.Time, len(ids))
	for n := range ids {
		joined[n] = spreadJoin(g.now, n, len(ids))
	}
	if _, err := g.tx.Exec(ctx, `UPDATE accounts_user u SET date_joined = x.joined
		FROM unnest($1::bigint[], $2::timestamptz[]) AS x(id, joined) WHERE x.id = u.id`, ids, joined); err != nil {
		return fmt.Errorf("spread who joined today: %w", err)
	}
	return nil
}

// spreadJoin is when the nth of the of people the samples stored joined: counted back from the start of the seeder's
// day in East Africa, not from the hour it runs, so every seed of the day gives everyone the same day (D-03).
func spreadJoin(now time.Time, n, of int) time.Time {
	y, m, d := now.In(eat).Date()
	began := time.Date(y, m, d, 0, 0, 0, 0, eat)
	return began.Add(-time.Duration(n) * joinsSpread * 24 * time.Hour / time.Duration(of))
}

// storePeople adds the sample's people, whoever is listed first having signed in last.
func (g *growthSeeder) storePeople(ctx context.Context) error {
	last := g.s.Person.LastSignIn.AddDate(0, 0, g.shift)
	for i, p := range g.s.People {
		joined, err := g.day(p.Joined)
		if err != nil {
			return err
		}
		seen := last.Add(-time.Duration(i) * time.Minute)
		joined = joined.Add(8 * time.Hour)
		if joined.After(seen) {
			joined = seen.Add(-time.Hour)
		}
		waiting := p.Status == "pending"
		guardian, born := "not_required", any(nil)
		if waiting {
			guardian, born = "pending", g.now.AddDate(-14, 0, 0)
		}
		if _, err := g.tx.Exec(ctx, `INSERT INTO accounts_user (id, password, is_superuser, email, full_name, country_code, role, whatsapp_opt_in,
			  is_active, is_staff, date_joined, email_verified, email_verified_at, last_login, guardian_status, date_of_birth)
			VALUES ($1, '!', false, $2, $3, 'UG', $4, false, true, false, $5, true, $5, $6, $7, $8)`,
			p.ID, p.Signup, p.Name, p.Role, joined, seen, guardian, born); err != nil {
			return fmt.Errorf("the account of %s: %w", p.Name, err)
		}
		school, ok := g.schools[p.School]
		if !ok {
			return fmt.Errorf("%s's school %q isn't in the sample", p.Name, p.School)
		}
		if p.Role == "parent" {
			err = g.storeChild(ctx, p, school, joined)
		} else {
			status := "active"
			if waiting {
				status = "pending"
			}
			err = g.join(ctx, p.ID, school, memberRoles[p.Role], status, joined)
		}
		if err != nil {
			return fmt.Errorf("%s at %s: %w", p.Name, p.School, err)
		}
	}
	return nil
}

func (g *growthSeeder) join(ctx context.Context, user, school int64, role, status string, at time.Time) error {
	_, err := g.tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id) VALUES ($1, $2, $3, $4, $5)`,
		role, status, at, school, user)
	return err
}

// storeChild gives a guardian the child who links them to the school.
func (g *growthSeeder) storeChild(ctx context.Context, p growthPerson, school int64, at time.Time) error {
	var child int64
	old := g.now.AddDate(0, 0, -90)
	if err := g.tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role, whatsapp_opt_in,
		  is_active, is_staff, date_joined, email_verified, email_verified_at)
		VALUES ('!', false, $1, $2, 'UG', 'student', false, true, false, $3, true, $3) RETURNING id`,
		fmt.Sprintf("child.of.%d%s", p.ID, growthPeopleEmail), "Joan M.", old).Scan(&child); err != nil {
		return fmt.Errorf("child: %w", err)
	}
	if err := g.join(ctx, child, school, "student", "active", old); err != nil {
		return fmt.Errorf("child's school: %w", err)
	}
	_, err := g.tx.Exec(ctx, `WITH s AS (INSERT INTO accounts_studentprofile (onboarding_status, user_id) VALUES ('active', $1) RETURNING id),
		p AS (INSERT INTO accounts_parentprofile (user_id) VALUES ($2) RETURNING id)
		INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
		SELECT 'mother', 'approved', $3, p.id, s.id FROM s, p`, child, p.ID, at)
	return err
}

// openedPerson adds what the page's panel shows of the first person: photo, two-step sign-in, devices and history.
func (g *growthSeeder) openedPerson(ctx context.Context, appRoot string) error {
	p := g.s.Person
	key := growthPhotoDir + "cmd-user-grace.jpg"
	if err := storeSiteAssets(ctx, g.tx, appRoot, map[string]string{key: p.Photo.Path}); err != nil {
		return err
	}
	last := p.LastSignIn.AddDate(0, 0, g.shift)
	if _, err := g.tx.Exec(ctx, `UPDATE accounts_user SET photo_key = $2, phone = $3, mfa_enabled_at = date_joined, verified_at = date_joined WHERE id = $1`,
		p.ID, key, growthPhone); err != nil {
		return fmt.Errorf("the opened person: %w", err)
	}
	for i, d := range p.Devices {
		if _, err := g.tx.Exec(ctx, `INSERT INTO identity_sessions (user_id, refresh_id, expires_at, device, created_at, seen_at) VALUES ($1, $2, $3, $4, $5, $5)`,
			p.ID, fmt.Sprintf("design-%d-%d", p.ID, i), g.now.AddDate(0, 0, growthWindow), d, last.Add(-time.Duration(i)*time.Hour)); err != nil {
			return fmt.Errorf("the opened person's %s: %w", d, err)
		}
	}
	for _, e := range p.Events {
		if _, err := g.tx.Exec(ctx, `INSERT INTO account_events (user_id, at, action) VALUES ($1, $2, $3)`, p.ID, e.At.AddDate(0, 0, g.shift), e.Action); err != nil {
			return fmt.Errorf("the opened person's history: %w", err)
		}
	}
	return nil
}

func (g *growthSeeder) recorded(ctx context.Context) (recordedAccounts, error) {
	rec := recordedAccounts{roles: map[string]int{}, country: map[string]accountAges{}, learners: map[string]int{}, teachers: map[string]int{}}
	from, before := g.now.AddDate(0, 0, -growthWindow), g.now.AddDate(0, 0, -2*growthWindow)
	today := g.now.In(eat).Format(time.DateOnly)
	rows, err := g.tx.Query(ctx, `SELECT role, country_code, date_joined, email_verified, COALESCE(email_verified_at, date_joined), is_active, verified_at IS NOT NULL FROM accounts_user`)
	if err != nil {
		return rec, fmt.Errorf("count the accounts: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var role, country string
		var joined, confirmed time.Time
		var verified, active, checked bool
		if err := rows.Scan(&role, &country, &joined, &verified, &confirmed, &active, &checked); err != nil {
			return rec, fmt.Errorf("count the accounts: %w", err)
		}
		if role == studentRole && active && verified {
			rec.learners[country]++
		}
		if role == teacherRole && active && checked {
			rec.teachers[country]++
		}
		rec.roles[role]++
		c := rec.country[country]
		c.total++
		if verified {
			rec.verified++
		}
		if joined.In(eat).Format(time.DateOnly) == today {
			rec.today++
		}
		if joined.Before(from) {
			rec.old++
			if verified && confirmed.Before(from) {
				rec.verifiedOld++
			}
			if !joined.Before(before) {
				c.before++
			}
		} else {
			c.joined++
		}
		rec.country[country] = c
	}
	return rec, rows.Err()
}

// storeBulk makes up the accounts the sample's counts still need, and puts some of Uganda's in the sample's schools.
func (g *growthSeeder) storeBulk(ctx context.Context) (int, error) {
	rec, err := g.recorded(ctx)
	if err != nil {
		return 0, err
	}
	// Nobody made up signed in after the sample's people, who are listed first.
	last := g.s.Person.LastSignIn.AddDate(0, 0, g.shift).Add(-10 * time.Minute)
	list, err := planAccounts(g.s, g.regions.Evidence.Markets, rec, last, g.through().AddDate(0, 0, 1).Add(-3*time.Hour))
	if err != nil {
		return 0, err
	}
	taken, err := g.storedNames(ctx)
	if err != nil {
		return 0, err
	}
	list = avoidNames(list, taken)
	var first int64
	if err := g.tx.QueryRow(ctx, `SELECT max(id) + 1 FROM accounts_user WHERE id < $1`, g.s.Person.ID).Scan(&first); err != nil {
		return 0, fmt.Errorf("the next account: %w", err)
	}
	if first+int64(len(list)) >= g.s.Person.ID {
		return 0, fmt.Errorf("%d accounts run into the sample's %d", len(list), g.s.Person.ID)
	}
	columns := []string{"id", "password", "is_superuser", "email", "full_name", "country_code", "role", "whatsapp_opt_in", "is_active", "is_staff",
		"date_joined", "email_verified", "email_verified_at", "last_login", "verified_at"}
	n, err := g.tx.CopyFrom(ctx, pgx.Identifier{"accounts_user"}, columns, pgx.CopyFromSlice(len(list), func(i int) ([]any, error) {
		a, id := list[i], first+int64(i)
		return []any{id, "!", false, bulkEmail(a.name, id), a.name, a.country, a.role, false, true, false,
			a.joined, a.verifiedAt != nil, a.verifiedAt, a.lastLogin, a.teaches}, nil
	}))
	if err != nil {
		return 0, fmt.Errorf("store the accounts: %w", err)
	}
	if _, err := g.tx.Exec(ctx, `SELECT setval(pg_get_serial_sequence('accounts_user', 'id'), $1)`, first+n); err != nil {
		return 0, fmt.Errorf("move the account numbers on: %w", err)
	}
	return int(n), g.enrol(ctx, first, list)
}

// storedNames is every name the samples' people already have, which the made-up accounts must not take.
func (g *growthSeeder) storedNames(ctx context.Context) (map[string]bool, error) {
	rows, err := g.tx.Query(ctx, `SELECT DISTINCT full_name FROM accounts_user WHERE email NOT LIKE '%' || $1`, growthPeopleEmail)
	if err != nil {
		return nil, fmt.Errorf("the stored names: %w", err)
	}
	defer rows.Close()
	taken := map[string]bool{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("a stored name: %w", err)
		}
		taken[name] = true
	}
	return taken, rows.Err()
}

func bulkEmail(name string, id int64) string {
	return fmt.Sprintf("%s.%d%s", strings.ToLower(strings.ReplaceAll(name, " ", ".")), id, growthPeopleEmail)
}

func (g *growthSeeder) enrol(ctx context.Context, first int64, list []bulkAccount) error {
	roles := map[string]string{"student": "student", "teacher": "subject_teacher"}
	var rows [][]any
	recent, came := g.now.AddDate(0, 0, -recentDays), 0
	for i, a := range list {
		role, ok := roles[a.role]
		if !ok || a.country != "UG" || a.verifiedAt == nil {
			continue
		}
		// The first members joined long ago; of the newcomers, two in three join with their school.
		if a.joined.After(recent) {
			if came++; came%3 == 0 {
				continue
			}
		} else if len(rows) >= schoolMembers {
			continue
		}
		school := g.schools[g.s.Schools[len(rows)%len(g.s.Schools)].Name]
		rows = append(rows, []any{role, "active", a.joined, school, first + int64(i)})
	}
	if _, err := g.tx.CopyFrom(ctx, pgx.Identifier{"institutions_institutionmembership"}, []string{"role", "status", "joined_at", "institution_id", "user_id"}, pgx.CopyFromRows(rows)); err != nil {
		return fmt.Errorf("the schools' people: %w", err)
	}
	return nil
}

// storeVisits stores the window's visits, and those of the windows before it in step with the sign-ups then.
func (g *growthSeeder) storeVisits(ctx context.Context) (int, error) {
	before := 1 / (1 + g.s.Summary.Signups.Change/100)
	var rows [][]any
	for i := range visitWindows {
		scale := 1.0
		if i > 0 {
			scale = before * math.Pow(joinsShrink, float64(i-1))
		}
		list, err := planVisits(g.s, g.now.AddDate(0, 0, -i*(growthWindow+1)), growthSpan, scale)
		if err != nil {
			return 0, err
		}
		for _, v := range list {
			stops := v.stops
			if stops == nil {
				stops = []string{}
			}
			rows = append(rows, []any{pgtype.UUID{Bytes: v.id, Valid: true}, v.source, v.role, v.visited, v.started, v.completed, v.activated, v.step, v.steppedAt, stops})
		}
	}
	n, err := g.tx.CopyFrom(ctx, pgx.Identifier{"signup_journeys"},
		[]string{"id", "source", "role", "visited_at", "started_at", "completed_at", "activated_at", "step", "step_at", "stops"}, pgx.CopyFromRows(rows))
	if err != nil {
		return 0, fmt.Errorf("store the visits: %w", err)
	}
	return int(n), nil
}

// storeFlags opens the sample's flags, some of them before the window, and closes the ones that were open then.
func (g *growthSeeder) storeFlags(ctx context.Context) error {
	open, before := g.s.Summary.Flagged.Value, g.s.Evidence.FlaggedBefore
	named := 0
	for _, p := range g.s.People {
		if p.Status != "flagged" {
			continue
		}
		named++
		if _, err := g.tx.Exec(ctx, `INSERT INTO account_flags (user_id, reason, raised_at) VALUES ($1, $2, $3)`, p.ID, g.s.Evidence.FlagReasons[0], g.now.Add(-3*time.Hour)); err != nil {
			return fmt.Errorf("flag %s: %w", p.Name, err)
		}
	}
	since := open / 2
	still := open - since
	closed := before - still
	if closed < 0 || since < named {
		return fmt.Errorf("%d flags open now and %d before don't add up", open, before)
	}
	total := open - named + closed
	rows, err := g.tx.Query(ctx, `SELECT id FROM accounts_user WHERE email LIKE '%' || $1 AND email_verified AND role IN ('student', 'teacher')
		AND date_joined < $2 ORDER BY md5(id::text) LIMIT $3`, growthPeopleEmail, g.now.AddDate(0, 0, -3*growthWindow), total)
	if err != nil {
		return fmt.Errorf("accounts to flag: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("accounts to flag: %w", err)
	}
	if len(ids) != total {
		return fmt.Errorf("only %d of %d accounts to flag", len(ids), total)
	}
	for i, id := range ids {
		raised, resolved, outcome := g.now.Add(-6*time.Hour-share(i, since, 27*24*time.Hour)), any(nil), ""
		if i >= since-named {
			raised = g.now.AddDate(0, 0, -growthWindow-2-i%25)
		}
		if i >= open-named {
			resolved, outcome = g.now.AddDate(0, 0, -2-i%25), resolvedOutcome
		}
		if _, err := g.tx.Exec(ctx, `INSERT INTO account_flags (user_id, reason, raised_at, resolved_at, outcome) VALUES ($1, $2, $3, $4, $5)`,
			id, g.s.Evidence.FlagReasons[i%len(g.s.Evidence.FlagReasons)], raised, resolved, outcome); err != nil {
			return fmt.Errorf("flag %d: %w", id, err)
		}
	}
	return nil
}

// storeTrials brings forward the free months that ended up to today, by the day they ended and whether they were
// paid for.
func (g *growthSeeder) storeTrials(ctx context.Context) error {
	t := g.s.Evidence.Trials
	today := g.now.UTC().Truncate(24 * time.Hour)
	for d := range trialHistoryDays {
		ended, paid := t.Ended, t.Paid
		if d >= growthWindow {
			ended, paid = t.EndedBefore, t.PaidBefore
		}
		i := d % growthWindow
		for item, n := range map[string]int{"paid": paid, "unpaid": ended - paid} {
			if _, err := g.tx.Exec(ctx, `INSERT INTO growth_history (measure, day, item, amount) VALUES ('trial', $1, $2, $3)`,
				today.AddDate(0, 0, -d), item, (i+1)*n/growthWindow-i*n/growthWindow); err != nil {
				return fmt.Errorf("free months of day %d: %w", d, err)
			}
		}
	}
	return nil
}

func (g *growthSeeder) markSample(ctx context.Context) error {
	if _, err := g.tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('sample-data', '{}') ON CONFLICT (key) DO NOTHING`); err != nil {
		return fmt.Errorf("mark the sample data: %w", err)
	}
	return nil
}
