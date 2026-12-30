package schooltimetable

import (
	"context"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
)

// sharing is, for each class, the classes that share an active learner with it: a stream and its subject classes.
type sharing map[int64]map[int64]bool

func sharedLearners(ctx context.Context, tx pgx.Tx, school int64) (sharing, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT a.enrolled_class_id, b.enrolled_class_id
		FROM classes_classenrollment a
		JOIN classes_class ca ON ca.id = a.enrolled_class_id AND ca.institution_id = $1
		JOIN classes_classenrollment b ON b.student_id = a.student_id AND b.status = 'active' AND b.enrolled_class_id <> a.enrolled_class_id
		JOIN classes_class cb ON cb.id = b.enrolled_class_id AND cb.institution_id = $1
		WHERE a.status = 'active'`, school)
	if err != nil {
		return nil, fmt.Errorf("the classes sharing learners: %w", err)
	}
	out := sharing{}
	var a, b int64
	_, err = pgx.ForEachRow(rows, []any{&a, &b}, func() error {
		if out[a] == nil {
			out[a] = map[int64]bool{}
		}
		out[a][b] = true
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("the classes sharing learners: %w", err)
	}
	return out, nil
}

// taken are the subjects the class takes: those the curriculum requires in it and those the school offers in it. None
// for a class outside the levels the school teaches.
func taken(ctx context.Context, tx pgx.Tx, school, class int64) ([]int64, error) {
	var level int64
	if err := tx.QueryRow(ctx, `SELECT class_level_id FROM classes_class WHERE id = $1`, class).Scan(&level); err != nil {
		return nil, fmt.Errorf("the class's level: %w", err)
	}
	grid, err := curriculum.SchoolGrid(ctx, tx, school)
	if err != nil {
		return nil, err
	}
	out := []int64{}
	for _, c := range grid {
		if c.ClassID != level {
			continue
		}
		for _, s := range c.Subjects {
			if s.Compulsory || s.Offered {
				out = append(out, s.ID)
			}
		}
	}
	return out, nil
}

// subjects are those the class takes, and any it is already taught or needs. A subject's own class has it first.
func subjects(ctx context.Context, tx pgx.Tx, class int64, takes []int64) ([]ref, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.name FROM curriculum_subject s
		WHERE s.id = ANY($2) OR s.id IN (
		  SELECT subject_id FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND subject_id IS NOT NULL
		  UNION SELECT subject_id FROM school_timetable_requirements WHERE class_id = $1
		  UNION SELECT i.subject_id FROM classes_class c JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1)
		ORDER BY EXISTS (SELECT 1 FROM classes_class c JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		                 WHERE c.id = $1 AND i.subject_id = s.id) DESC, s.name, s.id`, class, takes)
	if err != nil {
		return nil, fmt.Errorf("the subjects: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ref])
}

// needs are the class's periods per week: its own, or until it has any, those the school saved for its class level in
// the subject matrix (Academics).
func needs(ctx context.Context, tx pgx.Tx, class int64, takes []int64) ([]requirement, error) {
	own, err := requirements(ctx, tx, class)
	if err != nil || len(own) > 0 {
		return own, err
	}
	return matrixNeeds(ctx, tx, class, takes)
}

// matrixNeeds are the matrix's periods for the subjects the class takes, only its own subject's for a subject's class.
// Each is taught by the teacher of the subject's class most of these learners are in, where there is one.
func matrixNeeds(ctx context.Context, tx pgx.Tx, class int64, takes []int64) ([]requirement, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.name, p.periods::int, k.id, k.full_name
		FROM classes_class c
		LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		JOIN school_subject_periods p ON p.institution_id = c.institution_id AND p.class_level_id = c.class_level_id AND p.periods > 0
		JOIN curriculum_subject s ON s.id = p.subject_id
		LEFT JOIN LATERAL (
		  SELECT u.id, u.full_name FROM classes_class o
		  JOIN institutions_institutionsubject oi ON oi.id = o.institution_subject_id AND oi.subject_id = s.id
		  JOIN classes_classenrollment e ON e.enrolled_class_id = o.id AND e.status = 'active'
		  JOIN classes_classenrollment m ON m.student_id = e.student_id AND m.enrolled_class_id = c.id AND m.status = 'active'
		  JOIN accounts_user u ON u.id = o.teacher_id
		  WHERE o.institution_id = c.institution_id
		  GROUP BY o.id, u.id, u.full_name ORDER BY count(*) DESC, o.id LIMIT 1) k ON true
		WHERE c.id = $1 AND (i.subject_id = s.id OR (i.subject_id IS NULL AND s.id = ANY($2)))
		ORDER BY p.periods DESC, s.name`, class, takes)
	if err != nil {
		return nil, fmt.Errorf("the subject matrix's periods: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (requirement, error) {
		var (
			q       = requirement{Subject: &ref{}}
			teacher *int64
			name    *string
		)
		err := row.Scan(&q.Subject.ID, &q.Subject.Name, &q.Periods, &teacher, &name)
		q.Teacher = optRef(teacher, name)
		return q, err
	})
}

// placed counts the class's lessons of the requirement: its own, and those its learners have in another class. Where
// they are split between several (sets), each learner is in one, so the one with the most counts.
func (wk schoolWeek) placed(class int64, q requirement) int {
	own, others := 0, map[int64]int{}
	for _, l := range wk.all {
		switch {
		case !q.is(l):
		case l.Class.ID == class:
			own++
		case q.Subject != nil && wk.shared[class][l.Class.ID]:
			others[l.Class.ID]++
		}
	}
	most := 0
	for _, n := range others {
		most = max(most, n)
	}
	return own + most
}

// clashes are the lessons l would collide with: the same class, teacher or room, or a class with some of the same
// learners, at an overlapping time.
func (wk schoolWeek) clashes(l lesson) []clash {
	var out []clash
	for _, o := range wk.all {
		if o.ID == l.ID || !overlaps(o, l) {
			continue
		}
		switch {
		case o.Class.ID == l.Class.ID:
			out = append(out, clash{o.ID, o.Class.Name, "the class already has a lesson then"})
		case l.Teacher != nil && o.Teacher != nil && o.Teacher.ID == l.Teacher.ID:
			out = append(out, clash{o.ID, o.Class.Name, l.Teacher.Name + " is already teaching then"})
		case l.Room != nil && o.Room != nil && o.Room.ID == l.Room.ID:
			out = append(out, clash{o.ID, o.Class.Name, l.Room.Name + " is already booked then"})
		case wk.shared[l.Class.ID][o.Class.ID]:
			out = append(out, clash{o.ID, o.Class.Name, "some of the class's learners already have a lesson then"})
		}
	}
	return out
}

// conflicts are the lessons booked at the same time as an earlier one with the same teacher, room, class or learners.
func (wk schoolWeek) conflicts() []conflictJSON {
	out := []conflictJSON{}
	for i := range wk.all {
		for j := range i {
			earlier, later := wk.all[j], wk.all[i]
			if earlier.ID > later.ID {
				earlier, later = later, earlier
			}
			kind := wk.conflictKind(earlier, later)
			if kind != "" && !slices.ContainsFunc(out, func(c conflictJSON) bool { return c.Lesson.ID == later.ID }) {
				out = append(out, conflictJSON{Kind: kind, Lesson: later.json(), With: earlier.json()})
			}
		}
	}
	return out
}

func (wk schoolWeek) conflictKind(a, b lesson) string {
	switch {
	case !overlaps(a, b):
		return ""
	case a.Teacher != nil && b.Teacher != nil && a.Teacher.ID == b.Teacher.ID:
		return "teacher"
	case a.Room != nil && b.Room != nil && a.Room.ID == b.Room.ID:
		return "room"
	case a.Class.ID == b.Class.ID:
		return "class"
	case wk.shared[a.Class.ID][b.Class.ID]:
		return "learners"
	}
	return ""
}
