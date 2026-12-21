package usergrowth

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// windows are the ranges the page offers, in days.
var windows = map[string]int{"7d": 7, "30d": 30, "90d": 90}

const defaultWindow = "30d"

// Summary is the figures over the directory: the accounts there are, and how people signed up in the window.
type Summary struct {
	Sample     bool        `json:"sample"`
	Days       int         `json:"days"`
	Registered int64       `json:"registered"`
	Roles      []RoleCount `json:"roles"`
	Signups    Figure      `json:"signups"`
	Verified   Figure      `json:"verified"`
	Paid       Figure      `json:"paid"`
	Flagged    Figure      `json:"flagged"`
	Funnel     []Stage     `json:"funnel"`
	Stops      []Share     `json:"stops"`
	Channels   []Share     `json:"channels"`
}

// RoleCount is how many accounts hold a role.
type RoleCount struct {
	Role  string `json:"role"`
	Count int64  `json:"count"`
}

// Figure is a number and its change from the window before: a percentage for counts, points for rates. Change is
// null when there was nothing to compare with.
type Figure struct {
	Value  float64  `json:"value"`
	Change *float64 `json:"change"`
}

// Stage is one step of the funnel, with who reached it by the role they came for.
type Stage struct {
	Key   string      `json:"key"`
	Count int64       `json:"count"`
	Pct   float64     `json:"pct"`
	Roles []RoleCount `json:"roles"`
}

// Share is a count and its share of the whole it belongs to.
type Share struct {
	Key   string  `json:"key"`
	Count int64   `json:"count"`
	Pct   float64 `json:"pct"`
}

func (h *Handler) summary(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("window")
	if key == "" {
		key = defaultWindow
	}
	days, ok := windows[key]
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_window", "Choose 7, 30 or 90 days.")
		return
	}
	out, err := h.figures(r.Context(), days)
	if err != nil {
		fail(w, "summary", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// span is the window and the one of the same length before it.
type span struct{ before, from, to time.Time }

func (h *Handler) figures(ctx context.Context, days int) (Summary, error) {
	now := h.now()
	s := span{before: now.AddDate(0, 0, -2*days), from: now.AddDate(0, 0, -days), to: now}
	out := Summary{Days: days}
	for _, step := range []func(context.Context, span, *Summary) error{h.accounts, h.trials, h.flags, h.funnel, h.shares} {
		if err := step(ctx, s, &out); err != nil {
			return out, err
		}
	}
	err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM site_content WHERE key = 'sample-data')`).Scan(&out.Sample)
	if err != nil {
		return out, fmt.Errorf("sample marker: %w", err)
	}
	return out, nil
}

func (h *Handler) accounts(ctx context.Context, s span, out *Summary) error {
	rows, err := h.pool.Query(ctx, `SELECT CASE role WHEN 'institution' THEN 'admin' ELSE role END AS r, count(*) FROM accounts_user GROUP BY 1`)
	if err != nil {
		return fmt.Errorf("accounts by role: %w", err)
	}
	counts, err := pgx.CollectRows(rows, scanRole)
	if err != nil {
		return fmt.Errorf("accounts by role: %w", err)
	}
	out.Roles = inOrder(counts, []string{"student", "teacher", "admin", "parent"})
	for _, c := range counts {
		out.Registered += c.Count
	}
	var signups, before, verified, allBefore, verifiedBefore int64
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE date_joined >= $2), count(*) FILTER (WHERE date_joined >= $1 AND date_joined < $2),
			count(*) FILTER (WHERE email_verified), count(*) FILTER (WHERE date_joined < $2),
			count(*) FILTER (WHERE date_joined < $2 AND email_verified AND COALESCE(email_verified_at, date_joined) < $2)
		FROM accounts_user`, s.before, s.from).Scan(&signups, &before, &verified, &allBefore, &verifiedBefore); err != nil {
		return fmt.Errorf("sign-ups: %w", err)
	}
	out.Signups = counted(signups, before)
	out.Verified = rated(verified, out.Registered, verifiedBefore, allBefore)
	return nil
}

func scanRole(row pgx.CollectableRow) (RoleCount, error) {
	var c RoleCount
	return c, row.Scan(&c.Role, &c.Count)
}

// inOrder lists the roles the page shows, in its order, with 0 for a role nobody holds.
func inOrder(counts []RoleCount, roles []string) []RoleCount {
	by := map[string]int64{}
	for _, c := range counts {
		by[c.Role] = c.Count
	}
	out := make([]RoleCount, len(roles))
	for i, r := range roles {
		out[i] = RoleCount{Role: r, Count: by[r]}
	}
	return out
}

