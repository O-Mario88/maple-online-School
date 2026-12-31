package usergrowth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	recentEvents = 4
	allEvents    = 100
)

// Person is one account as the inspector shows it.
type Person struct {
	UserRow
	Phone          string       `json:"phone"`
	PhotoURL       *string      `json:"photo_url"`
	EmailVerified  bool         `json:"email_verified"`
	TeacherChecked bool         `json:"teacher_checked"`
	FounderPending bool         `json:"-"` // a school account Maple has not checked, or that leads a school it hasn't
	GuardianStatus string       `json:"guardian_status"`
	MFA            bool         `json:"mfa"`
	QRBadge        bool         `json:"qr_badge"`
	LastSignIn     *time.Time   `json:"last_sign_in"`
	Devices        []string     `json:"devices"`
	SuspendReason  string       `json:"suspend_reason"`
	FlagReason     string       `json:"flag_reason"`
	Schools        []Membership `json:"schools"`
	Family         []Relative   `json:"family"`
	Billing        Billing      `json:"billing"`
	Events         []Event      `json:"events"`
	DataRequests   []string     `json:"data_requests"`
	AdminRequest   *RoleRequest `json:"admin_request"`
	Actions        []string     `json:"actions"`
}

// Membership is a school the person belongs to, their first one marked primary.
type Membership struct {
	SchoolID int64  `json:"school_id"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	Town     string `json:"town"`
	Country  string `json:"country"`
	Status   string `json:"status"`
	Primary  bool   `json:"primary"`
}

// Relative is a guardian's child, or a learner's guardian, with whether the link was agreed.
type Relative struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Consent string `json:"consent"`
}

// Billing is who pays for the person's plan and until when.
type Billing struct {
	Plan      string  `json:"plan"`
	Name      string  `json:"name"`
	Billing   string  `json:"billing"`
	Until     *string `json:"until"`
	TrialEnds *string `json:"trial_ends"`
}

// Event is one thing that happened to the account.
type Event struct {
	At     time.Time `json:"at"`
	Action string    `json:"action"`
	Detail string    `json:"detail"`
}

// RoleRequest is a change of admin role waiting for a second admin.
type RoleRequest struct {
	ID        int64     `json:"id"`
	MakeAdmin bool      `json:"make_admin"`
	Reason    string    `json:"reason"`
	By        string    `json:"by"`
	At        time.Time `json:"at"`
	Mine      bool      `json:"mine"`
}

func (h *Handler) person(w http.ResponseWriter, r *http.Request) {
	id, err := userID(r)
	if err != nil {
		fail(w, "person", err)
		return
	}
	out, err := h.load(r.Context(), h.pool, id, identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, "person", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// events answers everything kept about the account, newest first.
func (h *Handler) events(w http.ResponseWriter, r *http.Request) {
	id, err := userID(r)
	if err == nil {
		err = h.exists(r.Context(), id)
	}
	if err != nil {
		fail(w, "events", err)
		return
	}
	list, err := h.eventsOf(r.Context(), h.pool, id, allEvents)
	if err != nil {
		fail(w, "events", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) exists(ctx context.Context, id int64) error {
	var found bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM accounts_user WHERE id = $1)`, id).Scan(&found); err != nil {
		return fmt.Errorf("account %d: %w", id, err)
	}
	if !found {
		return errNoUser
	}
	return nil
}

