package signup

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// Guardian consent: a learner under 18 who signs up alone waits for a parent or guardian. They name one by email;
// Maple emails a private link to /consent, where the guardian agrees or declines without signing in, and chooses
// what the learner may do (the page's three switches). No name is asked: the answer is kept against the address the
// link went to (Edwin, 23 Dec 2026). A parent who claims the learner opens the account too (migration 00363).
const (
	consentPath     = "/api/v1/guardian-consent/"
	consentLifetime = 7 * 24 * time.Hour
	consentLimit    = 30
	askLimit        = 20 // times a learner may ask for consent in a window
	consentWindow   = time.Minute
	maxConsentNote  = 500
	maxAsksADay     = 5
	consentTerms    = "guardian-consent-2026-12"
	consentApproved = "approved"
	consentDeclined = "declined"
	consentPending  = "pending"
)

// Permissions is what a guardian allows on /consent.
type Permissions struct {
	// VideoOff: the learner joins live classes with video off by default.
	VideoOff bool
	// MessageTeachers: the learner may write to teachers.
	MessageTeachers bool
	// Leaderboards: the learner's points appear on leaderboards.
	Leaderboards bool
}

// The switches as the page shows them, in order, with the keys the API takes.
const (
	askVideoOff        = "video_off"
	askMessageTeachers = "message_teachers"
	askLeaderboards    = "leaderboards"
)

// defaultPermissions is how the switches stand until the guardian moves them.
var defaultPermissions = Permissions{VideoOff: true, MessageTeachers: true, Leaderboards: false}

// asks lists the switches for the page: key, the page's wording and how each stands.
func (p Permissions) asks() []map[string]any {
	return []map[string]any{
		{"key": askVideoOff, "label": "Join live classes with video off by default", "on": p.VideoOff},
		{"key": askMessageTeachers, "label": "Message teachers (you can read every message)", "on": p.MessageTeachers},
		{"key": askLeaderboards, "label": "Appear on class leaderboards", "on": p.Leaderboards},
	}
}

// permissionsFrom reads the switches a guardian sent over the defaults; ok is false when one isn't a switch.
func permissionsFrom(sent map[string]bool) (Permissions, bool) {
	p := defaultPermissions
	for key, on := range sent {
		switch key {
		case askVideoOff:
			p.VideoOff = on
		case askMessageTeachers:
			p.MessageTeachers = on
		case askLeaderboards:
			p.Leaderboards = on
		default:
			return Permissions{}, false
		}
	}
	return p, true
}

// consentToken is a token as issued: 32 random bytes, base64url without padding.
var consentToken = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// ConsentRequest is the newest request a learner sent.
type ConsentRequest struct {
	SentTo    string
	ExpiresAt time.Time
	Decision  string // "", "approved" or "declined"
}

// ConsentLink is what a guardian's link opens.
type ConsentLink struct {
	ID, LearnerID       int64
	ExpiresAt           time.Time
	Replaced, Decided   bool
	LearnerName, School string
	DateOfBirth         *time.Time
}

var (
	// ErrLinkGone is a link that was replaced, used or has expired.
	ErrLinkGone = errors.New("link gone")
	// ErrTooManyAsks is a learner who already asked maxAsksADay times in the last day.
	ErrTooManyAsks = errors.New("too many asks")
)

// MountConsent registers the guardian consent routes. Asking needs the learner signed in; the guardian's link
// needs no account, so those routes are rate limited, private and never cached.
func (h *Handler) MountConsent(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.With(requireUser).Get(consentPath, h.consentStatus)
	r.With(requireUser, identity.RateLimit(askLimit, limitWindow)).Post(consentPath, h.askGuardian)
	r.Group(func(r chi.Router) {
		r.Use(httpx.RateLimit(consentLimit, consentWindow), privateLink)
		r.Get(consentPath+"{token}/", h.openConsent)
		r.Post(consentPath+"{token}/decision/", h.decideConsent)
	})
}

func privateLink(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) consentStatus(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.GuardianStatus != identity.GuardianPending {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": user.GuardianStatus})
		return
	}
	req, err := h.store.LatestConsentRequest(r.Context(), user.ID)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": "not_asked"})
		return
	}
	if err != nil {
		serverError(w, "consent status", err)
		return
	}
	status := consentPending
	switch {
	case req.Decision != "":
		status = req.Decision
	case !req.ExpiresAt.After(h.now()):
		status = "expired"
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status, "sent_to": maskEmail(req.SentTo), "expires_at": req.ExpiresAt})
}

