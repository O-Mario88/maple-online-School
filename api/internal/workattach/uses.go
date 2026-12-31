package workattach

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// Use is an assignment that gives learners a library item, and the version of its file the assignment opens now.
type Use struct {
	Work      int64
	Published bool
	Version   int
}

// Uses are the assignments with the item attached that haven't been withdrawn. Work set before items were kept by
// their number names one by its file link; only the item's owner could have done that.
func Uses(ctx context.Context, q db, item string, owner int64) ([]Use, error) {
	named, err := json.Marshal([]map[string]string{{"item": item}})
	if err != nil {
		return nil, fmt.Errorf("name the item: %w", err)
	}
	rows, err := q.Query(ctx, `
		SELECT a.id, a.is_published, library_work_version($1::uuid, a.id, now())
		FROM assessments_assessment a
		WHERE a.withdrawn_at IS NULL AND (a.builder_config -> 'attachments' @> $2::jsonb
			OR (a.created_by_id = $3 AND a.builder_config ->> 'attachments' LIKE '%/library/items/' || $1::text || '/file/%'))
		ORDER BY a.id`, item, string(named), owner)
	if err != nil {
		return nil, fmt.Errorf("list the work with the item: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Use])
	if err != nil {
		return nil, fmt.Errorf("list the work with the item: %w", err)
	}
	return out, nil
}

// NewVersion settles what each piece of work opens once the item has version next. Work that hasn't said yet opened
// was; when the teacher chooses to, it opens next from now on, and learners who have handed in keep the one they had.
func NewVersion(ctx context.Context, tx pgx.Tx, item string, was, next int, uses []Use, open bool) error {
	ids := make([]int64, 0, len(uses))
	for _, u := range uses {
		ids = append(ids, u.Work)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO library_work_versions (item_id, assessment_id, from_at, version)
		SELECT $1::uuid, u, '-infinity', $2 FROM unnest($3::bigint[]) AS u
		WHERE NOT EXISTS (SELECT 1 FROM library_work_versions w WHERE w.item_id = $1::uuid AND w.assessment_id = u)`, item, was, ids); err != nil {
		return fmt.Errorf("keep the version the work opens: %w", err)
	}
	if !open {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO library_work_versions (item_id, assessment_id, from_at, version)
		SELECT $1::uuid, u, now(), $2 FROM unnest($3::bigint[]) AS u`, item, next, ids); err != nil {
		return fmt.Errorf("open the new version in the work: %w", err)
	}
	return nil
}
