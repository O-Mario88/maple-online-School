package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Security (commandCenter.security): the audit log's events, the privacy requests, the support tickets, the
// cross-tenant alerts, the tenant tables' row-level security policies with the morning's scheduled run, and the sample
// day's failed sign-ins by hour, with the photos of the people in them as site assets. The dashboard's tiles count
// these records; what the sample shows beyond them, each tile's change since last month and the admins' 2FA figures
// are brought forward (maple_brought_forward, page "security").

const (
	securityPhotos = "security/"
	// sampleRequestLayout is how the sample writes a request's submission ("Oct 26, 2026 14:32").
	sampleRequestLayout = "Jan 2, 2006 15:04"
	securityDayLayout   = "2006-01-02"
	// rlsScheduledHour is when the sample's scheduled tenant audit ran ("Today, 06:00 (scheduled)").
	rlsScheduledHour = 6
)

// alertTable reads the tenant table an alert names ("messages table: 3 rows …").
var alertTable = regexp.MustCompile(`^([a-z_]+) table:`)

type exportedSecurity struct {
	Today  string `json:"TODAY"`
	Events []struct {
		ID, At, User, Email, Role, Tenant, Type, Action, Resource, IP, Severity string
		Avatar                                                                  *assetRef `json:"avatar"`
	} `json:"events"`
	Requests []struct {
		N                                                                            int32
		ID, Name, Email, Type, Subject, Reason, Tenant, Submitted, Due, Status, Flag string
		Country, IP, Reference, Notes                                                string
		RequestedBy                                                                  string   `json:"requestedBy"`
		Minor                                                                        bool     `json:"minor"`
		IdentityVerified                                                             bool     `json:"identityVerified"`
		GuardianVerified                                                             bool     `json:"guardianVerified"`
		Scope                                                                        []string `json:"scope"`
		Avatar                                                                       *assetRef
	} `json:"requests"`
	Tickets []struct {
		N                                                                                      int32
		ID, Subject, Category, User, Email, Tenant, Priority, Status, Created, Assignee, Level string
		Description, Room                                                                      string
		SLAHours                                                                               int32     `json:"slaHours"`
		Avatar                                                                                 *assetRef `json:"avatar"`
		AssigneeAvatar                                                                         *assetRef `json:"assigneeAvatar"`
	} `json:"tickets"`
	Alerts []struct {
		ID, Title, Detail, Tenants, When, Status, Severity string
	} `json:"alerts"`
	Policies []struct {
		Table           string `json:"table"`
		Enforced        bool   `json:"enforced"`
		CrossTenantRows int32  `json:"crossTenantRows"`
	} `json:"policies"`
	FailedLogins *struct {
		Values []int32 `json:"values"`
	} `json:"failedLogins"`
	DashStats []struct {
		Label, Value, Delta, Caption string
		Down                         bool `json:"down"`
	} `json:"dashStats"`
}

// securitySeed is the sample as it is stored, with the photos to store as site assets.
type securitySeed struct {
	e       exportedSecurity
	day     time.Time
	photos  map[string]string
	figures map[string]int64
	changes map[string]int64
}

// photoKey names a sample photo as a site asset, and remembers it to store.
func (s *securitySeed) photoKey(a *assetRef) string {
	if a == nil || a.Path == "" {
		return ""
	}
	key := securityPhotos + strings.ToLower(path.Base(a.Path))
	s.photos[key] = a.Path
	return key
}

