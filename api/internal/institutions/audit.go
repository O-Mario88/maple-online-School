package institutions

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// The School Roster Manager's shared helpers. School admin › Settings is schoolperm's (docs/school-settings), so the
// second settings endpoint this package once served is gone.

// SettingsMe is the signed-in leader the Roster Manager's header names.
type SettingsMe struct {
	Name          string `json:"name"`
	Role          string `json:"role"`
	Avatar        string `json:"avatar"`
	Initial       string `json:"initial"`
	Notifications int    `json:"notifications"`
}

func schoolAssetPath(key string) string {
	if key == "" {
		return ""
	}
	if strings.HasPrefix(key, "/") || strings.HasPrefix(key, "http://") || strings.HasPrefix(key, "https://") {
		return key
	}
	return "/api/v1/site/assets/" + strings.TrimPrefix(key, "/")
}

func clientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		return strings.TrimSpace(strings.Split(fwd, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	if r.RemoteAddr != "" {
		return r.RemoteAddr
	}
	return "127.0.0.1"
}

func shortActorName(full string) string {
	parts := strings.Fields(strings.TrimSpace(full))
	if len(parts) == 0 {
		return "Admin"
	}
	if len(parts) == 1 {
		return parts[0]
	}
	return parts[0] + " " + parts[1][:1] + "."
}

func (s *PostgresStore) resolveAdminInstitution(ctx context.Context, user identity.User) (int64, error) {
	leaders, err := s.LeaderSchools(ctx, user.ID)
	if err != nil {
		return 0, err
	}
	if len(leaders) > 0 {
		return leaders[0], nil
	}
	return 0, ErrForbidden
}

var ErrForbidden = errors.New("forbidden")

func (s *PostgresStore) appendAudit(ctx context.Context, instID int64, actor, action, detail, ip string) {
	whenLbl := time.Now().Format("Jan 2, 3:04 PM")
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO school_audit_log (institution_id, when_label, actor_name, action, detail, ip_address)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		instID, whenLbl, shortActorName(actor), action, detail, ip,
	)
}
