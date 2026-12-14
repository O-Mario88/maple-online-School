package schoolperm

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Guard checks each school's switches on the requests they cover, and logs the changes those requests make.
type Guard struct{ pool *pgxpool.Pool }

// NewGuard makes the guard.
func NewGuard(pool *pgxpool.Pool) *Guard { return &Guard{pool: pool} }

// After signs the person in with requireUser and then applies the guard. Modules take the result wherever they
// took requireUser, so every signed-in route passes the guard; routes no switch covers pass untouched.
func (g *Guard) After(requireUser func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler { return requireUser(g.Middleware(next)) }
}

// Middleware refuses a request whose permission the person's school switched off for every position they hold
// that reaches it, and logs the change once a covered change goes through. It must run after sign-in.
func (g *Guard) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m, ok := match(r.Method, r.URL.Path, r.URL.RawQuery)
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		ctx := r.Context()
		user := identity.UserFrom(ctx).ID
		schools, err := g.schools(ctx, m, user)
		if err != nil {
			slog.Error("school permissions: find school", "err", err)
			httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
			return
		}
		reached := make([]int64, 0, len(schools))
		for _, school := range schools {
			s, err := standingAt(ctx, g.pool, school, user, m.permission.Key)
			if err != nil {
				slog.Error("school permissions: standing", "err", err)
				httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
				return
			}
			if refused(m.permission, s.held, s.off) {
				httpx.WriteError(w, http.StatusForbidden, "switched_off", "Your school has turned off “"+m.permission.Label+"” for your position.")
				return
			}
			if reaches(m.permission, s.held) {
				reached = append(reached, school)
			}
		}
		// Log a change at the school it was made in; when the request doesn't say which and the person works at
		// several, the module's own record is the trace.
		if m.action == "" || len(reached) != 1 {
			next.ServeHTTP(w, r)
			return
		}
		var invite inviteBody
		if m.lookup == "invite" {
			invite = readInvite(r)
		}
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		// A repeat of an earlier request is answered from its stored copy and changes nothing.
		if rec.status < 200 || rec.status >= 300 || rec.Header().Get(idempotency.ReplayedHeader) != "" {
			return
		}
		e := Entry{School: reached[0], User: user, Kind: m.kind, Action: m.action, Detail: g.detail(ctx, m, invite), IP: clientIP(r)}
		if err := Record(context.WithoutCancel(ctx), g.pool, e); err != nil {
			slog.Error("school permissions: log activity", "school", e.School, "err", err)
		}
	})
}

// schools answers where the request acts: the school it names or its record's school; failing those, every school
// where the person works, so a list across schools is refused when any of them switched it off.
func (g *Guard) schools(ctx context.Context, m matched, user int64) ([]int64, error) {
	if m.school > 0 {
		return []int64{m.school}, nil
	}
	if m.lookup != "" && m.id > 0 {
		school, err := schoolOf(ctx, g.pool, m.lookup, m.id)
		if err != nil || school == 0 {
			return nil, err
		}
		return []int64{school}, nil
	}
	return workplaces(ctx, g.pool, user)
}

// reaches reports whether any position the person holds reaches the permission, i.e. the change is theirs to log.
func reaches(p Permission, held []string) bool {
	for _, pos := range held {
		if p.Locked(pos) == "" {
			return true
		}
	}
	return false
}

// maxInviteBody caps how much of an invitation the guard reads to describe it; the module reads the rest itself.
const maxInviteBody = 64 << 10

type inviteBody struct {
	Emails []string `json:"emails"`
	Role   string   `json:"role"`
}

// readInvite reads who an invitation is for and puts the body back for the module.
func readInvite(r *http.Request) inviteBody {
	var in inviteBody
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxInviteBody))
	if err != nil {
		return in
	}
	r.Body = io.NopCloser(io.MultiReader(bytes.NewReader(raw), r.Body))
	_ = json.Unmarshal(raw, &in) // A body the module refuses is never logged.
	return in
}

// detail says what a change touched: the person and the access they now have, or who was invited to what.
func (g *Guard) detail(ctx context.Context, m matched, invite inviteBody) string {
	switch {
	case m.lookup == "invite":
		emails := make([]string, 0, len(invite.Emails))
		for _, e := range invite.Emails {
			emails = append(emails, strings.ToLower(strings.TrimSpace(e)))
		}
		return positionName(invite.Role) + ": " + strings.Join(emails, ", ")
	case m.lookup == "membership" && m.id > 0:
		var name, role, status string
		err := g.pool.QueryRow(ctx, `
			SELECT COALESCE(NULLIF(u.full_name, ''), u.email), m.role, m.status
			FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id WHERE m.id = $1`, m.id).Scan(&name, &role, &status)
		if err == nil {
			return name + ": " + positionName(role) + ", " + status
		}
		slog.Error("school permissions: describe membership", "membership", m.id, "err", err)
	}
	if m.id > 0 {
		return "#" + strconv.FormatInt(m.id, 10)
	}
	return ""
}

// positionName is a position's name, or the role as stored when it isn't a staff position.
func positionName(key string) string {
	if p, ok := PositionOf(key); ok {
		return p.Name
	}
	return key
}

func clientIP(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// statusRecorder notes the status a handler answered with.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

// Unwrap lets http.ResponseController reach the writer underneath (flushes, deadlines).
func (s *statusRecorder) Unwrap() http.ResponseWriter { return s.ResponseWriter }
