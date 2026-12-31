package family

// Parent claim codes: a school's admissions staff issue a one-time code for one of their learners
// (printed on the Parent Claim card); a parent who enters it sees who it is for, then links to that
// learner straight away. Issuing the code is the school's decision, so the link is approved and the
// decision recorded as the issuer's. Codes last 30 days, work once, and only their hash is stored.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	claimPrefix = "/api/v1/family/claim-codes/"
	// Letters and digits that can't be mistaken for one another (no I, L, O, 0 or 1).
	claimAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	claimLength   = 8
	claimLifetime = 30 * 24 * time.Hour
	// Checks and claims one person may make in a window; 31^8 codes make guessing hopeless at this rate.
	claimAttempts = 10
	claimWindow   = 15 * time.Minute
	// A fresh code colliding with a stored one is next to impossible; a few tries settle it.
	issueTries      = 3
	relationshipNew = "guardian"
)

// ErrBadCode is a code that can't be a claim code (wrong length or letters).
var ErrBadCode = errors.New("not a claim code")

// IssuedCode is a new claim code, shown once to the staff member who issued it.
type IssuedCode struct {
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
	// Ended is how many of the learner's unused codes this one replaced.
	Ended int64 `json:"-"`
}

// ClaimPreview is who a code is for, shown to the parent before they link.
type ClaimPreview struct {
	Learner    string `json:"learner"`
	ClassLevel string `json:"class_level"`
	School     string `json:"school"`
}

func newClaimCode() (string, error) {
	var b strings.Builder
	limit := big.NewInt(int64(len(claimAlphabet)))
	for range claimLength {
		n, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", fmt.Errorf("random claim code: %w", err)
		}
		b.WriteByte(claimAlphabet[n.Int64()])
	}
	return b.String(), nil
}

// ClaimHash is the stored form of a claim code as a parent may type it ("a7k9 m3d2"), or ErrBadCode.
func ClaimHash(typed string) ([]byte, error) {
	var b strings.Builder
	for _, r := range strings.ToUpper(typed) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	code := b.String()
	if len(code) != claimLength || strings.Trim(code, claimAlphabet) != "" {
		return nil, ErrBadCode
	}
	sum := sha256.Sum256([]byte(code))
	return sum[:], nil
}

func formatClaimCode(code string) string { return code[:4] + "-" + code[4:] }

// IssueClaimCode makes a code for a learner at one of the viewer's admissions schools. The learner's other codes keep
// working, so each parent can have one.
func (s *PostgresStore) IssueClaimCode(ctx context.Context, v Viewer, student int64) (IssuedCode, error) {
	return s.issue(ctx, v, student, false)
}

// ReplaceClaimCode makes a code in place of the learner's unused ones: a card printed again is a card that was lost.
func (s *PostgresStore) ReplaceClaimCode(ctx context.Context, v Viewer, student int64) (IssuedCode, error) {
	return s.issue(ctx, v, student, true)
}

func (s *PostgresStore) issue(ctx context.Context, v Viewer, student int64, replaces bool) (IssuedCode, error) {
	q := dbgen.New(s.pool)
	staffAt, err := q.StudentSchoolsAmong(ctx, dbgen.StudentSchoolsAmongParams{UserID: student, Schools: nonNil(v.Staff)})
	if err != nil {
		return IssuedCode{}, fmt.Errorf("student schools: %w", err)
	}
	if len(staffAt) == 0 {
		return IssuedCode{}, ErrNotFound
	}
	school := firstShared(staffAt, v.Admissions)
	if school == 0 {
		return IssuedCode{}, ErrForbidden
	}
	expires := time.Now().Add(claimLifetime)
	for range issueTries {
		code, err := newClaimCode()
		if err != nil {
			return IssuedCode{}, err
		}
		hash, _ := ClaimHash(code)
		row, err := q.IssueClaimCode(ctx, dbgen.IssueClaimCodeParams{
			CodeHash: hash, StudentID: student, SchoolID: school, IssuedBy: v.UserID,
			ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true}, Replaces: replaces,
		})
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue
		}
		if err != nil {
			return IssuedCode{}, fmt.Errorf("issue claim code: %w", err)
		}
		return IssuedCode{Code: formatClaimCode(code), ExpiresAt: row.ExpiresAt.Time, Ended: row.Ended}, nil
	}
	return IssuedCode{}, errors.New("issue claim code: no unused code found")
}

func openCode(ctx context.Context, q *dbgen.Queries, typed string) (dbgen.OpenClaimCodeRow, error) {
	hash, err := ClaimHash(typed)
	if err != nil {
		return dbgen.OpenClaimCodeRow{}, err
	}
	row, err := q.OpenClaimCode(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.OpenClaimCodeRow{}, ErrNotFound
	}
	if err != nil {
		return dbgen.OpenClaimCodeRow{}, fmt.Errorf("open claim code: %w", err)
	}
	return row, nil
}

// ClaimCodeOpen checks, inside a transaction the caller has begun, that a code can still be claimed: ErrBadCode or
// ErrNotFound when it can't. The code is not used up.
func ClaimCodeOpen(ctx context.Context, q *dbgen.Queries, typed string) error {
	_, err := openCode(ctx, q, typed)
	return err
}

// CheckClaimCode is who an open code is for.
func (s *PostgresStore) CheckClaimCode(ctx context.Context, typed string) (ClaimPreview, error) {
	row, err := openCode(ctx, dbgen.New(s.pool), typed)
	if err != nil {
		return ClaimPreview{}, err
	}
	return ClaimPreview{Learner: row.StudentName, ClassLevel: row.ClassName, School: row.SchoolName}, nil
}

