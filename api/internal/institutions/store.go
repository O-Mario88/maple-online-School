// Package institutions serves schools and their memberships (staff, students,
// parents), including inviting people by email.
package institutions

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

var (
	ErrNotFound   = errors.New("not found")
	ErrLastLeader = errors.New("a school needs at least one active leader")
)

// SchoolBeingChecked is why a new school can't invite people yet.
const SchoolBeingChecked = "Maple is still checking your school. You can invite people once it is verified, and we'll tell you when that is."

// CheckWaiting says what an invitation waits for: the school's check, or first the leader's own.
func CheckWaiting(leaderVerified bool) string {
	if leaderVerified {
		return SchoolBeingChecked
	}
	return "Maple must verify your account before you can invite people."
}

type School struct {
	ID               int64     `json:"id"`
	Name             string    `json:"name"`
	CountryCode      string    `json:"country_code"`
	SchoolLevel      string    `json:"school_level"`
	CurriculumTrack  string    `json:"curriculum_track"`
	PrimaryColor     string    `json:"primary_color"`
	SecondaryColor   string    `json:"secondary_color"`
	SubscriptionPlan string    `json:"subscription_plan"`
	IsActive         bool      `json:"is_active"`
	CreatedAt        time.Time `json:"created_at"`
}

type Membership struct {
	ID              int64     `json:"id"`
	User            int64     `json:"user"`
	FullName        string    `json:"full_name"`
	Email           string    `json:"email"`
	Institution     int64     `json:"institution"`
	InstitutionName string    `json:"institution_name"`
	Role            string    `json:"role"`
	Status          string    `json:"status"`
	JoinedAt        time.Time `json:"joined_at"`
}

// MembershipRef is enough of a membership to decide who may change it.
type MembershipRef struct {
	ID, User, Institution int64
	Role, Status          string
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) LeaderSchools(ctx context.Context, userID int64) ([]int64, error) {
	ids, err := s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Leaders})
	if err != nil {
		return nil, fmt.Errorf("load schools: %w", err)
	}
	return ids, nil
}

func (s *PostgresStore) MySchools(ctx context.Context, userID int64) ([]School, error) {
	rows, err := s.q.MySchools(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list schools: %w", err)
	}
	out := make([]School, 0, len(rows))
	for _, r := range rows {
		out = append(out, School{
			ID: r.ID, Name: r.Name, CountryCode: r.CountryCode, SchoolLevel: r.SchoolLevel, CurriculumTrack: r.CurriculumTrack,
			PrimaryColor: r.PrimaryColor, SecondaryColor: r.SecondaryColor, SubscriptionPlan: r.SubscriptionPlan,
			IsActive: r.IsActive, CreatedAt: r.CreatedAt.Time,
		})
	}
	return out, nil
}

// CreateSchool adds a school with its founder as the active head teacher. byMaple is true when
// Maple's own team creates it: only then does the school start verified (D4).
func (s *PostgresStore) CreateSchool(ctx context.Context, founder int64, name, country, level string, byMaple bool) (int64, error) {
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		var err error
		params := dbgen.CreateSchoolParams{Name: name, CountryCode: country, CurriculumTrack: curriculumFor(country), SchoolLevel: level}
		if byMaple {
			params.Verified, params.VerifiedBy = true, pgtype.Int8{Int64: founder, Valid: true}
		}
		id, err = q.CreateSchool(ctx, params)
		if err != nil {
			return fmt.Errorf("create school: %w", err)
		}
		if _, err := q.AddMembership(ctx, dbgen.AddMembershipParams{UserID: founder, InstitutionID: id, Role: "headteacher", Status: "active"}); err != nil {
			return fmt.Errorf("add founder: %w", err)
		}
		if byMaple {
			return nil
		}
		return AskForCheck(ctx, q, founder, name)
	})
	return id, err
}

