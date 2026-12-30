package usergrowth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	actSuspend     = "suspend"
	actReactivate  = "reactivate"
	actReset       = "reset-password"
	actSignOut     = "sign-out"
	actResend      = "resend-verification"
	actVerify      = "verify-email"
	actFounder     = "verify-founder"
	actFlag        = "flag"
	actReview      = "review"
	actMakeAdmin   = "make-admin"
	actRemoveAdmin = "remove-admin"
	actApproveRole = "approve-role"
	actDeclineRole = "decline-role"

	minReason = 5
	maxReason = 200

	// roleAfterAdmin is what a former admin becomes when Maple doesn't know what they were before: the role with
	// the least access.
	roleAfterAdmin = "parent"
)

// action is one thing an admin does to an account: what the log calls it, what the account's own trail calls it, and
// the change. after runs once the change is saved.
type action struct {
	audit, trail string
	run          func(ctx context.Context, tx pgx.Tx, c change) error
	after        func(h *Handler, ctx context.Context, user int64) error
}

// change is the account being changed, by whom and why.
type change struct {
	user, by int64
	reason   string
}

var actions = map[string]action{
	actSuspend:    {audit: "Suspended account", trail: "Account suspended", run: suspend},
	actReactivate: {audit: "Reactivated account", trail: "Account reactivated", run: reactivate},
	actReset: {audit: "Reset password", trail: "Password reset by Maple", run: resetPassword,
		after: func(h *Handler, ctx context.Context, user int64) error { return h.mail.SendReset(ctx, user) }},
	actSignOut: {audit: "Signed out all devices", trail: "Signed out everywhere", run: signOutAll},
	actResend: {audit: "Resent verification email", trail: "Verification email sent again", run: func(context.Context, pgx.Tx, change) error { return nil },
		after: func(h *Handler, ctx context.Context, user int64) error { return h.mail.SendActivation(ctx, user) }},
	actVerify: {audit: "Verified email by hand", trail: "Email verified by Maple", run: verifyEmail},
	actFounder: {audit: "Verified a school founder", trail: "Verified as a school founder", run: verifyFounder,
		after: func(h *Handler, ctx context.Context, user int64) error { return h.mail.SendFounderVerified(ctx, user) }},
	actFlag:        {audit: "Flagged account", trail: "Flagged for review", run: flag},
	actReview:      {audit: "Reviewed flagged account", trail: "Review finished", run: review},
	actMakeAdmin:   {audit: "Asked to make an admin", trail: "Admin access asked for", run: askRole(true)},
	actRemoveAdmin: {audit: "Asked to remove an admin", trail: "Removing admin access asked for", run: askRole(false)},
	actApproveRole: {audit: "Approved admin role change", trail: "Admin access changed", run: approveRole},
	actDeclineRole: {audit: "Declined admin role change", trail: "Admin access left as it was", run: declineRole},
}

// act does one action to an account, with its reason, in the account's trail and the platform's log together.
func (h *Handler) act(w http.ResponseWriter, r *http.Request) {
	id, err := userID(r)
	if err != nil {
		fail(w, "act", err)
		return
	}
	name := chi.URLParam(r, "action")
	todo, ok := actions[name]
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	reason, err := readReason(r)
	if err != nil {
		fail(w, name, err)
		return
	}
	by := identity.UserFrom(r.Context()).ID
	err = h.inTx(r.Context(), func(tx pgx.Tx) error {
		if err := lockAccount(r.Context(), tx, id); err != nil {
			return err
		}
		now, err := h.load(r.Context(), tx, id, by)
		if err != nil {
			return err
		}
		if !slices.Contains(now.Actions, name) {
			return refused{http.StatusConflict, "not_possible", "That can't be done to this account now. Refresh and look again."}
		}
		if err := todo.run(r.Context(), tx, change{user: id, by: by, reason: reason}); err != nil {
			return err
		}
		if err := addEvent(r.Context(), tx, id, todo.trail, reason); err != nil {
			return err
		}
		_, err = command.RecordAudit(tx, r, "User", todo.audit, accountOf(id)+": "+reason)
		return err
	})
	if err != nil {
		fail(w, name, err)
		return
	}
	if todo.after != nil {
		if err := todo.after(h, r.Context(), id); err != nil {
			slog.Error("usergrowth: "+name+" email", "err", err)
			httpx.WriteError(w, http.StatusBadGateway, "email_failed", "The change is saved, but the email couldn't be sent. Try again in a moment.")
			return
		}
	}
	out, err := h.load(r.Context(), h.pool, id, by)
	if err != nil {
		fail(w, name, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func readReason(r *http.Request) (string, error) {
	var body struct {
		Reason string `json:"reason"`
	}
	if httpx.DecodeJSON(r, &body) != nil {
		return "", refused{http.StatusBadRequest, "invalid", "Send the reason as JSON."}
	}
	reason := strings.TrimSpace(body.Reason)
	switch n := len([]rune(reason)); {
	case n < minReason:
		return "", refused{http.StatusBadRequest, "reason_needed", "Say why, in a few words."}
	case n > maxReason:
		return "", refused{http.StatusBadRequest, "reason_too_long", "Keep the reason under 200 characters."}
	}
	return reason, nil
}

// lockAccount holds the account so two admins acting at once take turns.
func lockAccount(ctx context.Context, tx pgx.Tx, id int64) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('account:' || $1::bigint::text, 0))`, id); err != nil {
		return fmt.Errorf("lock account %d: %w", id, err)
	}
	return nil
}

func addEvent(ctx context.Context, tx pgx.Tx, user int64, action, detail string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO account_events (user_id, action, detail) VALUES ($1, $2, $3)`, user, action, detail); err != nil {
		return fmt.Errorf("event for %d: %w", user, err)
	}
	return nil
}

