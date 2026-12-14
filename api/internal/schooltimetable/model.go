package schooltimetable

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ref is anything the page names: a class, subject, teacher or room.
type ref struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

func optRef(id *int64, name *string) *ref {
	if id == nil {
		return nil
	}
	n := ""
	if name != nil {
		n = *name
	}
	return &ref{ID: *id, Name: n}
}

func refID(r *ref) *int64 {
	if r == nil {
		return nil
	}
	return &r.ID
}

// lesson is a timetable slot; times are minutes after midnight.
type lesson struct {
	ID         int64
	Class      ref
	Day        int
	Start, End int
	Subject    *ref
	Teacher    *ref
	Room       *ref
	Label      string // the period's own name, for one that isn't a curriculum subject (Guidance) or names it differently
}

// what is the lesson's name: its label, else its subject.
func (l lesson) what() string {
	if l.Label != "" || l.Subject == nil {
		return l.Label
	}
	return l.Subject.Name
}

// period is one of the school day's periods; a break or lunch has a label.
type period struct {
	Start, End int
	Label      string
}

// clock reads "08:00" as minutes after midnight.
func clock(s string) (int, bool) {
	var h, m int
	if len(s) < 4 || len(s) > 5 || strings.Count(s, ":") != 1 {
		return 0, false
	}
	if _, err := fmt.Sscanf(s, "%d:%d", &h, &m); err != nil || h < 0 || h > 23 || m < 0 || m > 59 {
		return 0, false
	}
	return h*60 + m, true
}

func hhmm(m int) string { return fmt.Sprintf("%02d:%02d", m/60, m%60) }

func overlaps(a, b lesson) bool { return a.Day == b.Day && a.Start < b.End && b.Start < a.End }

