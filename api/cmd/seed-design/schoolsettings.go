package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
)

// School admin › Settings (docs/school-settings-permissions.md, S3): the sample's people, the Bursar's switches,
// the activity log, the plan card's lines and the System Settings rows, at Kampala Hill School.

// settingsSampleDay is the sample's "Today": the day of its newest log entries, which are the same sign-ins its
// users table shows as today's.
var settingsSampleDay = time.Date(2026, 10, 18, 0, 0, 0, 0, eat)

// settingsPositions are Maple's positions for each role the sample names. The sample's Safeguarding Lead is the
// school's counsellor (Maple has no safeguarding position), its Teacher a class teacher and its Administrative
// Staff the registrar.
var settingsPositions = map[string]struct{ roles, finance []string }{
	"Principal":            {roles: []string{"headteacher"}},
	"Deputy Head (DOS)":    {roles: []string{"deputy", "dos"}},
	"Bursar":               {finance: []string{"bursar"}},
	"Teacher":              {roles: []string{"class_teacher"}},
	"Safeguarding Lead":    {roles: []string{"counselor"}},
	"Accounts Assistant":   {finance: []string{"accounts_clerk"}},
	"Administrative Staff": {roles: []string{"registrar"}},
}

// settingsKinds sort the sample's log into the page's filters.
var settingsKinds = map[string]string{
	"Updated student record": "records",
	"Created new class":      "records",
	"Updated timetable":      "records",
	"Generated report":       "records",
	"Approved payment":       "payments",
	"Exported ledger":        "payments",
	"Login successful":       "logins",
	"Added new user":         "settings",
}

// The System Settings rows the design shows. The design's "(Uganda Data Protection Act)" isn't kept: the Act
// sets no fixed period, so the page shows the school's own number of years.
var settingsSystem = struct {
	languages []string
	timeZone  string
	years     int
}{[]string{"English", "Luganda"}, "Africa/Kampala", 7}

type settingsPerson struct {
	name, email, status string
	roles, finance      []string
	lastLogin           *time.Time
	since               time.Time
	avatar              string
}

type settingsEntry struct {
	schoolperm.Entry
	// actorName is the person the entry is by, or "" for Maple.
	actorName string
}

type schoolSettingsSeed struct {
	people []settingsPerson
	log    []settingsEntry
	// bursarOff are the switches the sample turns off for the Bursar.
	bursarOff []string
	// bursarLocked are what the sample allows the Bursar that Maple's policy doesn't; they show locked off.
	bursarLocked []string
	// highlights are the plan card's lines after the learners, which come from the records.
	highlights []string
}

type settingsExport struct {
	Settings struct {
		Users []struct {
			Name   string          `json:"name"`
			Email  string          `json:"email"`
			Role   string          `json:"role"`
			Status string          `json:"status"`
			Last   string          `json:"last"`
			Avatar json.RawMessage `json:"avatar"`
		} `json:"users"`
		Permissions map[string][][2]any `json:"permissions"`
		Plan        struct {
			Features []string `json:"features"`
		} `json:"plan"`
		Log []struct {
			When   string `json:"when"`
			User   string `json:"user"`
			Action string `json:"action"`
			Detail string `json:"detail"`
			IP     string `json:"ip"`
		} `json:"log"`
	} `json:"settings"`
}

func schoolSettingsFromExport(raw json.RawMessage) (schoolSettingsSeed, error) {
	var x settingsExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return schoolSettingsSeed{}, fmt.Errorf("the Settings sample: %w", err)
	}
	var s schoolSettingsSeed
	for _, u := range x.Settings.Users {
		p, err := settingsPersonFrom(u.Name, u.Email, u.Role, u.Status, u.Last, u.Avatar)
		if err != nil {
			return s, err
		}
		s.people = append(s.people, p)
	}
	for _, l := range x.Settings.Log {
		e, err := settingsEntryFrom(l.When, l.User, l.Action, l.Detail, l.IP, s.people)
		if err != nil {
			return s, err
		}
		s.log = append(s.log, e)
	}
	slices.SortStableFunc(s.log, func(a, b settingsEntry) int { return a.At.Compare(b.At) })
	var err error
	if s.bursarOff, s.bursarLocked, err = bursarSwitches(x.Settings.Permissions); err != nil {
		return s, err
	}
	for _, f := range x.Settings.Plan.Features {
		if !strings.HasPrefix(f, "Up to ") {
			s.highlights = append(s.highlights, f)
		}
	}
	return s, nil
}

