package identity

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// PostgresStore implements UserReader, ProfileReader and Revoker on Postgres.
// It reads the account tables and writes only identity_revoked_tokens and
// identity_sessions.
type PostgresStore struct {
	q *dbgen.Queries
}

// NewPostgresStore wraps generated queries.
func NewPostgresStore(db dbgen.DBTX) *PostgresStore {
	return &PostgresStore{q: dbgen.New(db)}
}

func (s *PostgresStore) UserByEmail(ctx context.Context, email string) (User, error) {
	row, err := s.q.UserByEmail(ctx, email)
	return toUser(dbgen.UserByIDRow(row), err)
}

func (s *PostgresStore) UserByID(ctx context.Context, id int64) (User, error) {
	row, err := s.q.UserByID(ctx, id)
	return toUser(row, err)
}

func (s *PostgresStore) Memberships(ctx context.Context, userID int64) ([]Membership, error) {
	rows, err := s.q.Memberships(ctx, dbgen.MembershipsParams{UserID: userID, StaffRoles: roles.Staff})
	if err != nil {
		return nil, fmt.Errorf("query memberships: %w", err)
	}
	sees := financeReaders(rows)
	out := make([]Membership, 0, len(rows))
	for _, r := range rows {
		out = append(out, Membership{InstitutionID: r.InstitutionID, InstitutionName: r.InstitutionName, Role: r.Role, Status: r.Status,
			SeesFinances: r.Status == "active" && sees[r.InstitutionID], Counsels: r.Counsels})
	}
	return out, nil
}

// financeReaders answers the schools whose money the person may read, by the rule the finance endpoints use.
func financeReaders(rows []dbgen.MembershipsRow) map[int64]bool {
	held := map[int64]finaccess.Inputs{}
	for _, r := range rows {
		if r.Status != "active" {
			continue
		}
		in := held[r.InstitutionID]
		in.Roles, in.Profiles = append(in.Roles, r.Role), r.FinanceProfiles
		held[r.InstitutionID] = in
	}
	sees := map[int64]bool{}
	for school, in := range held {
		sees[school] = finaccess.Resolve(in).Can(finaccess.View)
	}
	return sees
}

func (s *PostgresStore) ApprovedChildren(ctx context.Context, parentUserID int64) ([]Child, error) {
	rows, err := s.q.ApprovedChildren(ctx, parentUserID)
	if err != nil {
		return nil, fmt.Errorf("query approved children: %w", err)
	}
	out := make([]Child, 0, len(rows))
	for _, r := range rows {
		out = append(out, Child{UserID: r.UserID, FullName: r.FullName, Relationship: r.RelationshipType})
	}
	return out, nil
}

func (s *PostgresStore) Revoke(ctx context.Context, tokenID string, userID int64, expiresAt time.Time) (bool, error) {
	n, err := s.q.RevokeToken(ctx, dbgen.RevokeTokenParams{
		TokenID:   tokenID,
		UserID:    userID,
		ExpiresAt: pgtype.Timestamptz{Time: expiresAt, Valid: true},
	})
	if err != nil {
		return false, fmt.Errorf("revoke token: %w", err)
	}
	return n == 1, nil
}

func toUser(row dbgen.UserByIDRow, err error) (User, error) {
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("query user: %w", err)
	}
	return User{
		ID:             row.ID,
		Email:          row.Email,
		FullName:       row.FullName,
		Role:           row.Role,
		CountryCode:    row.CountryCode,
		PhotoKey:       textPtr(row.PhotoKey),
		PasswordHash:   row.Password,
		IsActive:       row.IsActive,
		EmailVerified:  row.EmailVerified,
		GuardianStatus: row.GuardianStatus,
		TokensFrom:     timePtr(row.TokensFrom),
	}, nil
}

// timePtr is a nullable moment as a pointer: nil when it is NULL.
func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// textPtr is a nullable text column as a pointer: nil when it is NULL.
func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}
