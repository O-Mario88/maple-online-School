package schooltimetable

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// DatedLesson is a lesson of the school timetable on one date, as the person it is for has it.
type DatedLesson struct {
	ID         int64
	Date       time.Time // midnight UTC of the day; Start and End are minutes after the school's own midnight
	Start, End int
	Name       string // the period's own name, else its subject, else its class
	Subject    string // empty for a period that isn't a subject's
	Class      string
	Room       string
	Teacher    string // whoever teaches it that day: the teacher covering it, where someone is
	Cover      bool
}

// datedLessons reads the lessons of the week from monday that who picks out. A lesson is held on the days of its own
// term only; where a school's terms overlap, the one in force has the day.
const datedLessons = `SELECT s.id, d.day::date, (extract(epoch FROM s.start_time) / 60)::int, (extract(epoch FROM s.end_time) / 60)::int,
	  coalesce(nullif(s.label, ''), sub.name, c.title), coalesce(sub.name, ''), c.title, coalesce(r.name, ''),
	  coalesce(cu.full_name, u.full_name, ''), k.teacher_id IS NOT NULL
	FROM generate_series($2::date, $2::date + 6, interval '1 day') d(day)
	JOIN scheduling_timetableslot s ON s.day_of_week = extract(isodow FROM d.day)::int - 1 AND s.is_active AND NOT s.is_draft
	JOIN classes_class c ON c.id = s.assigned_class_id
	LEFT JOIN curriculum_subject sub ON sub.id = s.subject_id
	LEFT JOIN scheduling_room r ON r.id = s.room_id
	LEFT JOIN accounts_user u ON u.id = s.teacher_id
	LEFT JOIN school_timetable_covers k ON k.slot_id = s.id AND k.on_date = d.day::date
	LEFT JOIN accounts_user cu ON cu.id = k.teacher_id
	WHERE s.term_id = (SELECT t.id FROM scheduling_academicterm t WHERE t.institution_id = s.institution_id
	                   AND d.day::date BETWEEN t.start_date AND t.end_date ORDER BY t.is_active DESC, t.start_date DESC, t.id DESC LIMIT 1)
	  AND `

const (
	taughtBy = `coalesce(k.teacher_id, s.teacher_id) = $1 AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
	  WHERE m.user_id = $1 AND m.institution_id = s.institution_id AND m.status = 'active')`
	attendedBy = `EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active')`
	inOrder    = ` ORDER BY d.day, s.start_time, s.id`
)

// TeacherWeek are the lessons the teacher has in the week from monday: their own, but for those someone covers, and
// those they cover.
func TeacherWeek(ctx context.Context, db dbgen.DBTX, teacher int64, monday time.Time) ([]DatedLesson, error) {
	return dated(ctx, db, taughtBy, teacher, monday)
}

// LearnerWeek are the lessons of the learner's classes in the week from monday.
func LearnerWeek(ctx context.Context, db dbgen.DBTX, learner int64, monday time.Time) ([]DatedLesson, error) {
	return dated(ctx, db, attendedBy, learner, monday)
}

// classmates picks the lessons that learners of a class have with another class, but for those of the class's own subject,
// which are the same lesson under the stream's name.
const classmates = `c.id <> $1 AND (s.subject_id IS NULL OR s.subject_id IS DISTINCT FROM (
	    SELECT i.subject_id FROM classes_class x JOIN institutions_institutionsubject i ON i.id = x.institution_subject_id WHERE x.id = $1))
	  AND EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_classenrollment m ON m.student_id = e.student_id
	    AND m.enrolled_class_id = $1 AND m.status = 'active' WHERE e.enrolled_class_id = c.id AND e.status = 'active')`

// ClassmatesAt are the timetable's lessons, by id, that learners of a class have with their other classes between from and to.
func ClassmatesAt(ctx context.Context, db dbgen.DBTX, class int64, from, to time.Time) ([]int64, error) {
	start := from.In(schoolday.Zone)
	day := time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, time.UTC)
	begins := start.Hour()*60 + start.Minute()
	ends := begins + int(to.Sub(from)/time.Minute)
	week, err := dated(ctx, db, classmates, class, monday(day))
	if err != nil {
		return nil, err
	}
	out := []int64{}
	for _, l := range week {
		if l.Date.Equal(day) && l.Start < ends && l.End > begins {
			out = append(out, l.ID)
		}
	}
	return out, nil
}

func dated(ctx context.Context, db dbgen.DBTX, who string, person int64, monday time.Time) ([]DatedLesson, error) {
	rows, err := db.Query(ctx, datedLessons+who+inOrder, person, monday.Format(time.DateOnly))
	if err != nil {
		return nil, fmt.Errorf("the week's lessons: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[DatedLesson])
	if err != nil {
		return nil, fmt.Errorf("the week's lessons: %w", err)
	}
	return out, nil
}

type datedJSON struct {
	ID      int64  `json:"id"`
	Date    string `json:"date"`
	Start   string `json:"start"`
	End     string `json:"end"`
	Name    string `json:"name"`
	Subject string `json:"subject"`
	Class   string `json:"class"`
	Room    string `json:"room"`
	Teacher string `json:"teacher"`
}

// learnerWeek is GET /learner/timetable/?week=: the signed-in learner's lessons at school in the week of that date.
func (h *Handler) learnerWeek(w http.ResponseWriter, r *http.Request) {
	start := monday(h.now())
	if s := r.URL.Query().Get("week"); s != "" {
		d, err := time.Parse(time.DateOnly, s)
		if err != nil {
			answer(w, "learner week", invalid("Give the week as a date, such as 2026-03-10."))
			return
		}
		start = monday(d)
	}
	found, err := LearnerWeek(r.Context(), h.pool, identity.UserFrom(r.Context()).ID, start)
	if err != nil {
		answer(w, "learner week", err)
		return
	}
	out := make([]datedJSON, 0, len(found))
	for _, l := range found {
		out = append(out, datedJSON{ID: l.ID, Date: l.Date.Format(time.DateOnly), Start: hhmm(l.Start), End: hhmm(l.End),
			Name: l.Name, Subject: l.Subject, Class: l.Class, Room: l.Room, Teacher: l.Teacher})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"week_start": start.Format(time.DateOnly), "lessons": out})
}