// ClaimChild links the parent to the code's learner, approved, and uses the code up.
func (s *PostgresStore) ClaimChild(ctx context.Context, parent int64, typed string) (Link, error) {
	var out Link
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		c, err := openCode(ctx, q, typed)
		if err != nil {
			return err
		}
		linkID, err := approvedLink(ctx, q, parent, c)
		if err != nil {
			return err
		}
		if err := q.UseClaimCode(ctx, dbgen.UseClaimCodeParams{
			ID: c.ID, ClaimedBy: pgtype.Int8{Int64: parent, Valid: true}, LinkID: pgtype.Int8{Int64: linkID, Valid: true},
		}); err != nil {
			return fmt.Errorf("use claim code: %w", err)
		}
		rows, err := q.FamilyLinks(ctx, dbgen.FamilyLinksParams{
			Schools: []int64{c.SchoolID}, Parent: parent, Link: pgtype.Int8{Int64: linkID, Valid: true}, PageLimit: 1,
		})
		if err != nil || len(rows) == 0 {
			return fmt.Errorf("reload link %d: %v", linkID, err)
		}
		out = toLink(rows[0])
		return nil
	})
	return out, err
}

// approvedLink is the parent's link to the code's learner, made or approved now, with the school's
// decision recorded as the code's issuer's.
func approvedLink(ctx context.Context, q *dbgen.Queries, parent int64, c dbgen.OpenClaimCodeRow) (int64, error) {
	existing, err := q.ParentStudentLink(ctx, dbgen.ParentStudentLinkParams{Parent: parent, Student: c.StudentID})
	var linkID int64
	switch {
	case err == nil && existing.ConsentStatus == "approved":
		return existing.ID, nil
	case err == nil:
		linkID = existing.ID
		if err := q.SetFamilyLinkStatus(ctx, dbgen.SetFamilyLinkStatusParams{ID: linkID, ConsentStatus: "approved"}); err != nil {
			return 0, fmt.Errorf("approve link: %w", err)
		}
	case errors.Is(err, pgx.ErrNoRows):
		if linkID, err = newLink(ctx, q, parent, c.StudentID); err != nil {
			return 0, err
		}
	default:
		return 0, fmt.Errorf("existing link: %w", err)
	}
	if err := q.RecordFamilyLinkDecision(ctx, dbgen.RecordFamilyLinkDecisionParams{
		LinkID: linkID, SchoolID: c.SchoolID, DecidedBy: c.IssuedBy, Decision: "approved",
	}); err != nil {
		return 0, fmt.Errorf("record decision: %w", err)
	}
	return linkID, nil
}

func newLink(ctx context.Context, q *dbgen.Queries, parent, student int64) (int64, error) {
	pp, err := q.ParentProfileID(ctx, parent)
	if errors.Is(err, pgx.ErrNoRows) {
		pp, err = q.CreateParentProfileFor(ctx, parent)
	}
	if err != nil {
		return 0, fmt.Errorf("parent profile: %w", err)
	}
	sp, err := q.StudentProfileID(ctx, student)
	if errors.Is(err, pgx.ErrNoRows) {
		sp, err = q.CreateStudentProfile(ctx, student)
	}
	if err != nil {
		return 0, fmt.Errorf("student profile: %w", err)
	}
	id, err := q.CreateFamilyLink(ctx, dbgen.CreateFamilyLinkParams{
		RelationshipType: relationshipNew, ConsentStatus: "approved", ParentProfileID: pp, StudentProfileID: sp,
	})
	if err != nil {
		return 0, fmt.Errorf("create link: %w", err)
	}
	return id, nil
}

// ---- handlers ------------------------------------------------------------------

func (h *Handler) issueCode(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Student int64 `json:"student"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Student <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the learner to make a claim code for.")
		return
	}
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	issued, err := h.store.IssueClaimCode(r.Context(), v, in.Student)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders or registrar can issue claim codes.")
	case err != nil:
		serverError(w, "issue claim code", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, issued)
	}
}

// parentCode reads the code a signed-in parent sent; it answers for itself when it can't.
func parentCode(w http.ResponseWriter, r *http.Request) (string, bool) {
	if identity.UserFrom(r.Context()).Role != "parent" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Sign in with a parent account to claim a child.")
		return "", false
	}
	var in struct {
		Code string `json:"code"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the claim code from your child's card.")
		return "", false
	}
	return in.Code, true
}

// WriteClaimError answers for a claim code that can't be used, or for a failure while reading it.
func WriteClaimError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, ErrBadCode):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A claim code has 8 letters and numbers, like A7K9-M3D2.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That code doesn't match a child. Check it, or ask the school for a new one: codes work once and last 30 days.")
	default:
		serverError(w, action, err)
	}
}

func (h *Handler) checkCode(w http.ResponseWriter, r *http.Request) {
	code, ok := parentCode(w, r)
	if !ok {
		return
	}
	preview, err := h.store.CheckClaimCode(r.Context(), code)
	if err != nil {
		WriteClaimError(w, "check claim code", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, preview)
}

func (h *Handler) claimChild(w http.ResponseWriter, r *http.Request) {
	code, ok := parentCode(w, r)
	if !ok {
		return
	}
	link, err := h.store.ClaimChild(r.Context(), identity.UserFrom(r.Context()).ID, code)
	if err != nil {
		WriteClaimError(w, "claim child", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, link)
}
