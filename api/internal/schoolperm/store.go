package schoolperm

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// ErrLocked is a switch outside the permission's ceiling: it stays off.
var ErrLocked = errors.New("switch is locked")

// ErrUnknown is a position or permission Maple doesn't have.
var ErrUnknown = errors.New("unknown position or permission")

// ErrKept is a switch that always stays on: the Principal manages the school's people, so the school can never lock
// itself out of Settings.
var ErrKept = errors.New("switch always stays on")

// Kept reports whether the switch always stays on for the position.
func Kept(position, permission string) bool {
	return position == "headteacher" && permission == "settings.users"
}

// SetSwitch turns a permission on or off for a position at a school. Turning on a locked switch is refused; turning
// one off is kept even then, since it takes nothing away.
func SetSwitch(ctx context.Context, db dbgen.DBTX, school int64, position, permission string, on bool, by int64) error {
	p, ok := PermissionOf(permission)
	if _, known := PositionOf(position); !ok || !known {
		return ErrUnknown
	}
	if on && p.Locked(position) != "" {
		return ErrLocked
	}
	if !on && Kept(position, permission) {
		return ErrKept
	}
	var err error
	if on {
		_, err = db.Exec(ctx, `DELETE FROM school_role_permissions WHERE school_id = $1 AND position = $2 AND permission = $3`, school, position, permission)
	} else {
		_, err = db.Exec(ctx, `INSERT INTO school_role_permissions (school_id, position, permission, changed_by) VALUES ($1, $2, $3, NULLIF($4, 0))
			ON CONFLICT (school_id, position, permission) DO UPDATE SET changed_by = EXCLUDED.changed_by, changed_at = now()`, school, position, permission, by)
	}
	if err != nil {
		return fmt.Errorf("set switch: %w", err)
	}
	return nil
}

// Off answers every switch the school turned off, as position → permission keys.
func Off(ctx context.Context, db dbgen.DBTX, school int64) (map[string][]string, error) {
	rows, err := db.Query(ctx, `SELECT position, permission FROM school_role_permissions WHERE school_id = $1 ORDER BY position, permission`, school)
	if err != nil {
		return nil, fmt.Errorf("switches: %w", err)
	}
	out := map[string][]string{}
	for rows.Next() {
		var pos, perm string
		if err := rows.Scan(&pos, &perm); err != nil {
			return nil, err
		}
		out[pos] = append(out[pos], perm)
	}
	return out, rows.Err()
}

// standing is what one person holds at one school, and who the school switched a permission off for.
type standing struct {
	held, off []string
}

func standingAt(ctx context.Context, db dbgen.DBTX, school, user int64, permission string) (standing, error) {
	var s standing
	err := db.QueryRow(ctx, `SELECT
			ARRAY(SELECT role::text FROM institutions_institutionmembership WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($4)
			      UNION SELECT profile FROM fin_staff WHERE school_id = $1 AND user_id = $2),
			ARRAY(SELECT position FROM school_role_permissions WHERE school_id = $1 AND permission = $3)`,
		school, user, permission, roles.Staff).Scan(&s.held, &s.off)
	if err != nil {
		return s, fmt.Errorf("standing: %w", err)
	}
	return s, nil
}

// workplaces are the schools where the person holds a position.
func workplaces(ctx context.Context, db dbgen.DBTX, user int64) ([]int64, error) {
	rows, err := db.Query(ctx, `SELECT institution_id FROM institutions_institutionmembership WHERE user_id = $1 AND status = 'active' AND role = ANY($2)
		UNION SELECT school_id FROM fin_staff WHERE user_id = $1 ORDER BY 1`, user, roles.Staff)
	if err != nil {
		return nil, fmt.Errorf("workplaces: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

// schoolOf finds the school of the record a path names, or 0 when there is none.
func schoolOf(ctx context.Context, db dbgen.DBTX, lookup string, id int64) (int64, error) {
	var school int64
	err := db.QueryRow(ctx, lookups[lookup], id).Scan(&school)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("find %s: %w", lookup, err)
	}
	return school, nil
}
