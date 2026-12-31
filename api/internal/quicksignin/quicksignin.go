// Package quicksignin signs people in without typing a password: a shared computer shows a short code that a
// signed-in phone approves, and a school learner signs in with the badge their school printed and its PIN.
package quicksignin

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	sessionsPath = "/api/v1/auth/qr-sessions/"
	badgePath    = "/api/v1/auth/badge/"
	issuePath    = "/api/v1/schools/{school}/learners/{learner}/badge/"

	// alphabet has no I, O, 0 or 1, which are read wrongly off a screen or a printed badge.
	alphabet     = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	codePrefix   = "MPL-"
	codeLength   = 4
	badgeLength  = 12
	pinDigits    = 4
	qrLifetime   = 90 * time.Second
	collectGrace = 2 * time.Minute // a computer still collects an approval it polls for shortly after the code ran out
	maxPinFails  = 5
	restFor      = 15 * time.Minute
	codeAttempts = 5
	limitWindow  = time.Minute
	createLimit  = 60  // codes a school's computers may ask for in a minute, sharing one address
	pollLimit    = 60  // times one computer may ask in a minute; it asks about every two seconds
	approveLimit = 20  // codes a person may try in a minute
	badgeLimit   = 120 // a school's computer room shares one address
)

// BadgeIssuers make and take away a school's learner badges: its leaders, registrar and class teachers.
var BadgeIssuers = append(append([]string{}, roles.Admissions...), "class_teacher")

var errGone = errors.New("gone")

// Handler serves quick sign-in.
type Handler struct {
	pool        *pgxpool.Pool
	tokens      *identity.TokenIssuer
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

// NewHandler builds the quick sign-in handler.
func NewHandler(pool *pgxpool.Pool, tokens *identity.TokenIssuer, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, tokens: tokens, requireUser: requireUser, now: time.Now}
}

// Mount registers the routes. Asking for a code, polling and badge sign-in need no account, so they are rate limited
// and never cached; approving a code and managing badges need someone signed in.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(noStore)
		r.With(httpx.RateLimit(createLimit, limitWindow)).Post(sessionsPath, h.createSession)
		r.With(h.requireUser, identity.RateLimit(approveLimit, limitWindow)).Post(sessionsPath+"approve/", h.approve)
		r.With(httpx.RateLimitBy(pollLimit, limitWindow, computer)).Get(sessionsPath+"{poll}/", h.poll)
		r.With(httpx.RateLimit(badgeLimit, limitWindow)).Post(badgePath, h.badgeSignIn)
		r.With(h.requireUser).Post(issuePath, h.issueBadge)
		r.With(h.requireUser).Delete(issuePath, h.revokeBadge)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

// computer is the one asking, by the secret only it holds: a room of computers shares one address.
func computer(r *http.Request) string {
	return chi.URLParam(r, "poll")
}

// createSession gives a computer a code to show and a secret to poll with.
func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	if err := q.CloseExpiredQRSignIns(r.Context()); err != nil {
		serverError(w, "close expired codes", err)
		return
	}
	expires := h.now().Add(qrLifetime)
	for range codeAttempts {
		code, err := randomFrom(alphabet, codeLength)
		if err != nil {
			serverError(w, "make a code", err)
			return
		}
		secret, err := randomSecret()
		if err != nil {
			serverError(w, "make a secret", err)
			return
		}
		_, err = q.AddQRSignIn(r.Context(), dbgen.AddQRSignInParams{
			Code: codePrefix + code, PollHash: hash(secret), ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
		})
		if errors.Is(err, pgx.ErrNoRows) {
			continue // another computer shows this code now
		}
		if err != nil {
			serverError(w, "store a code", err)
			return
		}
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"code": codePrefix + code, "poll": secret, "expires_at": expires})
		return
	}
	serverError(w, "store a code", errors.New("every code tried is in use"))
}

type approveInput struct {
	Code string `json:"code"`
}

// approve signs the computer showing the code in as the phone's user.
func (h *Handler) approve(w http.ResponseWriter, r *http.Request) {
	var in approveInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Send the code the computer shows.")
		return
	}
	code, ok := shownCode(in.Code)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "The code is MPL- and four letters or numbers.")
		return
	}
	user := identity.UserFrom(r.Context())
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		row, err := q.QRSignInByCode(r.Context(), code)
		if err != nil {
			return err
		}
		if row.ConsumedAt.Valid || row.ApprovedBy.Valid || !row.ExpiresAt.Time.After(h.now()) {
			return errGone
		}
		return q.ApproveQRSignIn(r.Context(), dbgen.ApproveQRSignInParams{ID: row.ID, ApprovedBy: pgtype.Int8{Int64: user.ID, Valid: true}})
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No computer shows that code. Check it and try again.")
	case errors.Is(err, errGone):
		httpx.WriteError(w, http.StatusGone, "gone", "That code was used or has run out. Ask the computer for a new one.")
	case err != nil:
		serverError(w, "approve a code", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": "approved"})
	}
}

