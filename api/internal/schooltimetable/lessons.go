package schooltimetable

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// week is what a change works on: the term's lessons and the school day.
type schoolWeek struct {
	term int64
	all  []lesson
	day  []period
	set  bool // the school set its periods (rather than the lessons' times standing in for them)
	// shared says which classes have learners in common, so their lessons can't be at once.
	shared sharing
}

// load reads the school's week in the term (the active or latest one when term is 0).
func load(ctx context.Context, tx pgx.Tx, school, term int64) (schoolWeek, error) {
	ts, err := terms(ctx, tx, school)
	if err != nil {
		return schoolWeek{}, err
	}
	t := pickTerm(ts, term)
	if t == nil || (term != 0 && t.ID != term) {
		return schoolWeek{}, errNoTerm
	}
	return readWeek(ctx, tx, school, t)
}

// readWeek reads the school's week in the term; a school with no term yet has no lessons.
func readWeek(ctx context.Context, tx pgx.Tx, school int64, t *termJSON) (schoolWeek, error) {
	var wk schoolWeek
	var err error
	if t != nil {
		wk.term = t.ID
		if wk.all, err = lessons(ctx, tx, school, t.ID); err != nil {
			return wk, err
		}
	}
	if wk.shared, err = sharedLearners(ctx, tx, school); err != nil {
		return wk, err
	}
	wk.day, wk.set, err = periods(ctx, tx, school, wk.all)
	return wk, err
}

// fits checks l is at one of the school day's lesson periods, when the school has set them.
func (wk schoolWeek) fits(l lesson) error {
	if l.Day < 0 || l.Day >= schoolDays {
		return invalid("Lessons are Monday to Friday.")
	}
	if l.End <= l.Start {
		return invalid("A lesson ends after it starts.")
	}
	if !wk.set {
		return nil
	}
	for _, p := range wk.day {
		if p.Label == "" && p.Start == l.Start && p.End == l.End {
			return nil
		}
	}
	return invalid("That time isn't one of the school day's lesson periods.")
}

// lessonIn is a lesson as given: the class, subject, teacher and room by id, the day and times.
type lessonIn struct {
	Term    int64   `json:"term"`
	Class   int64   `json:"class"`
	Subject *int64  `json:"subject"`
	Teacher *int64  `json:"teacher"`
	Room    *int64  `json:"room"`
	Label   *string `json:"label"`
	Day     *int    `json:"day"`
	Start   *string `json:"start"`
	End     *string `json:"end"`
}

// named looks up the name of each id given, checking it belongs to the school.
func named(ctx context.Context, tx pgx.Tx, school int64, subject, teacher, room *int64) (*ref, *ref, *ref, error) {
	var s, t, r *ref
	if subject != nil {
		s = &ref{ID: *subject}
		if err := tx.QueryRow(ctx, `SELECT name FROM curriculum_subject WHERE id = $1`, *subject).Scan(&s.Name); err != nil {
			return nil, nil, nil, missing(err, "That subject isn't one Maple knows.")
		}
	}
	if teacher != nil && *teacher != 0 {
		t = &ref{ID: *teacher}
		if err := tx.QueryRow(ctx, `SELECT u.full_name FROM accounts_user u JOIN institutions_institutionmembership m ON m.user_id = u.id
			WHERE u.id = $1 AND m.institution_id = $2 AND m.status = 'active' AND m.role = ANY($3) LIMIT 1`, *teacher, school, roles.Staff).Scan(&t.Name); err != nil {
			return nil, nil, nil, missing(err, "That teacher doesn't work at your school.")
		}
	}
	if room != nil && *room != 0 {
		r = &ref{ID: *room}
		if err := tx.QueryRow(ctx, `SELECT name FROM scheduling_room WHERE id = $1 AND institution_id = $2 AND is_active`, *room, school).Scan(&r.Name); err != nil {
			return nil, nil, nil, missing(err, "That room isn't one of your school's.")
		}
	}
	return s, t, r, nil
}

func missing(err error, detail string) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return invalid(detail)
	}
	return fmt.Errorf("look up: %w", err)
}

// classOf is the school's class with its class teacher.
func classOf(ctx context.Context, tx pgx.Tx, school, id int64) (ref, *ref, error) {
	c := ref{ID: id}
	var teacher *int64
	var name *string
	err := tx.QueryRow(ctx, `SELECT c.title, u.id, u.full_name FROM classes_class c LEFT JOIN accounts_user u ON u.id = c.teacher_id
		WHERE c.id = $1 AND c.institution_id = $2`, id, school).Scan(&c.Name, &teacher, &name)
	if err != nil {
		return c, nil, missing(err, "That class isn't one of your school's.")
	}
	return c, optRef(teacher, name), nil
}

// times reads the label, day, start and end given onto l.
func times(in lessonIn, l *lesson) error {
	if in.Label != nil {
		l.Label = strings.TrimSpace(*in.Label)
		if len([]rune(l.Label)) > maxLabel {
			return invalid(fmt.Sprintf("Keep a period's name to %d characters.", maxLabel))
		}
	}
	if in.Day != nil {
		l.Day = *in.Day
	}
	for _, t := range []struct {
		s  *string
		to *int
	}{{in.Start, &l.Start}, {in.End, &l.End}} {
		if t.s == nil {
			continue
		}
		m, ok := clock(*t.s)
		if !ok {
			return invalid("Give times as hours and minutes, such as 08:40.")
		}
		*t.to = m
	}
	return nil
}