type askInput struct {
	Email   string `json:"email"`
	Message string `json:"message"`
}

func (h *Handler) askGuardian(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.GuardianStatus != identity.GuardianPending {
		httpx.WriteError(w, http.StatusConflict, "not_waiting", "Only a learner under 18 who is waiting for a parent or guardian asks one.")
		return
	}
	var in askInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the email of your parent or guardian.")
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	note := strings.TrimSpace(in.Message)
	switch {
	case !validEmail(email):
		badRequest(w, "Enter a valid email address for your parent or guardian.")
		return
	case strings.EqualFold(email, user.Email):
		badRequest(w, "Enter your parent's or guardian's email, not your own.")
		return
	case len([]rune(note)) > maxConsentNote:
		badRequest(w, fmt.Sprintf("Keep your message under %d characters.", maxConsentNote))
		return
	}
	token, err := NewConsentToken()
	if err != nil {
		serverError(w, "consent token", err)
		return
	}
	expires, err := h.store.AskGuardian(r.Context(), user.ID, email, note, HashConsentToken(token), h.now().Add(consentLifetime))
	if errors.Is(err, ErrTooManyAsks) {
		httpx.WriteError(w, http.StatusTooManyRequests, "too_many_asks", fmt.Sprintf("You can send %d links a day. Try again tomorrow.", maxAsksADay))
		return
	}
	if err != nil {
		serverError(w, "ask guardian", err)
		return
	}
	h.sendConsentRequest(r.Context(), email, firstName(user.FullName), note, token)
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"status": consentPending, "sent_to": maskEmail(email), "expires_at": expires})
}

// openLink finds the request a token opens; it answers 404 or 410 itself.
func (h *Handler) openLink(w http.ResponseWriter, r *http.Request) (ConsentLink, bool) {
	token := chi.URLParam(r, "token")
	if !consentToken.MatchString(token) {
		linkUnknown(w)
		return ConsentLink{}, false
	}
	link, err := h.store.ConsentLink(r.Context(), HashConsentToken(token))
	if errors.Is(err, ErrNotFound) {
		linkUnknown(w)
		return ConsentLink{}, false
	}
	if err != nil {
		serverError(w, "open consent link", err)
		return ConsentLink{}, false
	}
	if link.Replaced || link.Decided || !link.ExpiresAt.After(h.now()) {
		linkGone(w)
		return ConsentLink{}, false
	}
	return link, true
}

func linkUnknown(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "This link isn't recognised.")
}

func linkGone(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusGone, "link_gone", "This link has expired or was already used. Ask the learner to send a new one.")
}

func (h *Handler) openConsent(w http.ResponseWriter, r *http.Request) {
	link, ok := h.openLink(w, r)
	if !ok {
		return
	}
	view := map[string]any{
		"learner": firstName(link.LearnerName), "school": link.School, "status": consentPending, "expires_at": link.ExpiresAt,
		"asks": defaultPermissions.asks(),
	}
	if link.DateOfBirth != nil {
		view["age"] = schoolday.AgeOn(*link.DateOfBirth, h.now())
	}
	httpx.WriteJSON(w, http.StatusOK, view)
}

type decisionInput struct {
	Agree       bool            `json:"agree"`
	Permissions map[string]bool `json:"permissions"`
}