func securityFromExport(pages pagesExport) (securitySeed, error) {
	var center struct {
		Security exportedSecurity `json:"security"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return securitySeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Security
	if len(e.Events) == 0 || e.FailedLogins == nil || len(e.DashStats) == 0 {
		return securitySeed{}, errors.New("the sample has no security events, failed sign-ins or tiles")
	}
	day, err := time.ParseInLocation(securityDayLayout, e.Today, eat)
	if err != nil {
		return securitySeed{}, fmt.Errorf("the sample's day: %w", err)
	}
	s := securitySeed{e: e, day: day, photos: map[string]string{}, figures: map[string]int64{}, changes: map[string]int64{}}
	return s, s.readTiles()
}

// securityTiles names the sample's tiles by the measure each brings forward.
var securityTiles = map[string]string{
	"Privileged Admin Actions": "privileged", "Erasure Requests": "erasure", "Escalated Copilot Tickets": "escalated", "Failed Logins (24h)": "failed_logins",
}

// readTiles reads the sample's figures and changes, and the admins' 2FA coverage ("94%", "6 admins without 2FA").
func (s *securitySeed) readTiles() error {
	for _, k := range s.e.DashStats {
		if k.Label == "Admin 2FA Coverage" {
			pct, err := changeOf(k.Value)
			if err != nil {
				return err
			}
			without, err := tileCount(strings.Fields(k.Caption)[0])
			if err != nil || pct >= 100 {
				return fmt.Errorf("the 2FA coverage %q, %q: %w", k.Value, k.Caption, err)
			}
			s.figures["admins_without_2fa"], s.figures["admins"] = without, without*100/(100-pct)
			continue
		}
		measure, ok := securityTiles[k.Label]
		if !ok {
			continue
		}
		n, err := tileCount(k.Value)
		if err != nil {
			return err
		}
		s.figures[measure] = n
		if k.Delta == "" {
			continue
		}
		change, err := changeOf(k.Delta)
		if err != nil {
			return err
		}
		if k.Down {
			change = -change
		}
		s.changes[measure] = change
	}
	return nil
}

func seedSecurity(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	s, err := securityFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSecurity(ctx, tx, &s); err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, s.photos); err != nil {
			return fmt.Errorf("security photos: %w", err)
		}
		return bringSecurityForward(ctx, tx, s)
	})
	return len(s.e.Events), err
}

func storeSecurity(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	for _, store := range []func(context.Context, pgx.Tx, *securitySeed) error{storeSecurityEvents, storePrivacyRequests, storeSupportTickets, storeSecurityAlerts, storeTenantAudit} {
		if err := store(ctx, tx, s); err != nil {
			return err
		}
	}
	return nil
}

func storeSecurityEvents(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	for _, ev := range s.e.Events {
		at, err := time.Parse(time.RFC3339, ev.At)
		if err != nil {
			return fmt.Errorf("event %s's time: %w", ev.ID, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_security_events (ref, at, actor, email, photo_key, role, tenant, kind, action, resource, ip, severity)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (ref) DO UPDATE SET at = EXCLUDED.at, actor = EXCLUDED.actor, email = EXCLUDED.email, photo_key = EXCLUDED.photo_key,
				role = EXCLUDED.role, tenant = EXCLUDED.tenant, kind = EXCLUDED.kind, action = EXCLUDED.action, resource = EXCLUDED.resource,
				ip = EXCLUDED.ip, severity = EXCLUDED.severity`,
			ev.ID, at, ev.User, ev.Email, s.photoKey(ev.Avatar), ev.Role, ev.Tenant, ev.Type, ev.Action, ev.Resource, ev.IP, ev.Severity); err != nil {
			return fmt.Errorf("event %s: %w", ev.ID, err)
		}
	}
	return nil
}

func storePrivacyRequests(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	for _, r := range s.e.Requests {
		submitted, err := time.ParseInLocation(sampleRequestLayout, r.Submitted, eat)
		if err != nil {
			return fmt.Errorf("request %s's submission: %w", r.ID, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_privacy_requests (ref, position, name, email, photo_key, kind, subject, reason, tenant, submitted_at, due,
				status, minor, identity_verified, guardian_verified, scope, requested_by, flag, country, ip, reference, notes)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
			ON CONFLICT (ref) DO UPDATE SET position = EXCLUDED.position, name = EXCLUDED.name, email = EXCLUDED.email, photo_key = EXCLUDED.photo_key,
				kind = EXCLUDED.kind, subject = EXCLUDED.subject, reason = EXCLUDED.reason, tenant = EXCLUDED.tenant, submitted_at = EXCLUDED.submitted_at,
				due = EXCLUDED.due, status = EXCLUDED.status, minor = EXCLUDED.minor, identity_verified = EXCLUDED.identity_verified,
				guardian_verified = EXCLUDED.guardian_verified, scope = EXCLUDED.scope, requested_by = EXCLUDED.requested_by, flag = EXCLUDED.flag,
				country = EXCLUDED.country, ip = EXCLUDED.ip, reference = EXCLUDED.reference, notes = EXCLUDED.notes`,
			r.ID, r.N, r.Name, r.Email, s.photoKey(r.Avatar), r.Type, r.Subject, r.Reason, r.Tenant, submitted, r.Due, r.Status, r.Minor,
			r.IdentityVerified, r.GuardianVerified, r.Scope, r.RequestedBy, r.Flag, r.Country, r.IP, r.Reference, r.Notes); err != nil {
			return fmt.Errorf("request %s: %w", r.ID, err)
		}
	}
	return nil
}

func storeSupportTickets(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	for _, t := range s.e.Tickets {
		created, err := time.Parse(time.RFC3339, t.Created)
		if err != nil {
			return fmt.Errorf("ticket %s's creation: %w", t.ID, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_support_tickets (ref, position, subject, category, requester, email, photo_key, tenant, priority,
				status, created_at, sla_hours, assignee, assignee_photo, level, description, room)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
			ON CONFLICT (ref) DO UPDATE SET position = EXCLUDED.position, subject = EXCLUDED.subject, category = EXCLUDED.category,
				requester = EXCLUDED.requester, email = EXCLUDED.email, photo_key = EXCLUDED.photo_key, tenant = EXCLUDED.tenant,
				priority = EXCLUDED.priority, status = EXCLUDED.status, created_at = EXCLUDED.created_at, sla_hours = EXCLUDED.sla_hours,
				assignee = EXCLUDED.assignee, assignee_photo = EXCLUDED.assignee_photo, level = EXCLUDED.level, description = EXCLUDED.description,
				room = EXCLUDED.room`,
			t.ID, t.N, t.Subject, t.Category, t.User, t.Email, s.photoKey(t.Avatar), t.Tenant, t.Priority, t.Status, created, t.SLAHours,
			t.Assignee, s.photoKey(t.AssigneeAvatar), t.Level, t.Description, t.Room); err != nil {
			return fmt.Errorf("ticket %s: %w", t.ID, err)
		}
	}
	return nil
}

// storeSecurityAlerts puts the sample's alerts back as the design has them, with no steps taken.
func storeSecurityAlerts(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	for _, a := range s.e.Alerts {
		at, err := time.ParseInLocation(sampleReportedLayout, a.When, eat)
		if err != nil {
			return fmt.Errorf("alert %s's time: %w", a.ID, err)
		}
		raised := time.Date(sampleYear, at.Month(), at.Day(), at.Hour(), at.Minute(), 0, 0, eat)
		table := ""
		if m := alertTable.FindStringSubmatch(a.Detail); m != nil {
			table = m[1]
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO command_security_alerts (ref, title, detail, tenants, table_name, raised_at, status, severity, note)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '')
			ON CONFLICT (ref) DO UPDATE SET title = EXCLUDED.title, detail = EXCLUDED.detail, tenants = EXCLUDED.tenants, table_name = EXCLUDED.table_name,
				raised_at = EXCLUDED.raised_at, status = EXCLUDED.status, severity = EXCLUDED.severity, note = ''
			RETURNING id`, a.ID, a.Title, a.Detail, a.Tenants, table, raised, a.Status, a.Severity).Scan(&id); err != nil {
			return fmt.Errorf("alert %s: %w", a.ID, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_security_alert_steps WHERE alert_id = $1`, id); err != nil {
			return fmt.Errorf("clear alert %s's steps: %w", a.ID, err)
		}
	}
	return nil
}