// poll tells the computer whether its code was approved, and hands it the tokens once.
func (h *Handler) poll(w http.ResponseWriter, r *http.Request) {
	secret := chi.URLParam(r, "poll")
	var (
		userID  int64
		pending bool
	)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		row, err := q.QRSignInByPoll(r.Context(), hash(secret))
		if err != nil {
			return err
		}
		now := h.now()
		switch {
		case row.ConsumedAt.Valid:
			return errGone
		case row.ApprovedBy.Valid && now.Before(row.ExpiresAt.Time.Add(collectGrace)):
			userID = row.ApprovedBy.Int64
			return q.ConsumeQRSignIn(r.Context(), row.ID)
		case !row.ExpiresAt.Time.After(now):
			return errGone
		default:
			pending = true
			return nil
		}
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This sign-in isn't recognised.")
	case errors.Is(err, errGone):
		httpx.WriteError(w, http.StatusGone, "gone", "This code was used or has run out. Show a new one.")
	case err != nil:
		serverError(w, "poll a code", err)
	case pending:
		httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"status": "pending"})
	default:
		h.writeTokens(w, r, userID)
	}
}

type badgeInput struct {
	Badge string `json:"badge"`
	PIN   string `json:"pin"`
}

type badgeOutcome int

const (
	badgeRefused badgeOutcome = iota
	badgeResting
	badgeAccepted
)

// badgeSignIn signs a learner in with their badge's code and PIN.
func (h *Handler) badgeSignIn(w http.ResponseWriter, r *http.Request) {
	var in badgeInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuseBadge(w)
		return
	}
	code, ok := badgeCode(in.Badge)
	if !ok || !validPIN(in.PIN) {
		refuseBadge(w)
		return
	}
	var (
		outcome badgeOutcome
		learner int64
	)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		outcome, learner, err = h.checkBadge(r.Context(), dbgen.New(tx), code, in.PIN)
		return err
	})
	switch {
	case err != nil:
		serverError(w, "badge sign-in", err)
	case outcome == badgeResting:
		httpx.WriteError(w, http.StatusLocked, "badge_resting", "This badge had too many wrong PINs. Wait 15 minutes, or ask your teacher.")
	case outcome == badgeRefused:
		refuseBadge(w)
	default:
		h.writeTokens(w, r, learner)
	}
}

func (h *Handler) checkBadge(ctx context.Context, q *dbgen.Queries, code, pin string) (badgeOutcome, int64, error) {
	badge, err := q.LearnerBadgeByCode(ctx, hash(code))
	if errors.Is(err, pgx.ErrNoRows) {
		return badgeRefused, 0, nil
	}
	if err != nil {
		return badgeRefused, 0, err
	}
	now := h.now()
	if badge.LockedUntil.Valid && badge.LockedUntil.Time.After(now) {
		return badgeResting, 0, nil
	}
	if !badge.MaySignIn {
		return badgeRefused, 0, nil
	}
	right, err := identity.CheckPassword(pin, badge.PinHash)
	if err != nil {
		return badgeRefused, 0, err
	}
	if !right {
		return badgeRefused, 0, q.BadgePinFailed(ctx, dbgen.BadgePinFailedParams{
			ID: badge.ID, MaxFails: maxPinFails, LockedUntil: pgtype.Timestamptz{Time: now.Add(restFor), Valid: true},
		})
	}
	return badgeAccepted, badge.LearnerID, q.BadgePinPassed(ctx, badge.ID)
}

func refuseBadge(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusUnauthorized, "badge_refused", "That badge and PIN don't match. Check them and try again.")
}

// Badge is a learner's sign-in badge as it is made: Maple keeps only hashes, so its code and PIN are read once.
type Badge struct {
	Code, PIN string
	pinHash   string
}

// NewBadge makes a code and a PIN. Hashing the PIN is slow on purpose, so do it before beginning a transaction.
func NewBadge() (Badge, error) {
	code, err := randomFrom(alphabet, badgeLength)
	if err != nil {
		return Badge{}, fmt.Errorf("badge code: %w", err)
	}
	pin, err := randomPIN()
	if err != nil {
		return Badge{}, fmt.Errorf("badge PIN: %w", err)
	}
	pinHash, err := identity.HashPassword(pin)
	if err != nil {
		return Badge{}, fmt.Errorf("hash the PIN: %w", err)
	}
	return Badge{Code: code, PIN: pin, pinHash: pinHash}, nil
}