// lessons are the school's lessons in the term.
func lessons(ctx context.Context, tx pgx.Tx, school, term int64) ([]lesson, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, c.id, c.title, s.day_of_week,
		  (extract(epoch FROM s.start_time) / 60)::int, (extract(epoch FROM s.end_time) / 60)::int,
		  sub.id, sub.name, u.id, u.full_name, r.id, r.name, s.label
		FROM scheduling_timetableslot s
		JOIN classes_class c ON c.id = s.assigned_class_id
		LEFT JOIN curriculum_subject sub ON sub.id = s.subject_id
		LEFT JOIN accounts_user u ON u.id = s.teacher_id
		LEFT JOIN scheduling_room r ON r.id = s.room_id
		WHERE s.institution_id = $1 AND s.term_id = $2 AND s.is_active
		ORDER BY s.day_of_week, s.start_time, s.id`, school, term)
	if err != nil {
		return nil, fmt.Errorf("the lessons: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (lesson, error) {
		var (
			l                         lesson
			subject, teacher, room    *int64
			subjectN, teacherN, roomN *string
		)
		err := row.Scan(&l.ID, &l.Class.ID, &l.Class.Name, &l.Day, &l.Start, &l.End, &subject, &subjectN, &teacher, &teacherN, &room, &roomN, &l.Label)
		l.Subject, l.Teacher, l.Room = optRef(subject, subjectN), optRef(teacher, teacherN), optRef(room, roomN)
		return l, err
	})
}

// periods are the school day the school set, or, until it sets one, the times its lessons are at.
func periods(ctx context.Context, tx pgx.Tx, school int64, all []lesson) ([]period, bool, error) {
	rows, err := tx.Query(ctx, `SELECT (extract(epoch FROM starts) / 60)::int, (extract(epoch FROM ends) / 60)::int, label
		FROM school_timetable_periods WHERE institution_id = $1 ORDER BY starts`, school)
	if err != nil {
		return nil, false, fmt.Errorf("the periods: %w", err)
	}
	set, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (period, error) {
		var p period
		return p, row.Scan(&p.Start, &p.End, &p.Label)
	})
	if err != nil || len(set) > 0 {
		return set, true, err
	}
	var seen []period
	for _, l := range all {
		p := period{Start: l.Start, End: l.End}
		if !slices.Contains(seen, p) {
			seen = append(seen, p)
		}
	}
	slices.SortFunc(seen, func(a, b period) int { return a.Start - b.Start })
	return seen, false, nil
}

// clash is a lesson a change would collide with.
type clash struct {
	Lesson int64  `json:"slot"`
	Class  string `json:"class_title"`
	Reason string `json:"reason"`
}

type clashError struct{ clashes []clash }

func (e clashError) Error() string {
	return "That would collide: " + e.clashes[0].Reason + " (" + e.clashes[0].Class + ")."
}

// clashes are the lessons l would collide with: the same class, teacher or room at an overlapping time.
func clashes(all []lesson, l lesson) []clash {
	var out []clash
	for _, o := range all {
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
		}
	}
	return out
}

// errNoFreePeriod is a lesson with nowhere to go.
var errNoFreePeriod = refusal{status: 409, code: "no_free_period", detail: "There is no free period this week where the class, its teacher and the room are all free."}

// place finds the first free period for l, starting on day from and at minute after, and moving on through the week:
// the class, the teacher and the room must all be free, and when rooms are given and l's room isn't free, the first
// free one of them is used.
func place(all []lesson, day []period, l lesson, from, after int, rooms []ref) (lesson, error) {
	for d := range schoolDays {
		on := (from + d) % schoolDays
		for _, p := range day {
			if p.Label != "" || (d == 0 && p.Start < after) {
				continue
			}
			try := l
			try.Day, try.Start, try.End = on, p.Start, p.End
			if len(clashes(all, try)) == 0 {
				return try, nil
			}
			if len(rooms) == 0 || l.Room == nil {
				continue
			}
			for _, r := range rooms {
				try.Room = &r
				if len(clashes(all, try)) == 0 {
					return try, nil
				}
			}
		}
	}
	return l, errNoFreePeriod
}

// stored writes l (a new lesson when its id is 0) and gives it its id.
func stored(ctx context.Context, tx pgx.Tx, school, term int64, l lesson) (lesson, error) {
	var subject *int64
	if l.Subject != nil {
		subject = &l.Subject.ID
	}
	if l.ID == 0 {
		err := tx.QueryRow(ctx, `INSERT INTO scheduling_timetableslot (day_of_week, start_time, end_time, is_active, is_draft,
			  assigned_class_id, institution_id, room_id, teacher_id, term_id, subject_id, label)
			VALUES ($1, make_time($2 / 60, $2 % 60, 0), make_time($3 / 60, $3 % 60, 0), true, false, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
			l.Day, l.Start, l.End, l.Class.ID, school, refID(l.Room), refID(l.Teacher), term, subject, l.Label).Scan(&l.ID)
		if err != nil {
			return l, fmt.Errorf("add the lesson: %w", err)
		}
		return l, nil
	}
	if _, err := tx.Exec(ctx, `UPDATE scheduling_timetableslot SET day_of_week = $2, start_time = make_time($3 / 60, $3 % 60, 0),
		  end_time = make_time($4 / 60, $4 % 60, 0), room_id = $5, teacher_id = $6, subject_id = $7, label = $8 WHERE id = $1`,
		l.ID, l.Day, l.Start, l.End, refID(l.Room), refID(l.Teacher), subject, l.Label); err != nil {
		return l, fmt.Errorf("change the lesson: %w", err)
	}
	return l, nil
}

// findLesson is the lesson with id among the school's.
func findLesson(all []lesson, id int64) (lesson, error) {
	for _, l := range all {
		if l.ID == id {
			return l, nil
		}
	}
	return lesson{}, errNoLesson
}

// lessonTerm is the term a lesson of the school is in.
func lessonTerm(ctx context.Context, tx pgx.Tx, school, id int64) (int64, error) {
	var term int64
	err := tx.QueryRow(ctx, `SELECT term_id FROM scheduling_timetableslot WHERE id = $1 AND institution_id = $2 AND is_active`, id, school).Scan(&term)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNoLesson
	}
	if err != nil {
		return 0, fmt.Errorf("the lesson's term: %w", err)
	}
	return term, nil
}

// lessonJSON is a lesson as the page shows it.
type lessonJSON struct {
	ID      int64  `json:"id"`
	Class   ref    `json:"class"`
	Day     int    `json:"day"`
	Start   string `json:"start"`
	End     string `json:"end"`
	Subject *ref   `json:"subject"`
	Teacher *ref   `json:"teacher"`
	Room    *ref   `json:"room"`
	Label   string `json:"label"`
	Cover   *cover `json:"cover"`
}

type cover struct {
	Teacher ref    `json:"teacher"`
	Date    string `json:"date"`
}

func (l lesson) json() lessonJSON {
	return lessonJSON{ID: l.ID, Class: l.Class, Day: l.Day, Start: hhmm(l.Start), End: hhmm(l.End), Subject: l.Subject, Teacher: l.Teacher, Room: l.Room, Label: l.Label}
}