// exec runs one statement that must change exactly the account it is about.
func exec(ctx context.Context, tx pgx.Tx, what, query string, args ...any) error {
	tag, err := tx.Exec(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	if tag.RowsAffected() != 1 {
		return fmt.Errorf("%s: %d rows", what, tag.RowsAffected())
	}
	return nil
}

func suspend(ctx context.Context, tx pgx.Tx, c change) error {
	if err := exec(ctx, tx, "suspend", `UPDATE accounts_user SET is_active = false, suspended_at = now(), suspended_by = $2, suspend_reason = $3
		WHERE id = $1`, c.user, c.by, c.reason); err != nil {
		return err
	}
	return signOutAll(ctx, tx, c)
}

func reactivate(ctx context.Context, tx pgx.Tx, c change) error {
	return exec(ctx, tx, "reactivate", `UPDATE accounts_user SET is_active = true, suspended_at = NULL, suspended_by = NULL, suspend_reason = ''
		WHERE id = $1`, c.user)
}

// signOutAll stops every token the person holds: the refresh tokens of the devices Maple knows go on the revoked
// list, and any token issued until now is refused.
func signOutAll(ctx context.Context, tx pgx.Tx, c change) error {
	if _, err := tx.Exec(ctx, `INSERT INTO identity_revoked_tokens (token_id, user_id, expires_at)
		SELECT refresh_id, user_id, expires_at FROM identity_sessions WHERE user_id = $1 AND ended_at IS NULL
		ON CONFLICT (token_id) DO NOTHING`, c.user); err != nil {
		return fmt.Errorf("revoke tokens: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE identity_sessions SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL`, c.user); err != nil {
		return fmt.Errorf("end sessions: %w", err)
	}
	return exec(ctx, tx, "sign out", `UPDATE accounts_user SET tokens_from = now() WHERE id = $1`, c.user)
}

// resetPassword takes the old password away, and a learner's badge PIN with it, so only the emailed link opens the
// account again.
func resetPassword(ctx context.Context, tx pgx.Tx, c change) error {
	if err := exec(ctx, tx, "clear password", `UPDATE accounts_user SET password = '!' || md5(random()::text || clock_timestamp()::text)
		WHERE id = $1`, c.user); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE learner_badges SET revoked_at = now() WHERE learner_id = $1 AND revoked_at IS NULL`, c.user); err != nil {
		return fmt.Errorf("revoke badges: %w", err)
	}
	return signOutAll(ctx, tx, c)
}

func verifyEmail(ctx context.Context, tx pgx.Tx, c change) error {
	return exec(ctx, tx, "verify email", `UPDATE accounts_user SET email_verified = true, email_verified_at = now() WHERE id = $1`, c.user)
}

// verifyFounder marks a school account checked by Maple, so they can create their school, and checks with them every
// school they lead that Maple has not checked yet, so it can invite its staff. The founder is told in their inbox what
// changed, and by email once it is saved.
func verifyFounder(ctx context.Context, tx pgx.Tx, c change) error {
	var newly bool
	if err := tx.QueryRow(ctx, `UPDATE accounts_user u SET verified_at = COALESCE(u.verified_at, now()),
			verified_by = CASE WHEN u.verified_at IS NULL THEN $2 ELSE u.verified_by END
		FROM (SELECT verified_at IS NULL AS was FROM accounts_user WHERE id = $1) old
		WHERE u.id = $1 AND u.role = 'institution' RETURNING old.was`, c.user, c.by).Scan(&newly); err != nil {
		return fmt.Errorf("verify founder: %w", err)
	}
	if newly {
		if err := notify(ctx, tx, c.user, "account_verified", "Maple has verified your account",
			"You can now set up your school.", "/admin/onboarding"); err != nil {
			return err
		}
	}
	rows, err := tx.Query(ctx, `UPDATE institutions_institution i SET verified_at = now(), verified_by = $2
		WHERE i.verified_at IS NULL AND i.id IN (SELECT m.institution_id FROM institutions_institutionmembership m
			WHERE m.user_id = $1 AND m.status = 'active' AND m.role = ANY($3))
		RETURNING i.name`, c.user, c.by, roles.Leaders)
	if err != nil {
		return fmt.Errorf("verify founder's schools: %w", err)
	}
	schools, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("verify founder's schools: %w", err)
	}
	for _, name := range schools {
		if err := notify(ctx, tx, c.user, "school_verified", "Maple has verified "+name,
			"Your school can now invite its staff.", "/admin/settings"); err != nil {
			return err
		}
	}
	return nil
}

func notify(ctx context.Context, tx pgx.Tx, user int64, kind, title, body, link string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link) VALUES ($1, $2, $3, $4, $5)`,
		user, kind, title, body, link); err != nil {
		return fmt.Errorf("tell %d %s: %w", user, kind, err)
	}
	return nil
}

func flag(ctx context.Context, tx pgx.Tx, c change) error {
	return exec(ctx, tx, "flag", `INSERT INTO account_flags (user_id, reason, raised_by) VALUES ($1, $2, $3)`, c.user, c.reason, c.by)
}

func review(ctx context.Context, tx pgx.Tx, c change) error {
	return exec(ctx, tx, "review", `UPDATE account_flags SET resolved_at = now(), resolved_by = $2, outcome = $3
		WHERE user_id = $1 AND resolved_at IS NULL`, c.user, c.by, c.reason)
}

// askRole asks for a change of admin role and tells the other admins, one of whom decides.
func askRole(makeAdmin bool) func(context.Context, pgx.Tx, change) error {
	return func(ctx context.Context, tx pgx.Tx, c change) error {
		if !makeAdmin {
			if err := keepOneAdmin(ctx, tx, c.user); err != nil {
				return err
			}
		}
		if err := exec(ctx, tx, "ask for role", `INSERT INTO admin_role_requests (user_id, make_admin, role_before, reason, requested_by)
			SELECT id, $2, role, $3, $4 FROM accounts_user WHERE id = $1`, c.user, makeAdmin, c.reason, c.by); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link)
			SELECT id, 'admin_role', $3, $4, '/command/growth?user=' || $1::bigint FROM accounts_user
			WHERE role = 'admin' AND is_active AND id NOT IN ($1, $2)`,
			c.user, c.by, "An admin role change needs your decision", c.reason); err != nil {
			return fmt.Errorf("tell the admins: %w", err)
		}
		return nil
	}
}

// keepOneAdmin refuses to remove the last admin. The lock makes two removals at once take turns.
func keepOneAdmin(ctx context.Context, tx pgx.Tx, leaving int64) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('maple-admins', 0))`); err != nil {
		return fmt.Errorf("lock admins: %w", err)
	}
	var left int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM accounts_user WHERE role = 'admin' AND is_active AND id <> $1`, leaving).Scan(&left); err != nil {
		return fmt.Errorf("count admins: %w", err)
	}
	if left == 0 {
		return refused{http.StatusConflict, "last_admin", "This is Maple's last admin. Make someone else an admin first."}
	}
	return nil
}

func approveRole(ctx context.Context, tx pgx.Tx, c change) error {
	var makeAdmin bool
	var before string
	err := tx.QueryRow(ctx, `UPDATE admin_role_requests SET decided_by = $2, decided_at = now(), approved = true
		WHERE user_id = $1 AND decided_at IS NULL AND requested_by <> $2 RETURNING make_admin, role_before`, c.user, c.by).Scan(&makeAdmin, &before)
	if errors.Is(err, pgx.ErrNoRows) {
		return refused{http.StatusConflict, "second_admin", "Another admin has to approve this."}
	}
	if err != nil {
		return fmt.Errorf("approve role: %w", err)
	}
	if makeAdmin {
		return exec(ctx, tx, "make admin", `UPDATE accounts_user SET role = 'admin', is_staff = true WHERE id = $1`, c.user)
	}
	if err := keepOneAdmin(ctx, tx, c.user); err != nil {
		return err
	}
	if err := exec(ctx, tx, "remove admin", `UPDATE accounts_user SET is_staff = false, role = COALESCE((SELECT a.role_before FROM admin_role_requests a
			WHERE a.user_id = $1 AND a.make_admin AND a.approved AND a.role_before <> 'admin' ORDER BY a.decided_at DESC LIMIT 1), $2)
		WHERE id = $1`, c.user, roleAfterAdmin); err != nil {
		return err
	}
	return signOutAll(ctx, tx, c)
}

func declineRole(ctx context.Context, tx pgx.Tx, c change) error {
	return exec(ctx, tx, "decline role", `UPDATE admin_role_requests SET decided_by = $2, decided_at = now(), approved = false
		WHERE user_id = $1 AND decided_at IS NULL`, c.user, c.by)
}
