package identity

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// DeviceSession is one device someone is signed in on, named by its refresh token.
type DeviceSession struct {
	UserID int64
	// PreviousID is the refresh token this one replaces; empty at a new sign-in.
	PreviousID string
	RefreshID  string
	ExpiresAt  time.Time
	Device     string
}

// SessionKeeper remembers where people are signed in, so an admin can see it and sign them out.
type SessionKeeper interface {
	KeepSession(ctx context.Context, s DeviceSession) error
	EndSession(ctx context.Context, refreshID string) error
}

// WithSessions keeps each sign-in's device in k.
func (h *Handler) WithSessions(k SessionKeeper) *Handler {
	h.sessions = k
	return h
}

// Remember keeps the device a new token pair was given to. A failure is logged and doesn't fail the sign-in.
func Remember(r *http.Request, k SessionKeeper, tokens *TokenIssuer, userID int64, previousID string, pair TokenPair) {
	if k == nil {
		return
	}
	c, err := tokens.Parse(pair.Refresh, TokenTypeRefresh)
	if err == nil {
		err = k.KeepSession(r.Context(), DeviceSession{UserID: userID, PreviousID: previousID, RefreshID: c.TokenID,
			ExpiresAt: c.ExpiresAt, Device: DeviceName(r.UserAgent())})
	}
	if err != nil {
		slog.Error("identity: keep the session", "err", err)
	}
}

// deviceNames are the words in a browser's or the app's user agent that say what it runs on, the narrower ones first.
var deviceNames = []struct{ word, name string }{
	{"iphone", "iPhone"}, {"ipad", "iPad"}, {"cfnetwork", "iPhone"},
	{"android", "Android"}, {"okhttp", "Android"},
	{"cros", "Chromebook"}, {"macintosh", "Mac"}, {"windows", "Windows computer"}, {"linux", "Linux computer"},
}

// DeviceName says what kind of device a user agent is, or "" when it doesn't tell.
func DeviceName(agent string) string {
	low := strings.ToLower(agent)
	for _, d := range deviceNames {
		if strings.Contains(low, d.word) {
			return d.name
		}
	}
	return ""
}

// KeepSession moves a session on to its new refresh token, or opens one.
func (s *PostgresStore) KeepSession(ctx context.Context, d DeviceSession) error {
	expires := pgtype.Timestamptz{Time: d.ExpiresAt, Valid: true}
	if d.PreviousID == "" {
		if err := s.q.RecordSignIn(ctx, dbgen.RecordSignInParams{UserID: d.UserID, Device: d.Device}); err != nil {
			return fmt.Errorf("record sign-in: %w", err)
		}
	} else {
		n, err := s.q.MoveSession(ctx, dbgen.MoveSessionParams{RefreshID: d.RefreshID, ExpiresAt: expires, Device: d.Device,
			PreviousID: d.PreviousID, UserID: d.UserID})
		if err != nil {
			return fmt.Errorf("move session: %w", err)
		}
		if n > 0 {
			return nil
		}
	}
	if err := s.q.OpenSession(ctx, dbgen.OpenSessionParams{UserID: d.UserID, RefreshID: d.RefreshID, ExpiresAt: expires, Device: d.Device}); err != nil {
		return fmt.Errorf("open session: %w", err)
	}
	return nil
}

// EndSession closes the session of a refresh token that was signed out.
func (s *PostgresStore) EndSession(ctx context.Context, refreshID string) error {
	if err := s.q.EndSession(ctx, refreshID); err != nil {
		return fmt.Errorf("end session: %w", err)
	}
	return nil
}

// SignOutEverywhere stops every token a person holds: the refresh tokens of the devices Maple knows go on the revoked
// list, and any token issued until now is refused.
func SignOutEverywhere(ctx context.Context, tx pgx.Tx, userID int64) error {
	for _, step := range []struct{ what, sql string }{
		{"revoke tokens", `INSERT INTO identity_revoked_tokens (token_id, user_id, expires_at)
			SELECT refresh_id, user_id, expires_at FROM identity_sessions WHERE user_id = $1 AND ended_at IS NULL
			ON CONFLICT (token_id) DO NOTHING`},
		{"end sessions", `UPDATE identity_sessions SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL`},
		{"refuse older tokens", `UPDATE accounts_user SET tokens_from = now() WHERE id = $1`},
	} {
		if _, err := tx.Exec(ctx, step.sql, userID); err != nil {
			return fmt.Errorf("%s: %w", step.what, err)
		}
	}
	return nil
}