func settingsPersonFrom(name, email, role, status, last string, avatar json.RawMessage) (settingsPerson, error) {
	pos, ok := settingsPositions[role]
	if !ok {
		return settingsPerson{}, fmt.Errorf("the Settings sample's %s is a %s, which Maple has no position for", name, role)
	}
	p := settingsPerson{name: name, email: email, status: strings.ToLower(status), roles: pos.roles, finance: pos.finance}
	if !slices.Contains([]string{"active", "pending", "suspended"}, p.status) {
		return p, fmt.Errorf("the Settings sample's %s is %q", name, status)
	}
	at, err := settingsLast(last)
	if err != nil {
		return p, fmt.Errorf("the Settings sample's %s: %w", name, err)
	}
	// An invited person hasn't signed in: the sample's date is when they were invited.
	p.since = time.Date(2026, 9, 1, 8, 0, 0, 0, eat)
	if p.status == "pending" {
		p.since = at
	} else {
		p.lastLogin = &at
	}
	if len(avatar) > 0 && string(avatar) != "null" {
		var a struct {
			Asset string `json:"$asset"`
		}
		if err := json.Unmarshal(avatar, &a); err != nil {
			return p, fmt.Errorf("the Settings sample's %s's photo: %w", name, err)
		}
		p.avatar = a.Asset
	}
	return p, nil
}

// settingsLast reads "Today, 10:24 AM" on the sample's day, and "Oct 18, 2026" at noon.
func settingsLast(last string) (time.Time, error) {
	if clock, ok := strings.CutPrefix(last, "Today, "); ok {
		t, err := time.ParseInLocation("3:04 PM", clock, eat)
		if err != nil {
			return t, err
		}
		return settingsSampleDay.Add(time.Duration(t.Hour())*time.Hour + time.Duration(t.Minute())*time.Minute), nil
	}
	d, err := time.ParseInLocation("Jan 2, 2006", last, eat)
	return d.Add(12 * time.Hour), err
}

func settingsEntryFrom(when, user, action, detail, ip string, people []settingsPerson) (settingsEntry, error) {
	kind, ok := settingsKinds[action]
	if !ok {
		return settingsEntry{}, fmt.Errorf("the Settings sample's log has %q, which no filter takes", action)
	}
	at, err := time.ParseInLocation("Jan 2, 03:04 PM 2006", fmt.Sprintf("%s %d", when, settingsSampleDay.Year()), eat)
	if err != nil {
		return settingsEntry{}, fmt.Errorf("the Settings sample's log time %q: %w", when, err)
	}
	e := settingsEntry{Entry: schoolperm.Entry{Actor: user, Kind: kind, Action: action, Detail: detail, IP: ip, At: at}}
	// Maple logs a sign-in as its own entry about the person, as a live sign-in is.
	who := user
	if user == "System" {
		if kind != "logins" {
			return e, nil
		}
		who = detail
	}
	for _, p := range people {
		if schoolperm.ShortName(p.name) == who || (who == "Bursar" && slices.Contains(p.finance, "bursar")) {
			e.actorName = p.name
			return e, nil
		}
	}
	return e, fmt.Errorf("the Settings sample's log entry by %s names no one in its users", user)
}