func (h *Handler) decideConsent(w http.ResponseWriter, r *http.Request) {
	var in decisionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send agree, and permissions for the switches you changed.")
		return
	}
	allowed, ok := permissionsFrom(in.Permissions)
	if !ok {
		badRequest(w, "permissions takes video_off, message_teachers and leaderboards.")
		return
	}
	link, ok := h.openLink(w, r)
	if !ok {
		return
	}
	decision := consentDeclined
	if in.Agree {
		decision = consentApproved
	}
	err := h.store.DecideConsent(r.Context(), link, decision, allowed)
	if errors.Is(err, ErrLinkGone) {
		linkGone(w)
		return
	}
	if err != nil {
		serverError(w, "decide consent", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": decision, "learner": firstName(link.LearnerName)})
}

func (h *Handler) sendConsentRequest(ctx context.Context, to, learner, note, token string) {
	link := fmt.Sprintf("%s/consent?token=%s", h.appURL, token)
	body := fmt.Sprintf("Hello,\n\n%s has signed up to Maple Online School and named you as their parent or guardian. "+
		"Learners under 18 need a parent or guardian to agree before they can use Maple.\n\n", learner)
	if note != "" {
		body += fmt.Sprintf("Their message to you:\n\n%s\n\n", note)
	}
	body += fmt.Sprintf("Open this link within 7 days to agree or decline:\n\n%s\n\nIf you don't know %s, ignore this email.\n", link, learner)
	h.send(ctx, Message{To: to, Subject: learner + " asks you to approve their Maple Online School account", Body: body})
}

// ---- store ----------------------------------------------------------------------

// AskGuardian replaces the learner's open request with a new one and returns when it expires. A learner may ask
// maxAsksADay times a day, so Maple's email can't be sent to address after address.
func (s *PostgresStore) AskGuardian(ctx context.Context, learner int64, email, note string, tokenHash []byte, expires time.Time) (time.Time, error) {
	var out time.Time
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		// Lock the learner's row so two asks at once count each other.
		if _, err := q.GuardianStatus(ctx, learner); err != nil {
			return fmt.Errorf("the learner: %w", err)
		}
		asked, err := q.ConsentRequestsToday(ctx, learner)
		if err != nil {
			return fmt.Errorf("count today's requests: %w", err)
		}
		if asked >= maxAsksADay {
			return ErrTooManyAsks
		}
		if err := q.ReplaceOpenConsentRequests(ctx, learner); err != nil {
			return fmt.Errorf("replace open requests: %w", err)
		}
		row, err := q.AddConsentRequest(ctx, dbgen.AddConsentRequestParams{
			LearnerID: learner, GuardianEmail: email, Message: note, TokenHash: tokenHash,
			ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
		})
		if err != nil {
			return fmt.Errorf("add consent request: %w", err)
		}
		out = row.ExpiresAt.Time
		return nil
	})
	return out, err
}

// LatestConsentRequest is the learner's newest request that wasn't replaced.
func (s *PostgresStore) LatestConsentRequest(ctx context.Context, learner int64) (ConsentRequest, error) {
	row, err := s.q.LatestConsentRequest(ctx, learner)
	if errors.Is(err, pgx.ErrNoRows) {
		return ConsentRequest{}, ErrNotFound
	}
	if err != nil {
		return ConsentRequest{}, err
	}
	return ConsentRequest{SentTo: row.GuardianEmail, ExpiresAt: row.ExpiresAt.Time, Decision: row.Decision.String}, nil
}

// ConsentLink is the request a token's hash opens.
func (s *PostgresStore) ConsentLink(ctx context.Context, tokenHash []byte) (ConsentLink, error) {
	row, err := s.q.ConsentRequestByHash(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ConsentLink{}, ErrNotFound
	}
	if err != nil {
		return ConsentLink{}, err
	}
	link := ConsentLink{
		ID: row.ID, LearnerID: row.LearnerID, ExpiresAt: row.ExpiresAt.Time,
		Replaced: row.ReplacedAt.Valid, Decided: row.DecidedAt.Valid, LearnerName: row.FullName, School: row.School,
	}
	if row.DateOfBirth.Valid {
		dob := row.DateOfBirth.Time
		link.DateOfBirth = &dob
	}
	return link, nil
}

// DecideConsent records the guardian's answer once; agreeing opens the learner's account and keeps what they allow.
func (s *PostgresStore) DecideConsent(ctx context.Context, link ConsentLink, decision string, allowed Permissions) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		n, err := q.DecideConsentRequest(ctx, dbgen.DecideConsentRequestParams{
			ID: link.ID, Decision: pgtype.Text{String: decision, Valid: true}, TermsVersion: consentTerms,
		})
		if err != nil {
			return fmt.Errorf("decide consent: %w", err)
		}
		if n == 0 {
			return ErrLinkGone
		}
		if decision != consentApproved {
			return nil
		}
		if err := q.SetGuardianPermissions(ctx, dbgen.SetGuardianPermissionsParams{
			LearnerID: link.LearnerID, VideoOff: allowed.VideoOff, MessageTeachers: allowed.MessageTeachers,
			Leaderboards: allowed.Leaderboards, ConsentRequestID: pgtype.Int8{Int64: link.ID, Valid: true},
		}); err != nil {
			return fmt.Errorf("keep permissions: %w", err)
		}
		return q.ApproveGuardian(ctx, link.LearnerID)
	})
}

// ---- helpers ------------------------------------------------------------------

// NewConsentToken is a private link's token: 32 random bytes, which HashConsentToken makes ready to store.
func NewConsentToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// HashConsentToken is how a consent token is stored: only its SHA-256.
func HashConsentToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// maskEmail shows where a link went without the whole address: g***@example.com.
func maskEmail(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 1 {
		return "***"
	}
	return email[:1] + "***" + email[at:]
}

func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return ""
}