// storeTenantAudit stores the policies, the morning's scheduled run as the only run, and the day's failed sign-ins.
func storeTenantAudit(ctx context.Context, tx pgx.Tx, s *securitySeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_rls_policies`); err != nil {
		return fmt.Errorf("clear the policies: %w", err)
	}
	for i, p := range s.e.Policies {
		if _, err := tx.Exec(ctx, `INSERT INTO command_rls_policies (table_name, position, enforced, cross_tenant_rows) VALUES ($1, $2, $3, $4)`,
			p.Table, i+1, p.Enforced, p.CrossTenantRows); err != nil {
			return fmt.Errorf("policy on %s: %w", p.Table, err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_rls_runs`); err != nil {
		return fmt.Errorf("clear the audit runs: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO command_rls_runs (at, scheduled) VALUES ($1, true)`, s.day.Add(rlsScheduledHour*time.Hour)); err != nil {
		return fmt.Errorf("the scheduled audit run: %w", err)
	}
	for hour, n := range s.e.FailedLogins.Values {
		if _, err := tx.Exec(ctx, `INSERT INTO command_failed_logins (hour, count) VALUES ($1, $2) ON CONFLICT (hour) DO UPDATE SET count = EXCLUDED.count`,
			s.day.Add(time.Duration(hour)*time.Hour), n); err != nil {
			return fmt.Errorf("failed sign-ins at %d:00: %w", hour, err)
		}
	}
	return nil
}

// bringSecurityForward brings forward each tile's sample figure less what the stored records count, each change, and
// the admins' 2FA figures.
func bringSecurityForward(ctx context.Context, tx pgx.Tx, s securitySeed) error {
	q := dbgen.New(tx)
	asOf, err := q.SecurityAsOf(ctx)
	if err != nil {
		return fmt.Errorf("latest event: %w", err)
	}
	rec, err := command.SecurityOf(ctx, q, asOf.Time, s.day, s.day.AddDate(0, 0, 1))
	if err != nil {
		return fmt.Errorf("the dashboard's records: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.SecurityForwardPage); err != nil {
		return fmt.Errorf("clear the page's figures brought forward: %w", err)
	}
	for measure, amount := range securityForward(s, rec) {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			command.SecurityForwardPage, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	return nil
}

func securityForward(s securitySeed, rec command.SecurityPage) map[string]int64 {
	out := map[string]int64{}
	for _, m := range command.SecurityFigureMeasures {
		out[m] = s.figures[m] - rec.Figures[m]
	}
	for _, m := range command.SecurityForwardOnly {
		out[m] = s.figures[m]
	}
	for m, change := range s.changes {
		out["change:"+m] = change
	}
	return out
}