// bursarSwitches reads the sample's Bursar column against Maple's policy.
func bursarSwitches(perms map[string][][2]any) (off, locked []string, err error) {
	allowed := map[string]bool{}
	for area, rows := range perms {
		for _, r := range rows {
			label, _ := r[0].(string)
			on, isBool := r[1].(bool)
			i := slices.IndexFunc(schoolperm.Permissions, func(p schoolperm.Permission) bool { return p.Area == area && p.Label == label })
			if i < 0 || !isBool {
				return nil, nil, fmt.Errorf("the Settings sample's %s permission %q isn't one of Maple's", area, label)
			}
			allowed[schoolperm.Permissions[i].Key] = on
		}
	}
	for _, p := range schoolperm.Permissions {
		on, shown := allowed[p.Key]
		reaches := slices.Contains(p.Ceiling, "bursar")
		switch {
		case shown && !on && reaches:
			off = append(off, p.Key)
		case shown && on && !reaches:
			locked = append(locked, p.Label)
		}
	}
	return off, locked, nil
}

// seedSchoolSettings stores the Settings sample at Kampala Hill School. It answers how many people it stored and
// what the sample allows the Bursar that the policy doesn't.
func (s *seeder) seedSchoolSettings(pages pagesExport, appRoot string) (int, []string, error) {
	var admin struct {
		Subscription struct {
			Contract struct {
				PlanID  string `json:"planId"`
				Version string `json:"version"`
			} `json:"contract"`
		} `json:"subscription"`
		PlanCards []struct {
			PlanID   string   `json:"planId"`
			Features []string `json:"features"`
		} `json:"planCards"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil || admin.Subscription.Contract.PlanID == "" {
		return 0, nil, fmt.Errorf("the school admin sample names no plan: %v", err)
	}
	sample, err := schoolSettingsFromExport(pages.Pages["schoolAdmin"])
	if err != nil {
		return 0, nil, err
	}
	contract := admin.Subscription.Contract
	ids := map[string]int64{}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		school, _, err := rosterSchoolID(s.ctx, tx)
		if err != nil {
			return err
		}
		if err := storeSettingsPeople(s.ctx, tx, school, sample.people, ids); err != nil {
			return err
		}
		if err := storeBursarSwitches(s.ctx, tx, school, sample.bursarOff, ids); err != nil {
			return err
		}
		if err := storeSettingsLog(s.ctx, tx, school, sample.log, ids); err != nil {
			return err
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO school_system_settings (school_id, languages, time_zone, retention_years)
			VALUES ($1, $2, $3, $4) ON CONFLICT (school_id) DO UPDATE SET languages = EXCLUDED.languages,
				time_zone = EXCLUDED.time_zone, retention_years = EXCLUDED.retention_years, updated_at = now()`,
			school, settingsSystem.languages, settingsSystem.timeZone, settingsSystem.years); err != nil {
			return fmt.Errorf("system settings: %w", err)
		}
		// The school's plan lists what the Settings page's card shows; the others what their plan cards do.
		for _, c := range admin.PlanCards {
			lines := c.Features
			if c.PlanID == contract.PlanID {
				lines = sample.highlights
			}
			if _, err := tx.Exec(s.ctx, `UPDATE school_plan_versions SET highlights = $3 WHERE plan_id = $1 AND version = $2`,
				c.PlanID, contract.Version, lines); err != nil {
				return fmt.Errorf("plan %s highlights: %w", c.PlanID, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, nil, err
	}
	blobs := mediaBlobs()
	for _, p := range sample.people {
		if p.avatar == "" {
			continue
		}
		file, err := assetFile(appRoot, p.avatar)
		if err != nil {
			return 0, nil, err
		}
		if err := s.sharedProfilePhoto(blobs, ids[p.name], file); err != nil {
			return 0, nil, fmt.Errorf("photo %s: %w", p.avatar, err)
		}
	}
	return len(sample.people), sample.bursarLocked, nil
}

// storeSettingsPeople makes each sample person an account that can't sign in, holding exactly the sample's
// positions at the school.
func storeSettingsPeople(ctx context.Context, tx pgx.Tx, school int64, people []settingsPerson, ids map[string]int64) error {
	for _, p := range people {
		role := "teacher"
		if slices.Contains(p.roles, "headteacher") || slices.Contains(p.roles, "deputy") {
			role = "institution"
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
			  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at, last_login)
			VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, $4, true, $4, $5)
			ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, last_login = EXCLUDED.last_login
			RETURNING id`, p.email, p.name, role, p.since, p.lastLogin).Scan(&id); err != nil {
			return fmt.Errorf("account for %s: %w", p.name, err)
		}
		ids[p.name] = id
		roles, finance := nonNil(p.roles), nonNil(p.finance)
		if _, err := tx.Exec(ctx, `DELETE FROM institutions_institutionmembership
			WHERE user_id = $1 AND institution_id = $2 AND NOT (role = ANY($3))`, id, school, roles); err != nil {
			return fmt.Errorf("%s's other positions: %w", p.name, err)
		}
		for _, r := range roles {
			if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at)
				VALUES ($1, $2, $3, $4, $5)
				ON CONFLICT (user_id, institution_id, role) DO UPDATE SET status = EXCLUDED.status, joined_at = EXCLUDED.joined_at`,
				id, school, r, p.status, p.since); err != nil {
				return fmt.Errorf("%s as %s: %w", p.name, r, err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM fin_staff WHERE user_id = $1 AND school_id = $2 AND NOT (profile = ANY($3))`,
			id, school, finance); err != nil {
			return fmt.Errorf("%s's other finance positions: %w", p.name, err)
		}
		for _, f := range finance {
			if _, err := tx.Exec(ctx, `INSERT INTO fin_staff (school_id, user_id, profile, granted_at) VALUES ($1, $2, $3, $4)
				ON CONFLICT DO NOTHING`, school, id, f, p.since); err != nil {
				return fmt.Errorf("%s as %s: %w", p.name, f, err)
			}
		}
	}
	return nil
}

// storeBursarSwitches turns off, for the school's Bursar position, what the sample turns off; the Principal changed
// them when the school set up.
func storeBursarSwitches(ctx context.Context, tx pgx.Tx, school int64, off []string, ids map[string]int64) error {
	if _, err := tx.Exec(ctx, `DELETE FROM school_role_permissions WHERE school_id = $1 AND position = 'bursar'`, school); err != nil {
		return fmt.Errorf("the bursar's switches: %w", err)
	}
	principal, ok := ids["Mary Namaganda"]
	var by *int64
	if ok {
		by = &principal
	}
	for _, k := range off {
		if _, err := tx.Exec(ctx, `INSERT INTO school_role_permissions (school_id, position, permission, changed_by, changed_at)
			VALUES ($1, 'bursar', $2, $3, '2026-09-01 09:00+03')`, school, k, by); err != nil {
			return fmt.Errorf("the bursar's %s: %w", k, err)
		}
	}
	return nil
}

// storeSettingsLog adds the sample's entries to the school's log once: the log is append-only, so an entry already
// there is left as it is.
func storeSettingsLog(ctx context.Context, tx pgx.Tx, school int64, log []settingsEntry, ids map[string]int64) error {
	for _, e := range log {
		var there bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_activity
			WHERE school_id = $1 AND at = $2 AND action = $3 AND detail = $4)`, school, e.At, e.Action, e.Detail).Scan(&there); err != nil {
			return fmt.Errorf("the log's %s: %w", e.Action, err)
		}
		if there {
			continue
		}
		entry := e.Entry
		entry.School = school
		if e.actorName != "" {
			entry.User = ids[e.actorName]
		}
		if err := schoolperm.RecordIn(ctx, tx, entry); err != nil {
			return fmt.Errorf("the log's %s: %w", e.Action, err)
		}
	}
	return nil
}
