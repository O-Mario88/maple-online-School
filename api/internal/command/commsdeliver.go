package command

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// inboxLink is where a Maple announcement or broadcast notice opens: the inbox itself, which shows its text.
const inboxLink = "/inbox"

// audienceRoles maps the audiences Command offers to the account roles in them. "All Users" is everyone who
// uses Maple, not Maple's own staff.
var audienceRoles = map[string][]string{
	"All Users":             {"student", "parent", "teacher", "institution"},
	"Students":              {"student"},
	"Parents":               {"parent"},
	"Teachers":              {"teacher"},
	"School Administrators": {"institution"},
}

// deliverToAudience puts one inbox notice in the inbox of every active, unsuspended person in the audience and
// answers how many it delivered. A parent who switched announcements off in Settings is left out. An audience Command
// does not offer delivers to nobody. Each account is held while its notice is written, so one removed at the same
// moment is skipped and the rest still hear.
func deliverToAudience(ctx context.Context, tx pgx.Tx, audience, kind, title, body string) (int64, error) {
	roles, ok := audienceRoles[audience]
	if !ok {
		return 0, nil
	}
	tag, err := tx.Exec(ctx, `
		INSERT INTO inbox_notifications (user_id, kind, title, body, link)
		SELECT id, $1::text, $2, $3, $4
		  FROM accounts_user
		 WHERE is_active AND suspended_at IS NULL AND role = ANY($5) AND (role <> 'parent' OR parent_takes(id, $1::text))
		   FOR KEY SHARE`,
		kind, title, body, inboxLink, roles)
	if err != nil {
		return 0, fmt.Errorf("deliver %s to %s: %w", kind, audience, err)
	}
	return tag.RowsAffected(), nil
}