// load reads one account for the admin looking at it, on the connection it is given: an action reads it inside its own
// transaction.
func (h *Handler) load(ctx context.Context, db dbgen.DBTX, id, viewer int64) (Person, error) {
	var p Person
	rows, err := db.Query(ctx, userRowSQL+"d.id = $1"+userRowEnd, id)
	if err != nil {
		return p, fmt.Errorf("account %d: %w", id, err)
	}
	p.UserRow, err = pgx.CollectExactlyOneRow(rows, scanUser)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, errNoUser
	}
	if err != nil {
		return p, fmt.Errorf("account %d: %w", id, err)
	}
	var email, photo string
	if err := db.QueryRow(ctx, `SELECT u.email, COALESCE(u.phone, ''), COALESCE(u.photo_key, ''), u.email_verified, u.guardian_status,
			u.role = 'teacher' AND u.verified_at IS NOT NULL, u.mfa_enabled_at IS NOT NULL,
			EXISTS (SELECT 1 FROM learner_badges b WHERE b.learner_id = u.id AND b.revoked_at IS NULL), u.last_login, u.suspend_reason,
			COALESCE((SELECT f.reason FROM account_flags f WHERE f.user_id = u.id AND f.resolved_at IS NULL), ''),
			u.role = 'institution' AND (u.verified_at IS NULL OR EXISTS (SELECT 1 FROM institutions_institutionmembership m
				JOIN institutions_institution i ON i.id = m.institution_id
				WHERE m.user_id = u.id AND m.status = 'active' AND m.role = ANY($2) AND i.verified_at IS NULL))
		FROM accounts_user u WHERE u.id = $1`, id, roles.Leaders).Scan(&email, &p.Phone, &photo, &p.EmailVerified, &p.GuardianStatus,
		&p.TeacherChecked, &p.MFA, &p.QRBadge, &p.LastSignIn, &p.SuspendReason, &p.FlagReason, &p.FounderPending); err != nil {
		return p, fmt.Errorf("account %d sign-in: %w", id, err)
	}
	p.Phone = maskPhone(p.Phone)
	if photo != "" {
		url := "/api/v1/site/assets/" + photo
		p.PhotoURL = &url
	}
	for _, step := range []func() error{
		func() (err error) { p.Devices, err = h.devices(ctx, db, id); return },
		func() (err error) { p.Schools, err = h.schools(ctx, db, id); return },
		func() (err error) { p.Family, err = h.family(ctx, db, id); return },
		func() (err error) { p.Billing, err = h.billing(ctx, db, p.UserRow); return },
		func() (err error) { p.Events, err = h.eventsOf(ctx, db, id, recentEvents); return },
		func() (err error) { p.DataRequests, err = h.dataRequests(ctx, db, email); return },
		func() (err error) { p.AdminRequest, err = h.roleRequest(ctx, db, id, viewer); return },
	} {
		if err := step(); err != nil {
			return p, err
		}
	}
	p.Actions = actionsFor(p, id == viewer)
	return p, nil
}

