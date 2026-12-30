package signup

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	ErrNotFound   = errors.New("not found")
	ErrEmailTaken = errors.New("email already registered")
)

// NewAccount is a person signing up.
type NewAccount struct {
	Email, FullName, CountryCode, Role, PasswordHash string
	DateOfBirth                                      *time.Time
	// GuardianPending marks a learner under 18 who must wait for a parent or guardian to agree.
	GuardianPending bool
	// Journey is the app's random id for the visit that led here, or ""; it only counts how people sign up.
	Journey string
	// ClaimCode is the code on a parent's claim card: a school gave it to them, which is what lets them make an account.
	ClaimCode string
}

// ParentInput is the parent named during student onboarding.
type ParentInput struct {
	Email, FullName, Relationship string
}

// Onboarded is what student onboarding created.
type Onboarded struct {
	Student   Account
	NewParent *Account // set when a parent account was created
}

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

// CreateAccount adds a person and the profile for their role.
func (s *PostgresStore) CreateAccount(ctx context.Context, a NewAccount) (Account, error) {
	var out Account
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		q := s.q.WithTx(tx)
		if a.Role == "parent" {
			// The code is left for them to link their child with once they have confirmed their email and signed in.
			if err := family.ClaimCodeOpen(ctx, q, a.ClaimCode); err != nil {
				return err
			}
		}
		if out, _, err = createIn(ctx, q, a); err != nil {
			return err
		}
		return linkJourney(ctx, q, a, out.ID)
	})
	return out, err
}

// linkJourney ties the account to the visit it came from. Something that isn't an id the app made is passed over: the
// account counts, the visit doesn't.
func linkJourney(ctx context.Context, q *dbgen.Queries, a NewAccount, user int64) error {
	var id pgtype.UUID
	if a.Journey == "" || id.Scan(a.Journey) != nil {
		return nil
	}
	err := q.JourneyMadeAccount(ctx, dbgen.JourneyMadeAccountParams{UserID: pgtype.Int8{Int64: user, Valid: true}, Role: a.Role, ID: id})
	if err != nil {
		return fmt.Errorf("link the visit: %w", err)
	}
	return nil
}

// createIn adds the account and its profile; it returns the student profile
// id for students.
func createIn(ctx context.Context, q *dbgen.Queries, a NewAccount) (Account, int64, error) {
	taken, err := q.EmailTaken(ctx, a.Email)
	if err != nil {
		return Account{}, 0, fmt.Errorf("check email: %w", err)
	}
	if taken {
		return Account{}, 0, ErrEmailTaken
	}
	var dob pgtype.Date
	if a.DateOfBirth != nil {
		dob = pgtype.Date{Time: *a.DateOfBirth, Valid: true}
	}
	id, err := q.CreateAccount(ctx, dbgen.CreateAccountParams{
		Password: a.PasswordHash, Email: a.Email, FullName: a.FullName, CountryCode: a.CountryCode, Role: a.Role,
		Verified:    a.Role != "teacher" && a.Role != "institution",
		DateOfBirth: dob,
	})
	if err != nil {
		return Account{}, 0, fmt.Errorf("create account: %w", err)
	}
	if a.GuardianPending {
		if err := q.SetPendingGuardian(ctx, id); err != nil {
			return Account{}, 0, fmt.Errorf("mark guardian pending: %w", err)
		}
	}
	var profile int64
	switch a.Role {
	case "student":
		profile, err = q.CreateStudentProfile(ctx, id)
	case "teacher":
		err = q.CreateTeacherProfile(ctx, id)
	case "institution":
		err = q.CreateInstitutionAdminProfile(ctx, id)
	case "parent":
		profile, err = q.CreateParentProfile(ctx, id)
	}
	if err != nil {
		return Account{}, 0, fmt.Errorf("create %s profile: %w", a.Role, err)
	}
	acct := Account{ID: id, Email: a.Email, FullName: a.FullName, Password: a.PasswordHash, IsActive: true}
	return acct, profile, nil
}

// OnboardStudent adds a student and links a parent. A parent created here is
// linked at once; an existing parent account has to approve the link.
func (s *PostgresStore) OnboardStudent(ctx context.Context, student NewAccount, parent ParentInput) (Onboarded, error) {
	var out Onboarded
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		acct, studentProfile, err := createIn(ctx, q, student)
		if err != nil {
			return err
		}
		out.Student = acct
		parentProfile, consent, err := s.parentFor(ctx, q, parent, student.CountryCode, &out)
		if err != nil {
			return err
		}
		return q.LinkParent(ctx, dbgen.LinkParentParams{
			RelationshipType: parent.Relationship, ConsentStatus: consent,
			ParentProfileID: parentProfile, StudentProfileID: studentProfile,
		})
	})
	return out, err
}

func (s *PostgresStore) parentFor(ctx context.Context, q *dbgen.Queries, p ParentInput, country string, out *Onboarded) (int64, string, error) {
	existing, err := q.ParentProfileByEmail(ctx, p.Email)
	if err == nil {
		return existing.ID, "pending", nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, "", fmt.Errorf("find parent: %w", err)
	}
	// '!' is Django's unusable password: the parent sets one from the emailed link.
	acct, profile, err := createIn(ctx, q, NewAccount{Email: p.Email, FullName: p.FullName, CountryCode: country, Role: "parent", PasswordHash: "!"})
	if err != nil {
		return 0, "", err
	}
	out.NewParent = &acct
	return profile, "approved", nil
}

func (s *PostgresStore) Account(ctx context.Context, id int64) (Account, error) {
	r, err := s.q.AccountForLink(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Account{}, ErrNotFound
	}
	if err != nil {
		return Account{}, fmt.Errorf("load account: %w", err)
	}
	return Account(r), nil
}

func (s *PostgresStore) AccountByEmail(ctx context.Context, email string) (Account, error) {
	r, err := s.q.AccountByEmailForLink(ctx, email)
	if errors.Is(err, pgx.ErrNoRows) {
		return Account{}, ErrNotFound
	}
	if err != nil {
		return Account{}, fmt.Errorf("load account: %w", err)
	}
	return Account(r), nil
}

func (s *PostgresStore) MarkVerified(ctx context.Context, id int64) error {
	if err := s.q.MarkEmailVerified(ctx, id); err != nil {
		return fmt.Errorf("mark verified: %w", err)
	}
	return nil
}

// AcceptInvitations makes every school invitation waiting for the account an active membership.
func (s *PostgresStore) AcceptInvitations(ctx context.Context, id int64) error {
	if _, err := s.pool.Exec(ctx, `UPDATE institutions_institutionmembership SET status = 'active'
		WHERE user_id = $1 AND status = 'pending'`, id); err != nil {
		return fmt.Errorf("accept invitations: %w", err)
	}
	return nil
}

// SetPassword saves a new password and signs the person out everywhere, so whoever was signed in with the old one is out.
func (s *PostgresStore) SetPassword(ctx context.Context, id int64, hash string) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.q.WithTx(tx).SetAccountPassword(ctx, dbgen.SetAccountPasswordParams{ID: id, Password: hash}); err != nil {
			return err
		}
		return identity.SignOutEverywhere(ctx, tx, id)
	})
	if err != nil {
		return fmt.Errorf("set password: %w", err)
	}
	return nil
}