// trials is the share of the free months ending in the window that turned into a paid plan before they ended. Up to
// the last day of the history Maple brought forward, the history is what counts; after it, the records are.
func (h *Handler) trials(ctx context.Context, s span, out *Summary) error {
	var ended, paid, endedBefore, paidBefore int64
	if err := h.pool.QueryRow(ctx, `WITH t AS (
			SELECT (COALESCE(s.trial_start, u.date_joined::date) + interval '1 month')::date AS ends,
			       s.plan_id IS NOT NULL AND s.started_on <= (s.trial_start + interval '1 month')::date AS paid, 1::bigint AS n
			FROM accounts_user u LEFT JOIN access_subscriptions s ON s.user_id = u.id
			WHERE (COALESCE(s.trial_start, u.date_joined::date) + interval '1 month')::date
			        > COALESCE((SELECT max(day) FROM growth_history WHERE measure = 'trial'), '-infinity'::date)
			  AND u.role IN ('student', 'teacher') AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.status = 'active')
			UNION ALL SELECT day, item = 'paid', amount FROM growth_history WHERE measure = 'trial')
		SELECT COALESCE(sum(n) FILTER (WHERE ends > $2::date), 0)::bigint, COALESCE(sum(n) FILTER (WHERE ends > $2::date AND paid), 0)::bigint,
		       COALESCE(sum(n) FILTER (WHERE ends <= $2::date), 0)::bigint, COALESCE(sum(n) FILTER (WHERE ends <= $2::date AND paid), 0)::bigint
		FROM t WHERE ends > $1::date AND ends <= $3::date`, s.before, s.from, s.to).Scan(&ended, &paid, &endedBefore, &paidBefore); err != nil {
		return fmt.Errorf("trials: %w", err)
	}
	out.Paid = rated(paid, ended, paidBefore, endedBefore)
	return nil
}

func (h *Handler) flags(ctx context.Context, s span, out *Summary) error {
	var now, before int64
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE resolved_at IS NULL),
			count(*) FILTER (WHERE raised_at < $1 AND (resolved_at IS NULL OR resolved_at >= $1)) FROM account_flags`, s.from).Scan(&now, &before); err != nil {
		return fmt.Errorf("flags: %w", err)
	}
	out.Flagged = counted(now, before)
	return nil
}

func (h *Handler) funnel(ctx context.Context, s span, out *Summary) error {
	rows, err := h.pool.Query(ctx, `SELECT role, count(*), count(started_at), count(completed_at), count(activated_at)
		FROM signup_journeys WHERE visited_at >= $1 GROUP BY role ORDER BY role`, s.from)
	if err != nil {
		return fmt.Errorf("funnel: %w", err)
	}
	stages := []Stage{{Key: "visited"}, {Key: "started"}, {Key: "completed"}, {Key: "activated"}}
	defer rows.Close()
	for rows.Next() {
		var role string
		n := make([]int64, len(stages))
		if err := rows.Scan(&role, &n[0], &n[1], &n[2], &n[3]); err != nil {
			return fmt.Errorf("funnel: %w", err)
		}
		for i := range stages {
			stages[i].Count += n[i]
			stages[i].Roles = append(stages[i].Roles, RoleCount{Role: role, Count: n[i]})
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("funnel: %w", err)
	}
	for i := range stages {
		stages[i].Pct = percent(stages[i].Count, stages[0].Count)
		if stages[i].Roles == nil {
			stages[i].Roles = []RoleCount{}
		}
	}
	out.Funnel = stages
	return nil
}

// shares are where people stopped for over half an hour, of those who began, and how those who finished had come.
func (h *Handler) shares(ctx context.Context, s span, out *Summary) error {
	stops, err := h.tally(ctx, `SELECT k, count(*) FROM (
			SELECT unnest(stops) AS k FROM signup_journeys WHERE visited_at >= $1
			UNION ALL SELECT step FROM signup_journeys WHERE visited_at >= $1 AND step <> '' AND activated_at IS NULL
				AND step_at < now() - interval '30 minutes' AND NOT step = ANY(stops)) x GROUP BY k`, s.from)
	if err != nil {
		return fmt.Errorf("drop-offs: %w", err)
	}
	out.Stops = shared(stops, []string{"email_verification", "class_choice", "claim_code", "guardian_consent"}, out.Funnel[1].Count)
	channels, err := h.tally(ctx, `SELECT source, count(*) FROM signup_journeys WHERE visited_at >= $1 AND completed_at IS NOT NULL GROUP BY source`, s.from)
	if err != nil {
		return fmt.Errorf("channels: %w", err)
	}
	out.Channels = shared(channels, journeySources, out.Funnel[2].Count)
	return nil
}

func (h *Handler) tally(ctx context.Context, query string, args ...any) ([]RoleCount, error) {
	rows, err := h.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRole)
}

func shared(counts []RoleCount, keys []string, whole int64) []Share {
	out := make([]Share, len(keys))
	for i, c := range inOrder(counts, keys) {
		out[i] = Share{Key: c.Role, Count: c.Count, Pct: percent(c.Count, whole)}
	}
	return out
}

func counted(now, before int64) Figure {
	f := Figure{Value: float64(now)}
	if before > 0 {
		c := tenth(float64(now-before) / float64(before) * 100)
		f.Change = &c
	}
	return f
}

// rated is a rate in whole percent and its change in points, both as rounded, so the page's figures add up.
func rated(part, whole, partBefore, wholeBefore int64) Figure {
	f := Figure{Value: math.Round(ratio(part, whole) * 100)}
	if wholeBefore > 0 {
		c := f.Value - math.Round(ratio(partBefore, wholeBefore)*100)
		f.Change = &c
	}
	return f
}

func percent(part, whole int64) float64 { return tenth(ratio(part, whole) * 100) }

func ratio(part, whole int64) float64 {
	if whole == 0 {
		return 0
	}
	return float64(part) / float64(whole)
}

func tenth(v float64) float64 { return math.Round(v*10) / 10 }