// AskForCheck tells Maple's admins that a founder has set up a school for them to check, and the founder that they
// wait for it. Verifying the founder earlier vouched for the person; the school is checked too before it invites (D4).
func AskForCheck(ctx context.Context, q *dbgen.Queries, founder int64, school string) error {
	err := inbox.Notify(ctx, q, founder, inbox.Note{
		Kind: "school_awaiting_check", Title: "Maple is checking " + school,
		Body: "Carry on setting it up. You can invite your staff once it is verified, and we'll tell you when that is.",
		Link: "/admin/onboarding",
	})
	if err != nil {
		return err
	}
	if err := q.AskMapleToCheckSchool(ctx, dbgen.AskMapleToCheckSchoolParams{
		Title: "A new school needs checking",
		Body:  school + " has been set up by a founder you verified. It can't invite its staff until you verify it too.",
		Link:  fmt.Sprintf("/command/growth?user=%d", founder),
	}); err != nil {
		return fmt.Errorf("ask Maple to check the school: %w", err)
	}
	return nil
}

func (s *PostgresStore) UpdateSchool(ctx context.Context, id int64, name, color *string) error {
	if err := s.q.UpdateSchool(ctx, dbgen.UpdateSchoolParams{ID: id, Name: text(name), PrimaryColor: text(color)}); err != nil {
		return fmt.Errorf("update school: %w", err)
	}
	return nil
}

// Invite gives each email a pending membership, creating an account (with no
// password yet) for anyone new. It returns who was invited and the school's
// name, for the invitation emails.
func (s *PostgresStore) Invite(ctx context.Context, school int64, emails []string, role string) ([]Invitee, string, error) {
	var invited []Invitee
	var name string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) (err error) {
		invited, name, err = s.InviteOn(ctx, s.q.WithTx(tx), school, emails, role)
		return err
	})
	return invited, name, err
}

// InviteOn is Invite inside a transaction the caller has begun: the invitations are kept or dropped with it.
func (s *PostgresStore) InviteOn(ctx context.Context, q *dbgen.Queries, school int64, emails []string, role string) ([]Invitee, string, error) {
	var invited []Invitee
	country, err := q.SchoolCountry(ctx, school)
	if err != nil {
		return nil, "", fmt.Errorf("load school: %w", err)
	}
	name, err := q.SchoolName(ctx, school)
	if err != nil {
		return nil, "", fmt.Errorf("load school name: %w", err)
	}
	for _, email := range emails {
		isNew := false
		user, err := q.UserIDByEmail(ctx, email)
		if errors.Is(err, pgx.ErrNoRows) {
			isNew = true
			user, err = q.CreateInvitedUser(ctx, dbgen.CreateInvitedUserParams{
				Email: email, FullName: strings.SplitN(email, "@", 2)[0], CountryCode: country, Role: platformRole(role),
			})
		}
		if err != nil {
			return nil, "", fmt.Errorf("find or create invitee: %w", err)
		}
		if _, err := q.AddMembership(ctx, dbgen.AddMembershipParams{UserID: user, InstitutionID: school, Role: role, Status: "pending"}); err != nil {
			return nil, "", fmt.Errorf("invite: %w", err)
		}
		if err := inbox.Notify(ctx, q, user, inbox.Note{
			Kind:  "school_invite",
			Title: "Invitation from " + name,
			Body:  name + " invited you to join as " + roles.One(role) + ".",
			Link:  "/invitations",
		}); err != nil {
			return nil, "", err
		}
		acct, err := q.UserByID(ctx, user)
		if err != nil {
			return nil, "", fmt.Errorf("load invitee: %w", err)
		}
		invited = append(invited, Invitee{
			ID: acct.ID, Email: acct.Email, FullName: acct.FullName, PasswordHash: acct.Password,
			EmailVerified: acct.EmailVerified, IsActive: acct.IsActive, New: isNew,
		})
	}
	return invited, name, nil
}