// Give makes the badge the learner's, in place of the one they had from the school.
func (b Badge) Give(ctx context.Context, q *dbgen.Queries, school, learner, issuer int64) error {
	if _, err := q.RevokeLearnerBadges(ctx, dbgen.RevokeLearnerBadgesParams{LearnerID: learner, InstitutionID: school}); err != nil {
		return fmt.Errorf("take the old badge away: %w", err)
	}
	if err := q.AddLearnerBadge(ctx, dbgen.AddLearnerBadgeParams{
		LearnerID: learner, InstitutionID: school, CodeHash: hash(b.Code), PinHash: b.pinHash,
		IssuedBy: pgtype.Int8{Int64: issuer, Valid: true},
	}); err != nil {
		return fmt.Errorf("store the badge: %w", err)
	}
	return nil
}

// issueBadge makes a learner a new badge, replacing the one they had, and answers its code and PIN once.
func (h *Handler) issueBadge(w http.ResponseWriter, r *http.Request) {
	school, learner, ok := h.badgeTarget(w, r)
	if !ok {
		return
	}
	b, err := NewBadge()
	if err != nil {
		serverError(w, "make a badge", err)
		return
	}
	issuer := identity.UserFrom(r.Context()).ID
	if err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return b.Give(r.Context(), dbgen.New(tx), school, learner, issuer)
	}); err != nil {
		serverError(w, "store a badge", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"badge": b.Code, "pin": b.PIN})
}

// revokeBadge takes a learner's badge away.
func (h *Handler) revokeBadge(w http.ResponseWriter, r *http.Request) {
	school, learner, ok := h.badgeTarget(w, r)
	if !ok {
		return
	}
	n, err := dbgen.New(h.pool).RevokeLearnerBadges(r.Context(), dbgen.RevokeLearnerBadgesParams{LearnerID: learner, InstitutionID: school})
	switch {
	case err != nil:
		serverError(w, "revoke a badge", err)
	case n == 0:
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This learner has no badge in use.")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// badgeTarget checks the signed-in person makes badges at the school and the learner is one of its learners.
func (h *Handler) badgeTarget(w http.ResponseWriter, r *http.Request) (int64, int64, bool) {
	school, okSchool := pathID(r, "school")
	learner, okLearner := pathID(r, "learner")
	if !okSchool || !okLearner {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, 0, false
	}
	q := dbgen.New(h.pool)
	staff, err := q.SchoolMemberRole(r.Context(), dbgen.SchoolMemberRoleParams{
		UserID: identity.UserFrom(r.Context()).ID, InstitutionID: school, Roles: BadgeIssuers,
	})
	if err != nil {
		serverError(w, "check badge staff", err)
		return 0, 0, false
	}
	if !staff {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's leaders, registrar and class teachers make learner badges.")
		return 0, 0, false
	}
	enrolled, err := q.SchoolMemberRole(r.Context(), dbgen.SchoolMemberRoleParams{UserID: learner, InstitutionID: school, Roles: []string{"student"}})
	if err != nil {
		serverError(w, "check badge learner", err)
		return 0, 0, false
	}
	if !enrolled {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This learner isn't at your school.")
		return 0, 0, false
	}
	return school, learner, true
}

func (h *Handler) writeTokens(w http.ResponseWriter, r *http.Request, userID int64) {
	pair, err := h.tokens.IssuePair(userID)
	if err != nil {
		serverError(w, "issue tokens", err)
		return
	}
	identity.Remember(r, identity.NewPostgresStore(h.pool), h.tokens, userID, "", pair)
	httpx.WriteJSON(w, http.StatusOK, pair)
}

// shownCode reads a code however it was typed: "mpl-ab3d", "MPL AB3D" or "AB3D".
func shownCode(raw string) (string, bool) {
	s := strings.TrimPrefix(squash(raw), "MPL")
	if len(s) != codeLength || !inAlphabet(s) {
		return "", false
	}
	return codePrefix + s, true
}

// badgeCode reads a badge's code, ignoring case, spaces and hyphens.
func badgeCode(raw string) (string, bool) {
	s := squash(raw)
	return s, len(s) == badgeLength && inAlphabet(s)
}

func squash(raw string) string {
	return strings.Map(func(c rune) rune {
		if c == ' ' || c == '-' {
			return -1
		}
		return c
	}, strings.ToUpper(strings.TrimSpace(raw)))
}

func inAlphabet(s string) bool {
	for _, c := range s {
		if !strings.ContainsRune(alphabet, c) {
			return false
		}
	}
	return true
}

func validPIN(pin string) bool {
	if len(pin) != pinDigits {
		return false
	}
	for _, c := range pin {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

func randomFrom(set string, n int) (string, error) {
	out := make([]byte, n)
	limit := big.NewInt(int64(len(set)))
	for i := range out {
		k, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", err
		}
		out[i] = set[k.Int64()]
	}
	return string(out), nil
}

func randomPIN() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(10_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%04d", n.Int64()), nil
}

func randomSecret() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func hash(s string) []byte {
	sum := sha256.Sum256([]byte(s))
	return sum[:]
}

func pathID(r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	return id, err == nil && id > 0
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("quicksignin: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
