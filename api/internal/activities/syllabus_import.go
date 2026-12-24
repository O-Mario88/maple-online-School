package activities

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What ImportMaple did with an activity a syllabus ships.
const (
	ImportAdded   = "added"
	ImportUpdated = "updated"
	ImportKept    = "kept" // learners have started it or an admin archived it, so it stays as it is
)

// ImportMaple writes a Maple activity that ships with a syllabus (docs/curriculum-primary.md): a topic's Activity of
// Integration or a subject's Project Work. It goes through the same checks as one a platform admin writes, is added
// the first time, rewritten while no learner has started it, and kept as it is once one has, so no learner's work is
// ever changed under them, or once an admin has archived it. code finds it again on the next import.
func ImportMaple(ctx context.Context, tx pgx.Tx, code string, in ActivityInput) (int64, string, error) {
	in, err := CheckActivity(in)
	if err != nil {
		return 0, "", err
	}
	q := dbgen.New(tx)
	found, err := q.SyllabusActivity(ctx, pgtype.Text{String: code, Valid: true})
	if err != nil {
		return 0, "", fmt.Errorf("find activity %s: %w", code, err)
	}
	if len(found) == 0 {
		id, err := insertActivity(ctx, q, in, owner{origin: "maple"}, pgtype.Int8{})
		if err != nil {
			return 0, "", err
		}
		if err := q.SetActivitySyllabusCode(ctx, dbgen.SetActivitySyllabusCodeParams{ID: id, Code: pgtype.Text{String: code, Valid: true}}); err != nil {
			return 0, "", fmt.Errorf("mark activity %s: %w", code, err)
		}
		return id, ImportAdded, nil
	}
	id := found[0]
	cur, err := q.LockActivity(ctx, id)
	if err != nil {
		return 0, "", fmt.Errorf("lock activity %s: %w", code, err)
	}
	if cur.Started || cur.Status == "archived" {
		return id, ImportKept, nil
	}
	if err := rewriteActivity(ctx, q, id, cur, in, pgtype.Int8{}); err != nil {
		return 0, "", err
	}
	return id, ImportUpdated, nil
}