func (s *PostgresStore) Memberships(ctx context.Context, leader []int64, viewer int64, school *int64) ([]Membership, error) {
	params := dbgen.ListMembershipsParams{LeaderSchools: leader, ViewerID: viewer}
	if school != nil {
		params.SchoolID = pgtype.Int8{Int64: *school, Valid: true}
	}
	rows, err := s.q.ListMemberships(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("list memberships: %w", err)
	}
	out := make([]Membership, 0, len(rows))
	for _, r := range rows {
		out = append(out, Membership{
			ID: r.ID, User: r.UserID, FullName: r.FullName, Email: r.Email, Institution: r.InstitutionID,
			InstitutionName: r.InstitutionName, Role: r.Role, Status: r.Status, JoinedAt: r.JoinedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) Membership(ctx context.Context, id int64) (MembershipRef, error) {
	r, err := s.q.GetMembership(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return MembershipRef{}, ErrNotFound
	}
	if err != nil {
		return MembershipRef{}, fmt.Errorf("load membership: %w", err)
	}
	return MembershipRef{ID: r.ID, User: r.UserID, Institution: r.InstitutionID, Role: r.Role, Status: r.Status}, nil
}

// UpdateMembership changes the role or status, refusing to leave a school
// without an active leader. A learner's class places follow it, so nobody
// learns in the classes of a school they aren't an active member of.
func (s *PostgresStore) UpdateMembership(ctx context.Context, m MembershipRef, role, status *string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockStudentAssessment(ctx, fmt.Sprintf("memberships:%d", m.Institution)); err != nil {
			return fmt.Errorf("lock school: %w", err)
		}
		wasLeader := m.Status == "active" && slices.Contains(roles.Leaders, m.Role)
		staysLeader := (status == nil || *status == "active") && slices.Contains(roles.Leaders, deref(role, m.Role))
		if wasLeader && !staysLeader {
			n, err := q.CountActiveLeaders(ctx, dbgen.CountActiveLeadersParams{InstitutionID: m.Institution, LeaderRoles: roles.Leaders})
			if err != nil {
				return fmt.Errorf("count leaders: %w", err)
			}
			if n <= 1 {
				return ErrLastLeader
			}
		}
		if err := q.UpdateMembership(ctx, dbgen.UpdateMembershipParams{ID: m.ID, Role: text(role), Status: text(status)}); err != nil {
			return fmt.Errorf("update membership: %w", err)
		}
		// Only one of the two does anything: a learner's class places pause and resume with their membership.
		if err := q.PauseClassPlaces(ctx, dbgen.PauseClassPlacesParams{SchoolID: m.Institution, StudentID: m.User}); err != nil {
			return fmt.Errorf("pause class places: %w", err)
		}
		if err := q.ResumeClassPlaces(ctx, dbgen.ResumeClassPlacesParams{SchoolID: m.Institution, StudentID: m.User}); err != nil {
			return fmt.Errorf("resume class places: %w", err)
		}
		return nil
	})
}

func (s *PostgresStore) UserVerified(ctx context.Context, userID int64) (bool, error) {
	ok, err := s.q.UserAccountVerified(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return ok, err
}

func (s *PostgresStore) SchoolVerified(ctx context.Context, schoolID int64) (bool, error) {
	ok, err := s.q.SchoolAccountVerified(ctx, schoolID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return ok, err
}

// VerifyUser marks an account verified by a Maple administrator; ErrNotFound when there's no such account.
func (s *PostgresStore) VerifyUser(ctx context.Context, userID, adminID int64) error {
	n, err := s.q.VerifyUserAccount(ctx, dbgen.VerifyUserAccountParams{
		ID:         userID,
		VerifiedBy: pgtype.Int8{Int64: adminID, Valid: true},
	})
	return verified(n, err, "verify account")
}

// VerifySchool marks a school verified by a Maple administrator; ErrNotFound when there's no such school.
func (s *PostgresStore) VerifySchool(ctx context.Context, schoolID, adminID int64) error {
	n, err := s.q.VerifySchoolAccount(ctx, dbgen.VerifySchoolAccountParams{
		ID:         schoolID,
		VerifiedBy: pgtype.Int8{Int64: adminID, Valid: true},
	})
	return verified(n, err, "verify school")
}

func verified(rows int64, err error, action string) error {
	if err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

// platformRole is the account role for someone invited with a school role.
func platformRole(schoolRole string) string {
	switch {
	case schoolRole == "student" || schoolRole == "parent":
		return schoolRole
	case slices.Contains(roles.Leaders, schoolRole):
		return "institution"
	default:
		return "teacher"
	}
}

func curriculumFor(country string) string {
	switch country {
	case "KE":
		return "kenya"
	case "RW":
		return "rwanda"
	default:
		return "uganda"
	}
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func deref(s *string, fallback string) string {
	if s == nil {
		return fallback
	}
	return *s
}
