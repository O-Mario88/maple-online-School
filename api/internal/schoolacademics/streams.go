package schoolacademics

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
)

// Grade streams: the forms of a class. A stream is a class of the school's (classes_class) flagged as a stream, so
// Rosters, Admissions and the teachers' class spaces see it like any other class.

const maxSeats = 1000

type streamInput struct {
	Name         *string `json:"name"`
	ClassLevelID *int64  `json:"class_level_id"`
	TeacherID    *int64  `json:"teacher_id"`
	Capacity     *int    `json:"capacity"`
	CampusID     *int64  `json:"campus_id"`
	Pathway      *string `json:"pathway"`
	IsActive     *bool   `json:"is_active"`
}

// checkStream checks what a stream is being given: a class the school teaches, a class teacher on its staff, a
// campus of its own, and seats for the learners already in it.
func checkStream(ctx context.Context, tx pgx.Tx, school int64, in streamInput, enrolled int) error {
	if in.ClassLevelID != nil {
		grid, err := curriculum.SchoolGrid(ctx, tx, school)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(grid, func(c curriculum.GridClass) bool { return c.ClassID == *in.ClassLevelID }) {
			return invalid("%s", "Choose a class your school teaches.")
		}
	}
	if in.TeacherID != nil {
		var onStaff bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
			WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`, school, *in.TeacherID, classTeacherRoles).Scan(&onStaff); err != nil {
			return fmt.Errorf("class teacher: %w", err)
		}
		if !onStaff {
			return invalid("%s", "Choose a class teacher from the school's staff.")
		}
	}
	if in.CampusID != nil && *in.CampusID != 0 {
		var own bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_campuses WHERE id = $1 AND institution_id = $2)`, *in.CampusID, school).Scan(&own); err != nil {
			return fmt.Errorf("stream campus: %w", err)
		}
		if !own {
			return invalid("%s", "Choose one of the school's campuses.")
		}
	}
	switch {
	case in.Capacity != nil && *in.Capacity != 0 && (*in.Capacity < 1 || *in.Capacity > maxSeats):
		return invalid("Seats are 1 to %d.", maxSeats)
	case in.Capacity != nil && *in.Capacity != 0 && *in.Capacity < enrolled:
		return invalid("The stream already has %d learners, so it needs at least that many seats.", enrolled)
	case in.Pathway != nil && len(strings.TrimSpace(*in.Pathway)) > 60:
		return invalid("%s", "Keep the pathway to 60 characters.")
	}
	return nil
}

// streamNameTaken says whether another stream of the school already has the name.
func streamNameTaken(ctx context.Context, tx pgx.Tx, school, except int64, name string) (bool, error) {
	var taken bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM classes_class WHERE institution_id = $1 AND is_stream AND lower(title) = lower($2) AND id <> $3)`,
		school, name, except).Scan(&taken)
	if err != nil {
		return false, fmt.Errorf("stream name: %w", err)
	}
	return taken, nil
}

// zeroIsNone turns the form's 0 (none chosen) into no value.
func zeroIsNone[T int | int64](p *T) *T {
	if p == nil || *p == 0 {
		return nil
	}
	return p
}

func (h *Handler) addStream(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in streamInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the stream", 100)
	if err != nil {
		return 0, err
	}
	if in.ClassLevelID == nil || in.TeacherID == nil {
		return 0, invalid("%s", "A stream needs its class and a class teacher.")
	}
	if err := checkStream(ctx, tx, school, in, 0); err != nil {
		return 0, err
	}
	if taken, err := streamNameTaken(ctx, tx, school, 0, name); err != nil {
		return 0, err
	} else if taken {
		return 0, duplicate("This school already has a stream with that name.")
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id,
		  description, is_stream, capacity, campus_id, pathway)
		VALUES ($1, 'institution', COALESCE($2, true), now(), $3, $4, $5, '', true, $6, $7, $8) RETURNING id`,
		name, in.IsActive, *in.ClassLevelID, school, *in.TeacherID, zeroIsNone(in.Capacity), zeroIsNone(in.CampusID),
		strings.TrimSpace(deref(in.Pathway))).Scan(&id); err != nil {
		return 0, fmt.Errorf("add stream: %w", err)
	}
	return id, nil
}

func (h *Handler) editStream(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	id := positive(chi.URLParam(r, "id"))
	var in streamInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	var enrolled int
	err := tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
		FROM classes_class c WHERE c.id = $1 AND c.institution_id = $2 AND c.is_stream FOR UPDATE OF c`, id, school).Scan(&enrolled)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("stream: %w", err)
	}
	if in.Name != nil {
		name, err := cleanName(*in.Name, "the stream", 100)
		if err != nil {
			return 0, err
		}
		if taken, err := streamNameTaken(ctx, tx, school, id, name); err != nil {
			return 0, err
		} else if taken {
			return 0, duplicate("This school already has a stream with that name.")
		}
		in.Name = &name
	}
	if err := checkStream(ctx, tx, school, in, enrolled); err != nil {
		return 0, err
	}
	// A 0 for seats or campus clears it; leaving the field out keeps it.
	if _, err := tx.Exec(ctx, `UPDATE classes_class SET title = COALESCE($2, title), class_level_id = COALESCE($3, class_level_id),
		  teacher_id = COALESCE($4, teacher_id),
		  capacity = CASE WHEN $5::int IS NULL THEN capacity ELSE NULLIF($5::int, 0) END,
		  campus_id = CASE WHEN $6::bigint IS NULL THEN campus_id ELSE NULLIF($6::bigint, 0) END,
		  pathway = COALESCE($7, pathway), is_published = COALESCE($8, is_published)
		WHERE id = $1`, id, in.Name, in.ClassLevelID, in.TeacherID, in.Capacity, in.CampusID, trimmed(in.Pathway), in.IsActive); err != nil {
		return 0, fmt.Errorf("edit stream: %w", err)
	}
	return id, nil
}
