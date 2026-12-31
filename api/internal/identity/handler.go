package identity

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// Handler serves sign-in, token refresh, logout and the current user.
type Handler struct {
	users           UserReader
	profiles        ProfileReader
	revoker         Revoker
	tokens          *TokenIssuer
	requireVerified bool
	// signedIn hears of each successful password sign-in (School admin › Settings logs staff sign-ins).
	signedIn func(ctx context.Context, user int64, ip string)
	// sessions keeps where people are signed in; nil keeps nothing.
	sessions SessionKeeper
	guesses  guesses
}

// WithSignIn reports each successful password sign-in to fn, with the request's address. fn runs before the
// tokens are answered, so it should be quick and must not fail the sign-in.
func (h *Handler) WithSignIn(fn func(ctx context.Context, user int64, ip string)) *Handler {
	h.signedIn = fn
	return h
}

// NewHandler wires the identity endpoints to their stores.
func NewHandler(users UserReader, profiles ProfileReader, revoker Revoker, tokens *TokenIssuer, requireVerified bool) *Handler {
	return &Handler{users: users, profiles: profiles, revoker: revoker, tokens: tokens, requireVerified: requireVerified, guesses: newGuesses()}
}

// Mount registers the routes on r.
func (h *Handler) Mount(r chi.Router) {
	r.With(httpx.RateLimit(signInsAConnection, signInWindow)).Post("/api/v1/auth/token/", h.login)
	r.Post("/api/v1/auth/token/refresh/", h.refresh)
	r.Post("/api/v1/auth/logout/", h.logout)
	r.With(h.RequireUser).Get("/api/v1/auth/me/", h.me)
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type refreshRequest struct {
	Refresh string `json:"refresh"`
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	email := strings.TrimSpace(req.Email)
	if email == "" || req.Password == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Email and password are required.")
		return
	}

	right, ok := h.guesses.take(remoteIP(r), email)
	if !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(signInWindow.Seconds())))
		httpx.WriteError(w, http.StatusTooManyRequests, "throttled", "Too many tries. Wait a minute, then sign in again.")
		return
	}
	user, err := h.users.UserByEmail(r.Context(), email)
	if err != nil && !errors.Is(err, ErrNotFound) {
		right()
		h.serverError(w, "look up user", err)
		return
	}
	hash := user.PasswordHash
	if err != nil {
		hash = dummyHash()
	}
	matches, checkErr := CheckPassword(req.Password, hash)
	if err != nil || checkErr != nil || !matches || !user.IsActive {
		httpx.WriteError(w, http.StatusUnauthorized, "invalid_credentials", "No active account found with the given credentials")
		return
	}
	right()
	if h.requireVerified && !user.EmailVerified {
		httpx.WriteError(w, http.StatusUnauthorized, "email_not_verified", "Please verify your email before signing in.")
		return
	}
	if h.signedIn != nil {
		h.signedIn(r.Context(), user.ID, remoteIP(r))
	}
	h.issue(w, r, user.ID, "")
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	userID, claims, ok := h.consumeRefresh(w, r)
	if !ok {
		return
	}
	user, err := h.users.UserByID(r.Context(), userID)
	if errors.Is(err, ErrNotFound) || (err == nil && !user.accepts(claims.IssuedAt)) {
		writeInvalidToken(w)
		return
	}
	if err != nil {
		h.serverError(w, "look up user", err)
		return
	}
	h.issue(w, r, userID, claims.TokenID)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	_, claims, ok := h.consumeRefresh(w, r)
	if !ok {
		return
	}
	if h.sessions != nil {
		if err := h.sessions.EndSession(r.Context(), claims.TokenID); err != nil {
			slog.Error("identity: end the session", "err", err)
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

// consumeRefresh verifies the refresh token in the body and revokes it, so
// each refresh token works exactly once. It writes the error response itself
// and returns the token's user ID and claims.
func (h *Handler) consumeRefresh(w http.ResponseWriter, r *http.Request) (int64, TokenClaims, bool) {
	var req refreshRequest
	if err := httpx.DecodeJSON(r, &req); err != nil || req.Refresh == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A refresh token is required.")
		return 0, TokenClaims{}, false
	}
	claims, err := h.tokens.Parse(req.Refresh, TokenTypeRefresh)
	if err != nil {
		writeInvalidToken(w)
		return 0, TokenClaims{}, false
	}
	userID, err := strconv.ParseInt(claims.UserID, 10, 64)
	if err != nil {
		writeInvalidToken(w)
		return 0, TokenClaims{}, false
	}
	fresh, err := h.revoker.Revoke(r.Context(), claims.TokenID, userID, claims.ExpiresAt)
	if err != nil {
		h.serverError(w, "revoke refresh token", err)
		return 0, TokenClaims{}, false
	}
	if !fresh {
		writeInvalidToken(w)
		return 0, TokenClaims{}, false
	}
	return userID, claims, true
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	user := UserFrom(r.Context())
	memberships, err := h.profiles.Memberships(r.Context(), user.ID)
	if err != nil {
		h.serverError(w, "load memberships", err)
		return
	}
	children, err := h.profiles.ApprovedChildren(r.Context(), user.ID)
	if err != nil {
		h.serverError(w, "load children", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, Me{
		ID:             user.ID,
		Email:          user.Email,
		FullName:       user.FullName,
		Role:           user.Role,
		CountryCode:    user.CountryCode,
		GuardianStatus: user.GuardianStatus,
		PhotoURL:       photoURL(user.PhotoKey),
		Memberships:    nonNil(memberships),
		Children:       nonNil(children),
	})
}

// issue answers a new token pair. previousID is the refresh token it replaces, "" at a new sign-in.
func (h *Handler) issue(w http.ResponseWriter, r *http.Request, userID int64, previousID string) {
	pair, err := h.tokens.IssuePair(userID)
	if err != nil {
		h.serverError(w, "issue tokens", err)
		return
	}
	Remember(r, h.sessions, h.tokens, userID, previousID, pair)
	httpx.WriteJSON(w, http.StatusOK, pair)
}

func (h *Handler) serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("identity: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func writeInvalidToken(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusUnauthorized, "token_not_valid", "Token is invalid or expired")
}

type userKey struct{}

// RequireUser checks the bearer access token and loads the active user.
func (h *Handler) RequireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, found := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !found || raw == "" {
			httpx.WriteError(w, http.StatusUnauthorized, "not_authenticated", "Authentication credentials were not provided.")
			return
		}
		claims, err := h.tokens.Parse(raw, TokenTypeAccess)
		if err != nil {
			writeInvalidToken(w)
			return
		}
		id, err := strconv.ParseInt(claims.UserID, 10, 64)
		if err != nil {
			writeInvalidToken(w)
			return
		}
		user, err := h.users.UserByID(r.Context(), id)
		if errors.Is(err, ErrNotFound) || (err == nil && !user.accepts(claims.IssuedAt)) {
			writeInvalidToken(w)
			return
		}
		if err != nil {
			h.serverError(w, "look up user", err)
			return
		}
		if user.GuardianStatus == GuardianPending && !openWhilePending(r.URL.Path) {
			httpx.WriteError(w, http.StatusForbidden, "guardian_consent_required", "Your parent or guardian needs to agree before you can use Maple.")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey{}, user)))
	})
}

// GuardianPending is the guardian status of a learner under 18 whose parent or guardian hasn't agreed yet.
const GuardianPending = "pending"

// openWhilePending says which signed-in paths a learner waiting for a guardian may use: who they are, and asking
// a guardian.
func openWhilePending(path string) bool {
	return path == "/api/v1/auth/me/" || strings.HasPrefix(path, "/api/v1/guardian-consent/")
}

// UserFrom returns the user RequireUser stored on the request context.
func UserFrom(ctx context.Context) User {
	u, _ := ctx.Value(userKey{}).(User)
	return u
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// remoteIP is the request's address without its port. Behind a trusted proxy, chi's RealIP has already set
// RemoteAddr from X-Forwarded-For.
func remoteIP(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// photoURL is where a person's photo is served from the site's images, or nil when they have none.
func photoURL(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := "/api/v1/site/assets/" + *key
	return &u
}
