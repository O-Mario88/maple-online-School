package schooltimetable

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

type termJSON struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Start  string `json:"start"`
	End    string `json:"end"`
	Active bool   `json:"active"`
}

type classJSON struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Grade   string `json:"grade"`
	Section string `json:"section"`
}

type periodJSON struct {
	Start string `json:"start"`
	End   string `json:"end"`
	Label string `json:"label"`
}

type dayJSON struct {
	Date string `json:"date"`
	Dow  string `json:"dow"`
}

type unscheduledJSON struct {
	Subject *ref   `json:"subject"`
	Label   string `json:"label"`
	Periods int    `json:"periods"`
}

type conflictJSON struct {
	Kind   string     `json:"kind"`
	Lesson lessonJSON `json:"lesson"`
	With   lessonJSON `json:"with"`
}

type requirementJSON struct {
	Subject *ref   `json:"subject"`
	Label   string `json:"label"`
	Periods int    `json:"periods"`
	Teacher *ref   `json:"teacher"`
}

type roomJSON struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Capacity int    `json:"capacity"`
}

type pageJSON struct {
	Terms        []termJSON        `json:"terms"`
	Term         *termJSON         `json:"term"`
	Classes      []classJSON       `json:"classes"`
	Class        *classJSON        `json:"class"`
	Week         weekJSON          `json:"week"`
	Periods      []periodJSON      `json:"periods"`
	Lessons      []lessonJSON      `json:"lessons"`
	Unscheduled  []unscheduledJSON `json:"unscheduled"`
	Requirements []requirementJSON `json:"requirements"`
	Conflicts    []conflictJSON    `json:"conflicts"`
	Rooms        []roomJSON        `json:"rooms"`
	Subjects     []ref             `json:"subjects"`
	Teachers     []ref             `json:"teachers"`
	Photos       map[string]string `json:"photos"` // teacher id -> a signed link to their photo
}

type weekJSON struct {
	Start string    `json:"start"`
	Days  []dayJSON `json:"days"`
}

// monday is the Monday of the week date is in.
func monday(date time.Time) time.Time {
	d := time.Date(date.Year(), date.Month(), date.Day(), 0, 0, 0, 0, time.UTC)
	return d.AddDate(0, 0, -((int(d.Weekday()) + 6) % 7))
}

func week(start time.Time) weekJSON {
	out := weekJSON{Start: start.Format(time.DateOnly)}
	for i := range schoolDays {
		d := start.AddDate(0, 0, i)
		out.Days = append(out.Days, dayJSON{Date: d.Format(time.DateOnly), Dow: d.Format("Mon")})
	}
	return out
}

func queryInt(r *http.Request, key string) int64 {
	n, _ := strconv.ParseInt(r.URL.Query().Get(key), 10, 64)
	return n
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	v, err := h.leader(r)
	if err != nil {
		answer(w, "page", err)
		return
	}
	start := monday(h.now())
	if s := r.URL.Query().Get("week"); s != "" {
		d, err := time.Parse(time.DateOnly, s)
		if err != nil {
			answer(w, "page", invalid("Give the week as a date, such as 2026-03-10."))
			return
		}
		start = monday(d)
	}
	out := pageJSON{Week: week(start), Lessons: []lessonJSON{}, Unscheduled: []unscheduledJSON{}, Requirements: []requirementJSON{}, Conflicts: []conflictJSON{}, Periods: []periodJSON{}}
	err = h.read(r.Context(), func(tx pgx.Tx) error {
		return fill(r.Context(), tx, v.school, queryInt(r, "term"), queryInt(r, "class"), start, &out)
	})
	if err != nil {
		answer(w, "page", err)
		return
	}
	if out.Photos, err = h.teacherPhotos(r.Context(), out.Teachers); err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) teacherPhotos(ctx context.Context, teachers []ref) (map[string]string, error) {
	out := map[string]string{}
	if h.photos == nil || len(teachers) == 0 {
		return out, nil
	}
	ids := make([]int64, len(teachers))
	for i, t := range teachers {
		ids[i] = t.ID
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("sign the teachers' photos: %w", err)
	}
	for id, link := range links {
		out[strconv.FormatInt(id, 10)] = link
	}
	return out, nil
}

