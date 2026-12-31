package account

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// A learner shares their Learning Passport by a private link, which its QR code opens (audit A100). The passport's own
// number is easy to guess, so it opens nothing: the link holds a secret of its own, and stops working after a month.

const (
	pathPassportShare     = pathLearnerPassport + "share/"
	pathSharedPassport    = "/api/v1/passports/{token}/"
	passportShareLasts    = 30 * 24 * time.Hour
	passportSharesAMinute = 10
	passportOpensAMinute  = 30
	passportTokenBytes    = 32
	passportShareGone     = "This link has stopped working. Ask the learner for a new one."
	passportShareUnknown  = "This link isn't valid. Open it exactly as it was sent."
)

// passportToken is the shape of a link's secret: 32 random bytes, base64url without padding.
var passportToken = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// PassportShare is a link just made. Path is the app page it opens.
type PassportShare struct {
	Path      string    `json:"path"`
	ExpiresAt time.Time `json:"expires_at"`
}

func passportHash(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

func (h *Handler) sharePassport(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "student" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only a learner shares their own Learning Passport.")
		return
	}
	secret := make([]byte, passportTokenBytes)
	if _, err := rand.Read(secret); err != nil {
		serverError(w, fmt.Errorf("make a passport link: %w", err))
		return
	}
	token := base64.RawURLEncoding.EncodeToString(secret)
	out := PassportShare{Path: "/passport/" + token}
	if err := h.pool.QueryRow(r.Context(), `INSERT INTO passport_shares (token_hash, learner_id, expires_at)
		VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING expires_at`,
		passportHash(token), user.ID, passportShareLasts.Seconds()).Scan(&out.ExpiresAt); err != nil {
		serverError(w, fmt.Errorf("keep a passport link: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) sharedPassport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	token := chi.URLParam(r, "token")
	if !passportToken.MatchString(token) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", passportShareUnknown)
		return
	}
	var learner int64
	var name string
	var open bool
	err := h.pool.QueryRow(r.Context(), `SELECT u.id, u.full_name, s.expires_at > now() FROM passport_shares s
		JOIN accounts_user u ON u.id = s.learner_id WHERE s.token_hash = $1 AND u.is_active`, passportHash(token)).Scan(&learner, &name, &open)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", passportShareUnknown)
		return
	case err != nil:
		serverError(w, fmt.Errorf("open a passport link: %w", err))
		return
	case !open:
		httpx.WriteError(w, http.StatusGone, "expired", passportShareGone)
		return
	}
	out, err := h.passportOf(r.Context(), learner, name)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