// save checks l fits the day and collides with nothing, then stores it.
func (wk schoolWeek) save(ctx context.Context, tx pgx.Tx, school int64, l lesson) (lesson, error) {
	if err := wk.fits(l); err != nil {
		return l, err
	}
	if c := wk.clashes(l); len(c) > 0 {
		return l, clashError{c}
	}
	return stored(ctx, tx, school, wk.term, l)
}

func (h *Handler) addLesson(w http.ResponseWriter, r *http.Request) {
	var in lessonIn
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the lesson as JSON.")
	}
	if err == nil && ((in.Subject == nil && (in.Label == nil || strings.TrimSpace(*in.Label) == "")) || in.Day == nil || in.Start == nil || in.End == nil) {
		err = invalid("Give the lesson's subject or name, day, start and end.")
	}
	var out lesson
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, err := load(r.Context(), tx, v.school, in.Term)
			if err != nil {
				return err
			}
			l := lesson{}
			var classTeacher *ref
			if l.Class, classTeacher, err = classOf(r.Context(), tx, v.school, in.Class); err != nil {
				return err
			}
			if l.Subject, l.Teacher, l.Room, err = named(r.Context(), tx, v.school, in.Subject, in.Teacher, in.Room); err != nil {
				return err
			}
			if err := times(in, &l); err != nil {
				return err
			}
			if in.Teacher == nil {
				if l.Teacher, err = subjectTeacher(r.Context(), tx, l, classTeacher); err != nil {
					return err
				}
			}
			out, err = wk.save(r.Context(), tx, v.school, l)
			return err
		})
	}
	if err != nil {
		answer(w, "add a lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out.json())
}

// subjectTeacher is who teaches the class the lesson's subject (or named period): the teacher its periods per week
// name, else the class teacher.
func subjectTeacher(ctx context.Context, tx pgx.Tx, l lesson, classTeacher *ref) (*ref, error) {
	var id *int64
	var name *string
	err := tx.QueryRow(ctx, `SELECT u.id, u.full_name FROM school_timetable_requirements q JOIN accounts_user u ON u.id = q.teacher_id
		WHERE q.class_id = $1 AND (q.subject_id = $2 OR ($2 IS NULL AND q.subject_id IS NULL AND q.label = $3))
		ORDER BY q.label = $3 DESC LIMIT 1`, l.Class.ID, refID(l.Subject), l.Label).Scan(&id, &name)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && id == nil) {
		return classTeacher, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the subject's teacher: %w", err)
	}
	return optRef(id, name), nil
}

func (h *Handler) editLesson(w http.ResponseWriter, r *http.Request) {
	var in lessonIn
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the changes as JSON.")
	}
	var out lesson
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, l, err := lessonWeek(r.Context(), tx, v.school, pathID(r))
			if err != nil {
				return err
			}
			subject, teacher, room, err := named(r.Context(), tx, v.school, in.Subject, in.Teacher, in.Room)
			if err != nil {
				return err
			}
			if in.Subject != nil {
				l.Subject = subject
			}
			if in.Teacher != nil {
				l.Teacher = teacher
			}
			if in.Room != nil {
				l.Room = room
			}
			if err := times(in, &l); err != nil {
				return err
			}
			if in.Start != nil && in.End == nil {
				return invalid("Give the lesson's new end with its new start.")
			}
			out, err = wk.save(r.Context(), tx, v.school, l)
			return err
		})
	}
	if err != nil {
		answer(w, "change a lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out.json())
}

// lessonWeek is the week of the lesson's term, and the lesson.
func lessonWeek(ctx context.Context, tx pgx.Tx, school, id int64) (schoolWeek, lesson, error) {
	term, err := lessonTerm(ctx, tx, school, id)
	if err != nil {
		return schoolWeek{}, lesson{}, err
	}
	wk, err := load(ctx, tx, school, term)
	if err != nil {
		return wk, lesson{}, err
	}
	l, err := findLesson(wk.all, id)
	return wk, l, err
}

func (h *Handler) removeLesson(w http.ResponseWriter, r *http.Request) {
	v, err := h.leader(r)
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			if _, err := lessonTerm(r.Context(), tx, v.school, pathID(r)); err != nil {
				return err
			}
			if _, err := tx.Exec(r.Context(), `DELETE FROM school_timetable_covers WHERE slot_id = $1`, pathID(r)); err != nil {
				return fmt.Errorf("the lesson's covers: %w", err)
			}
			if _, err := tx.Exec(r.Context(), `UPDATE scheduling_timetableslot SET is_active = false WHERE id = $1`, pathID(r)); err != nil {
				return fmt.Errorf("remove the lesson: %w", err)
			}
			return nil
		})
	}
	if err != nil {
		answer(w, "remove a lesson", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// duplicate copies a lesson into the class's first free period of the week.
func (h *Handler) duplicate(w http.ResponseWriter, r *http.Request) {
	v, err := h.leader(r)
	var out lesson
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, l, err := lessonWeek(r.Context(), tx, v.school, pathID(r))
			if err != nil {
				return err
			}
			l.ID = 0
			if l, err = wk.place(l, 0, 0, nil); err != nil {
				return err
			}
			out, err = stored(r.Context(), tx, v.school, wk.term, l)
			return err
		})
	}
	if err != nil {
		answer(w, "duplicate a lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out.json())
}