func fill(ctx context.Context, tx pgx.Tx, school, termID, classID int64, start time.Time, out *pageJSON) error {
	var err error
	if out.Terms, err = terms(ctx, tx, school); err != nil {
		return err
	}
	if out.Classes, err = classes(ctx, tx, school); err != nil {
		return err
	}
	if out.Rooms, err = rooms(ctx, tx, school); err != nil {
		return err
	}
	if out.Teachers, err = teachers(ctx, tx, school); err != nil {
		return err
	}
	out.Term = pickTerm(out.Terms, termID)
	var all []lesson
	if out.Term != nil {
		if all, err = lessons(ctx, tx, school, out.Term.ID); err != nil {
			return err
		}
	}
	day, _, err := periods(ctx, tx, school, all)
	if err != nil {
		return err
	}
	for _, p := range day {
		out.Periods = append(out.Periods, periodJSON{hhmm(p.Start), hhmm(p.End), p.Label})
	}
	out.Class = pickClass(out.Classes, all, classID)
	out.Conflicts = conflicts(all)
	if out.Class == nil {
		out.Subjects = []ref{}
		return nil
	}
	covers, err := weekCovers(ctx, tx, school, start)
	if err != nil {
		return err
	}
	for _, l := range all {
		if l.Class.ID == out.Class.ID {
			j := l.json()
			j.Cover = covers[l.ID]
			out.Lessons = append(out.Lessons, j)
		}
	}
	reqs, err := requirements(ctx, tx, out.Class.ID)
	if err != nil {
		return err
	}
	for _, q := range reqs {
		out.Requirements = append(out.Requirements, q.json())
		if left := q.Periods - scheduled(all, out.Class.ID, q); left > 0 {
			out.Unscheduled = append(out.Unscheduled, unscheduledJSON{q.Subject, q.Label, left})
		}
	}
	out.Subjects, err = subjects(ctx, tx, school, out.Class.ID)
	return err
}

func terms(ctx context.Context, tx pgx.Tx, school int64) ([]termJSON, error) {
	rows, err := tx.Query(ctx, `SELECT id, name, start_date::text, end_date::text, is_active FROM scheduling_academicterm
		WHERE institution_id = $1 ORDER BY start_date DESC, id DESC`, school)
	if err != nil {
		return nil, fmt.Errorf("the terms: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (termJSON, error) {
		var t termJSON
		return t, row.Scan(&t.ID, &t.Name, &t.Start, &t.End, &t.Active)
	})
}

// pickTerm is the term asked for, else the active one, else the latest.
func pickTerm(all []termJSON, id int64) *termJSON {
	if len(all) == 0 {
		return nil
	}
	pick := all[0]
	for _, t := range all {
		if t.ID == id {
			return &t
		}
		if t.Active && id == 0 {
			pick = t
			id = -1
		}
	}
	return &pick
}

func classes(ctx context.Context, tx pgx.Tx, school int64) ([]classJSON, error) {
	rows, err := tx.Query(ctx, `SELECT c.id, c.title, coalesce(cl.name, ''),
		  CASE WHEN el.name ILIKE 'primary%' THEN 'Primary' WHEN el.name IS NULL THEN '' ELSE 'Secondary' END
		FROM classes_class c
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE c.institution_id = $1 ORDER BY c.title, c.id`, school)
	if err != nil {
		return nil, fmt.Errorf("the classes: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (classJSON, error) {
		var c classJSON
		return c, row.Scan(&c.ID, &c.Name, &c.Grade, &c.Section)
	})
}

// pickClass is the class asked for, else the one with the most lessons (its week is the most built), else the first.
func pickClass(all []classJSON, lessons []lesson, id int64) *classJSON {
	if len(all) == 0 {
		return nil
	}
	count := map[int64]int{}
	for _, l := range lessons {
		count[l.Class.ID]++
	}
	best := 0
	for i, c := range all {
		if c.ID == id {
			return &all[i]
		}
		if count[c.ID] > count[all[best].ID] {
			best = i
		}
	}
	return &all[best]
}

func rooms(ctx context.Context, tx pgx.Tx, school int64) ([]roomJSON, error) {
	rows, err := tx.Query(ctx, `SELECT id, name, capacity FROM scheduling_room WHERE institution_id = $1 AND is_active ORDER BY name`, school)
	if err != nil {
		return nil, fmt.Errorf("the rooms: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (roomJSON, error) {
		var r roomJSON
		return r, row.Scan(&r.ID, &r.Name, &r.Capacity)
	})
}

