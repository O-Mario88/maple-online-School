package squadchat

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What opens a case in a squad's moderation queue.
const (
	CaseReport = "report"
	CaseLink   = "link"
	CaseFile   = "file"
	CaseStaff  = "staff"
)

// OpenCase is the squad's open case about a message (nil for the squad itself), made when there is none. The caller
// holds the squad's row.
func OpenCase(ctx context.Context, tx pgx.Tx, squad int64, message *int64, kind string) (int64, error) {
	var id int64
	if err := tx.QueryRow(ctx, `
		WITH open AS (
		  SELECT id FROM study_squad_cases WHERE squad_id = $1 AND message_id IS NOT DISTINCT FROM $2 AND decided_at IS NULL
		), made AS (
		  INSERT INTO study_squad_cases (squad_id, message_id, kind) SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM open) RETURNING id
		)
		SELECT id FROM open UNION ALL SELECT id FROM made`, squad, message, kind).Scan(&id); err != nil {
		return 0, fmt.Errorf("open a case: %w", err)
	}
	return id, nil
}

// TellModerators sends a notice to the squad's class teacher and co-moderator, and returns how many were told.
func TellModerators(ctx context.Context, tx pgx.Tx, squad int64, title, body string) (int, error) {
	rows, err := tx.Query(ctx, `
		SELECT c.teacher_id FROM study_squads s JOIN classes_class c ON c.id = s.class_id WHERE s.id = $1
		UNION
		SELECT m.user_id FROM study_squads s JOIN classes_class c ON c.id = s.class_id
		  JOIN institutions_institutionmembership m ON m.user_id = s.co_moderator_id AND m.institution_id = c.institution_id AND m.status = 'active'
		 WHERE s.id = $1`, squad)
	if err != nil {
		return 0, fmt.Errorf("find the squad's moderators: %w", err)
	}
	people, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return 0, fmt.Errorf("find the squad's moderators: %w", err)
	}
	for _, person := range people {
		if err := inbox.Notify(ctx, dbgen.New(tx), person, inbox.Note{Kind: "squad_report", Title: title, Body: body, Link: "/teach/squads?tab=moderation"}); err != nil {
			return 0, err
		}
	}
	return len(people), nil
}

// HoldLink keeps a message with a link from the squad until a moderator has looked at it, and tells them. The
// notice carries neither the message nor who wrote it.
func HoldLink(ctx context.Context, tx pgx.Tx, squad, message int64) error {
	return hold(ctx, tx, squad, message, CaseLink, "A link waits for you in a study squad")
}

func hold(ctx context.Context, tx pgx.Tx, squad, message int64, kind, title string) error {
	if _, err := tx.Exec(ctx, `UPDATE study_squad_messages SET held_at = now() WHERE id = $1`, message); err != nil {
		return fmt.Errorf("hold the message: %w", err)
	}
	if _, err := OpenCase(ctx, tx, squad, &message, kind); err != nil {
		return err
	}
	_, err := TellModerators(ctx, tx, squad, title, "Keep it or remove it: the squad sees it once you have looked.")
	return err
}