func (h *Handler) devices(ctx context.Context, db dbgen.DBTX, id int64) ([]string, error) {
	rows, err := db.Query(ctx, `SELECT COALESCE(NULLIF(device, ''), 'Unknown device') FROM identity_sessions
		WHERE user_id = $1 AND ended_at IS NULL AND expires_at > now() ORDER BY seen_at DESC, id DESC`, id)
	if err != nil {
		return nil, fmt.Errorf("devices of %d: %w", id, err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (h *Handler) schools(ctx context.Context, db dbgen.DBTX, id int64) ([]Membership, error) {
	rows, err := db.Query(ctx, `SELECT i.id, i.name, m.role, COALESCE(NULLIF(n.town, ''), split_part(p.city, ',', 1), ''), i.country_code, m.status
		FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
		LEFT JOIN network_profiles n ON n.school_id = i.id
		LEFT JOIN LATERAL (SELECT city FROM command_school_pipeline p WHERE p.institution_id = i.id LIMIT 1) p ON true
		WHERE m.user_id = $1 ORDER BY m.status <> 'active', m.joined_at, m.id`, id)
	if err != nil {
		return nil, fmt.Errorf("schools of %d: %w", id, err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Membership, error) {
		var m Membership
		return m, row.Scan(&m.SchoolID, &m.Name, &m.Role, &m.Town, &m.Country, &m.Status)
	})
	if err != nil {
		return nil, fmt.Errorf("schools of %d: %w", id, err)
	}
	if len(list) > 0 && list[0].Status == "active" {
		list[0].Primary = true
	}
	return list, nil
}

func (h *Handler) family(ctx context.Context, db dbgen.DBTX, id int64) ([]Relative, error) {
	rows, err := db.Query(ctx, `SELECT u.id, u.full_name, CASE WHEN pp.user_id = $1 THEN 'child' ELSE 'guardian' END, l.consent_status
		FROM parent_portal_parentstudentlink l JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		JOIN accounts_user u ON u.id = CASE WHEN pp.user_id = $1 THEN sp.user_id ELSE pp.user_id END
		WHERE pp.user_id = $1 OR sp.user_id = $1 ORDER BY u.full_name, u.id`, id)
	if err != nil {
		return nil, fmt.Errorf("family of %d: %w", id, err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Relative, error) {
		var f Relative
		return f, row.Scan(&f.ID, &f.Name, &f.Kind, &f.Consent)
	})
}

// billing is the plan that covers the person: their own, else their school's, else the free month.
func (h *Handler) billing(ctx context.Context, db dbgen.DBTX, u UserRow) (Billing, error) {
	b := Billing{Plan: u.Plan, Name: u.PlanName}
	var until, trial pgtype.Date
	err := db.QueryRow(ctx, `SELECT s.billing, s.paid_until, s.trial_start FROM access_subscriptions s
		WHERE CASE WHEN $2 = 'school' THEN s.school_id IN (SELECT institution_id FROM institutions_institutionmembership
				WHERE user_id = $1 AND status = 'active') ELSE s.user_id = $1 END
		ORDER BY s.paid_until DESC NULLS LAST, s.id LIMIT 1`, u.ID, u.Plan).Scan(&b.Billing, &until, &trial)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return b, fmt.Errorf("billing of %d: %w", u.ID, err)
	}
	if until.Valid {
		b.Until = day(until.Time)
	}
	if u.Plan == "trial" {
		start := trial.Time
		if !trial.Valid {
			if start, err = time.Parse(time.DateOnly, u.Joined); err != nil {
				return b, fmt.Errorf("joined day of %d: %w", u.ID, err)
			}
		}
		b.TrialEnds = day(start.AddDate(0, 1, 0))
	}
	return b, nil
}

func day(t time.Time) *string {
	s := t.Format(time.DateOnly)
	return &s
}

func (h *Handler) eventsOf(ctx context.Context, db dbgen.DBTX, id int64, limit int) ([]Event, error) {
	rows, err := db.Query(ctx, `SELECT at, action, detail FROM account_events WHERE user_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, id, limit)
	if err != nil {
		return nil, fmt.Errorf("events of %d: %w", id, err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Event, error) {
		var e Event
		return e, row.Scan(&e.At, &e.Action, &e.Detail)
	})
}

// dataRequests are the refs of the person's data requests nobody has decided yet.
func (h *Handler) dataRequests(ctx context.Context, db dbgen.DBTX, email string) ([]string, error) {
	rows, err := db.Query(ctx, `SELECT ref FROM command_privacy_requests
		WHERE lower(email) = lower($1) AND status NOT IN ('Completed', 'Rejected') ORDER BY submitted_at DESC, id DESC`, email)
	if err != nil {
		return nil, fmt.Errorf("data requests: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (h *Handler) roleRequest(ctx context.Context, db dbgen.DBTX, id, viewer int64) (*RoleRequest, error) {
	var q RoleRequest
	var by int64
	err := db.QueryRow(ctx, `SELECT a.id, a.make_admin, a.reason, COALESCE(NULLIF(u.full_name, ''), u.email), a.requested_at, a.requested_by
		FROM admin_role_requests a JOIN accounts_user u ON u.id = a.requested_by WHERE a.user_id = $1 AND a.decided_at IS NULL`, id).
		Scan(&q.ID, &q.MakeAdmin, &q.Reason, &q.By, &q.At, &by)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("admin role request of %d: %w", id, err)
	}
	q.Mine = by == viewer
	return &q, nil
}

// actionsFor is what the admin may do to the account now, in the order the page lists it. An admin can't act on
// their own account here, and another admin is first taken off the admin role, which takes two admins.
func actionsFor(p Person, self bool) []string {
	if self {
		return []string{}
	}
	closed := slices.Contains([]string{"suspended", "deactivated"}, p.Status)
	out := []string{}
	for _, a := range []struct {
		name string
		ok   bool
	}{
		{actSuspend, !closed && p.Role != adminRole},
		{actReactivate, closed},
		{actReset, !closed},
		{actSignOut, len(p.Devices) > 0},
		{actResend, !closed && !p.EmailVerified},
		{actVerify, !closed && !p.EmailVerified},
		{actFounder, !closed && p.FounderPending},
		{actFlag, !closed && p.FlagReason == ""},
		{actReview, p.FlagReason != ""},
		{actMakeAdmin, !closed && p.AdminRequest == nil && p.Role != adminRole && p.Role != "student"},
		{actRemoveAdmin, p.AdminRequest == nil && p.Role == adminRole},
		{actApproveRole, p.AdminRequest != nil && !p.AdminRequest.Mine},
		{actDeclineRole, p.AdminRequest != nil},
	} {
		if a.ok {
			out = append(out, a.name)
		}
	}
	return out
}

func accountOf(id int64) string { return "User " + strconv.FormatInt(id, 10) }