// teachers are the school's teachers, and anyone else teaching one of its lessons.
func teachers(ctx context.Context, tx pgx.Tx, school int64) ([]ref, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name FROM accounts_user u WHERE u.id IN (
		  SELECT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND status = 'active' AND role = ANY($2)
		  UNION SELECT teacher_id FROM scheduling_timetableslot WHERE institution_id = $1 AND is_active AND teacher_id IS NOT NULL)
		ORDER BY u.full_name, u.id`, school, roles.Teachers)
	if err != nil {
		return nil, fmt.Errorf("the teachers: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ref])
}

// subjects are those the school offers at the class's level, and any the class is already taught or needs.
func subjects(ctx context.Context, tx pgx.Tx, school, class int64) ([]ref, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.name FROM curriculum_subject s WHERE s.id IN (
		  SELECT o.subject_id FROM school_subject_offerings o JOIN classes_class c ON c.class_level_id = o.class_level_id
		  WHERE c.id = $2 AND o.institution_id = $1
		  UNION SELECT subject_id FROM scheduling_timetableslot WHERE assigned_class_id = $2 AND subject_id IS NOT NULL
		  UNION SELECT subject_id FROM school_timetable_requirements WHERE class_id = $2)
		ORDER BY s.name`, school, class)
	if err != nil {
		return nil, fmt.Errorf("the subjects: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ref])
}

// requirement is a class's periods per week of a subject or of a named period (Guidance).
type requirement struct {
	Subject *ref
	Label   string
	Periods int
	Teacher *ref
}

func (q requirement) json() requirementJSON {
	return requirementJSON{Subject: q.Subject, Label: q.Label, Periods: q.Periods, Teacher: q.Teacher}
}

// is says whether l is one of the requirement's periods: the same subject, or the same name when it has no subject.
func (q requirement) is(l lesson) bool {
	if q.Subject != nil {
		return l.Subject != nil && l.Subject.ID == q.Subject.ID
	}
	return l.Subject == nil && l.Label == q.Label
}

func requirements(ctx context.Context, tx pgx.Tx, class int64) ([]requirement, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.name, q.label, q.periods, u.id, u.full_name FROM school_timetable_requirements q
		LEFT JOIN curriculum_subject s ON s.id = q.subject_id LEFT JOIN accounts_user u ON u.id = q.teacher_id
		WHERE q.class_id = $1 ORDER BY q.periods DESC, coalesce(nullif(q.label, ''), s.name)`, class)
	if err != nil {
		return nil, fmt.Errorf("the periods per week: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (requirement, error) {
		var (
			q        requirement
			sid, id  *int64
			sname, n *string
		)
		err := row.Scan(&sid, &sname, &q.Label, &q.Periods, &id, &n)
		q.Subject, q.Teacher = optRef(sid, sname), optRef(id, n)
		return q, err
	})
}

// scheduled counts the class's lessons of the requirement.
func scheduled(all []lesson, class int64, q requirement) int {
	n := 0
	for _, l := range all {
		if l.Class.ID == class && q.is(l) {
			n++
		}
	}
	return n
}

// conflicts are the lessons booked at the same time as an earlier one with the same teacher, room or class.
func conflicts(all []lesson) []conflictJSON {
	out := []conflictJSON{}
	for i := range all {
		for j := range i {
			earlier, later := all[j], all[i]
			if earlier.ID > later.ID {
				earlier, later = later, earlier
			}
			kind := conflictKind(earlier, later)
			if kind != "" && !slices.ContainsFunc(out, func(c conflictJSON) bool { return c.Lesson.ID == later.ID }) {
				out = append(out, conflictJSON{Kind: kind, Lesson: later.json(), With: earlier.json()})
			}
		}
	}
	return out
}

func conflictKind(a, b lesson) string {
	switch {
	case !overlaps(a, b):
		return ""
	case a.Teacher != nil && b.Teacher != nil && a.Teacher.ID == b.Teacher.ID:
		return "teacher"
	case a.Room != nil && b.Room != nil && a.Room.ID == b.Room.ID:
		return "room"
	case a.Class.ID == b.Class.ID:
		return "class"
	}
	return ""
}

// weekCovers are the covers in the school week from start, by lesson.
func weekCovers(ctx context.Context, tx pgx.Tx, school int64, start time.Time) (map[int64]*cover, error) {
	rows, err := tx.Query(ctx, `SELECT c.slot_id, u.id, u.full_name, c.on_date::text FROM school_timetable_covers c
		JOIN scheduling_timetableslot s ON s.id = c.slot_id JOIN accounts_user u ON u.id = c.teacher_id
		WHERE s.institution_id = $1 AND c.on_date BETWEEN $2::date AND $2::date + 4`, school, start)
	if err != nil {
		return nil, fmt.Errorf("the covers: %w", err)
	}
	out := map[int64]*cover{}
	var (
		slot int64
		c    cover
	)
	_, err = pgx.ForEachRow(rows, []any{&slot, &c.Teacher.ID, &c.Teacher.Name, &c.Date}, func() error {
		cc := c
		out[slot] = &cc
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("the covers: %w", err)
	}
	return out, nil
}
