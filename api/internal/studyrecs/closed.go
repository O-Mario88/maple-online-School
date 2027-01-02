package studyrecs

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// tellClosed tells the teacher that what they set no longer opens, once until they change it, however many learners
// meet it and however often.
func (s *Store) tellClosed(ctx context.Context, id int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var author int64
		var title, skill, fallback string
		err := tx.QueryRow(ctx, `UPDATE study_recommendations SET closed_told_at = now()
			WHERE id = $1 AND status = 'active' AND closed_told_at IS NULL RETURNING author_id, resource_title, skill, fallback`, id).
			Scan(&author, &title, &skill, &fallback)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // told already
		}
		if err != nil {
			return fmt.Errorf("mark the closed study: %w", err)
		}
		next := "Give them something else to study."
		if fallback != "" {
			next = "They are asked to do what you wrote for when it can't be opened."
		}
		return inbox.Notify(ctx, dbgen.New(tx), author, inbox.Note{Kind: noteKind, Title: "Something you set no longer opens", Link: teacherLink,
			Body: fmt.Sprintf("\u201c%s\u201d, which you set for %s, no longer opens for a learner. %s", title, unended(skill), next)})
	})
}
