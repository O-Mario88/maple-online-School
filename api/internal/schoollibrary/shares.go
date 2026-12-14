package schoollibrary

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// shareIn sets who in one audience a resource is shared with: on or off for every teacher, or the departments,
// teachers or classes chosen (an empty list takes the resource back from that audience).
type shareIn struct {
	Audience string  `json:"audience"`
	On       *bool   `json:"on"`
	Targets  []int64 `json:"targets"`
}

// audienceTargets checks, for each audience that names its targets, that they are the school's own.
var audienceTargets = map[string]struct {
	count, refusal string
}{
	"department": {`SELECT count(*) FROM teacher_library_folders WHERE id = ANY($1) AND institution_id = $2
		AND section = 'department' AND parent_id IS NULL`, "Choose your school's departments."},
	"teachers": {`SELECT count(DISTINCT user_id) FROM institutions_institutionmembership WHERE user_id = ANY($1)
		AND institution_id = $2 AND status = 'active' AND role = ANY($3)`, "Choose teachers at your school."},
	"classes": {`SELECT count(*) FROM classes_class WHERE id = ANY($1) AND institution_id = $2`, "Choose your school's classes."},
	"parents": {`SELECT count(*) FROM classes_class WHERE id = ANY($1) AND institution_id = $2`, "Choose the classes whose parents see it."},
}

func (h *Handler) share(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	if err == nil {
		err = h.held(ctx, v, id)
	}
	var in shareIn
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send who to share the resource with.")
	}
	var targets []int64
	if err == nil {
		targets, err = h.targets(ctx, v, in)
	}
	if err == nil {
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return reshare(ctx, tx, v, id, in.Audience, targets) })
	}
	var res Resource
	if err == nil {
		res, err = h.resource(ctx, v.school, id)
	}
	if err != nil {
		answer(w, "share", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

// targets are who the resource reaches in the audience after the change: 0 alone for every teacher.
func (h *Handler) targets(ctx context.Context, v viewer, in shareIn) ([]int64, error) {
	if in.Audience == "all_teachers" {
		if in.On == nil {
			return nil, invalid("Say whether every teacher sees it.")
		}
		if *in.On {
			return []int64{0}, nil
		}
		return []int64{}, nil
	}
	check, ok := audienceTargets[in.Audience]
	if !ok {
		return nil, invalid("Share with all teachers, a department, chosen teachers, classes or parents.")
	}
	targets := slices.Compact(slices.Sorted(slices.Values(in.Targets)))
	if len(targets) == 0 {
		return []int64{}, nil
	}
	args := []any{targets, v.school}
	if in.Audience == "teachers" {
		args = append(args, roles.Staff)
	}
	var n int
	if err := h.pool.QueryRow(ctx, check.count, args...).Scan(&n); err != nil {
		return nil, fmt.Errorf("check %s: %w", in.Audience, err)
	}
	if n != len(targets) {
		return nil, invalid(check.refusal)
	}
	return targets, nil
}

// reshare records the audience's targets and makes them reach the people: a department through its folder in the
// teacher library, a teacher through a Resource Library share, and classes through the library's class visibility,
// which their learners and their learners' parents see.
func reshare(ctx context.Context, tx pgx.Tx, v viewer, id, audience string, targets []int64) error {
	rows, err := tx.Query(ctx, `DELETE FROM school_library_shares WHERE item_id = $1::uuid AND audience = $2 AND NOT (target_id = ANY($3))
		RETURNING target_id`, id, audience, targets)
	if err != nil {
		return fmt.Errorf("unshare: %w", err)
	}
	gone, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("unshare: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_library_shares (item_id, audience, target_id, shared_by)
		SELECT $1::uuid, $2, t, $4 FROM unnest($3::bigint[]) t ON CONFLICT DO NOTHING`, id, audience, targets, v.id); err != nil {
		return fmt.Errorf("share: %w", err)
	}
	switch audience {
	case "department":
		return reach(ctx, tx, `DELETE FROM teacher_library_folder_items WHERE item_id = $1::uuid AND folder_id = ANY($2)`,
			`INSERT INTO teacher_library_folder_items (folder_id, item_id) SELECT t, $1::uuid FROM unnest($2::bigint[]) t ON CONFLICT DO NOTHING`,
			id, gone, targets)
	case "teachers":
		return reach(ctx, tx, `DELETE FROM teacher_library_item_shares WHERE item_id = $1::uuid AND user_id = ANY($2)`,
			`INSERT INTO teacher_library_item_shares (item_id, user_id, shared_by) SELECT $1::uuid, t, $3 FROM unnest($2::bigint[]) t
				ON CONFLICT DO NOTHING`, id, gone, targets, v.id)
	case "classes", "parents":
		return classVisibility(ctx, tx, id)
	}
	return nil
}

// reach takes the resource from the targets no longer chosen and gives it to the chosen ones; add takes the resource,
// the targets and then extra.
func reach(ctx context.Context, tx pgx.Tx, remove, add, id string, gone, targets []int64, extra ...any) error {
	if _, err := tx.Exec(ctx, remove, id, gone); err != nil {
		return fmt.Errorf("take back: %w", err)
	}
	if _, err := tx.Exec(ctx, add, append([]any{id, targets}, extra...)...); err != nil {
		return fmt.Errorf("reach: %w", err)
	}
	return nil
}

// classVisibility makes the resource visible to exactly the classes it is shared with (for their learners or their
// parents) and the classes at its level in the schools that took it, and private again when there are none.
func classVisibility(ctx context.Context, tx pgx.Tx, id string) error {
	const classes = `SELECT DISTINCT target_id FROM school_library_shares WHERE item_id = $1::uuid AND audience IN ('classes', 'parents')
		UNION ` + takenClasses
	if _, err := tx.Exec(ctx, `DELETE FROM resources_contentvisibilityrule WHERE content_item_id = $1::uuid
		AND (target_class_id IS NULL OR target_class_id NOT IN (`+classes+`))`, id); err != nil {
		return fmt.Errorf("class visibility: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO resources_contentvisibilityrule (created_at, content_item_id, target_class_id)
		SELECT now(), $1::uuid, c.target_id FROM (`+classes+`) c
		WHERE NOT EXISTS (SELECT 1 FROM resources_contentvisibilityrule r WHERE r.content_item_id = $1::uuid AND r.target_class_id = c.target_id)`,
		id); err != nil {
		return fmt.Errorf("class visibility: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET updated_at = now(),
		visibility_scope = CASE WHEN EXISTS (`+classes+`) THEN 'class' ELSE 'private' END WHERE id = $1::uuid`, id); err != nil {
		return fmt.Errorf("class visibility: %w", err)
	}
	return nil
}
