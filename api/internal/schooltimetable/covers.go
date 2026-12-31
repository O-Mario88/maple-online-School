package schooltimetable

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const maxSubstitutes = 8

type substituteJSON struct {
	Teacher  ref        `json:"teacher"`
	Subjects []string   `json:"subjects"`
	Free     periodJSON `json:"free"`
}

// coverDate reads the date of a cover: a day the lesson is held on, today or later.
func coverDate(s string, l lesson, now time.Time) (time.Time, error) {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return d, invalid("Give the date as, for example, 2026-03-10.")
	}
	if (int(d.Weekday())+6)%7 != l.Day {
		return d, invalid("That date isn't on the lesson's day.")
	}
	if schoolday.DaysSince(d, now) > 0 {
		return d, invalid("That lesson has already been. Choose a date from today on.")
	}
	return d, nil
}

// substitutesFor are the school's teachers free for the lesson on the date, those who teach its subject first, each
// with the subjects they teach and how long they are free around it.
func substitutesFor(ctx context.Context, tx pgx.Tx, school int64, wk schoolWeek, l lesson, date time.Time) ([]substituteJSON, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name FROM accounts_user u WHERE u.id IN (
		  SELECT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND status = 'active' AND role = ANY($2))
		ORDER BY u.full_name, u.id`, school, roles.Teachers)
	if err != nil {
		return nil, fmt.Errorf("the teachers: %w", err)
	}
	staff, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ref])
	if err != nil {
		return nil, fmt.Errorf("the teachers: %w", err)
	}
	busy, err := coveringThen(ctx, tx, school, l, date)
	if err != nil {
		return nil, err
	}
	out := []substituteJSON{}
	for _, t := range staff {
		if (l.Teacher != nil && t.ID == l.Teacher.ID) || slices.Contains(busy, t.ID) || teaching(wk.all, t.ID, l.Day, l.Start, l.End) {
			continue
		}
		out = append(out, substituteJSON{Teacher: t, Subjects: taught(wk.all, t.ID), Free: freeAround(wk, t.ID, l)})
	}
	slices.SortStableFunc(out, func(a, b substituteJSON) int { return suitability(wk.all, l, b) - suitability(wk.all, l, a) })
	return out[:min(len(out), maxSubstitutes)], nil
}

// suitability ranks a substitute for l: one who teaches its subject, then one who teaches its class, then one with
// any lessons, then the rest.
func suitability(all []lesson, l lesson, s substituteJSON) int {
	switch {
	case l.what() != "" && slices.Contains(s.Subjects, l.what()):
		return 3
	case slices.ContainsFunc(all, func(o lesson) bool {
		return o.Class.ID == l.Class.ID && o.Teacher != nil && o.Teacher.ID == s.Teacher.ID
	}):
		return 2
	case len(s.Subjects) > 0:
		return 1
	}
	return 0
}

// coveringThen are the teachers already covering another lesson that overlaps l on the date.
func coveringThen(ctx context.Context, tx pgx.Tx, school int64, l lesson, date time.Time) ([]int64, error) {
	rows, err := tx.Query(ctx, `SELECT c.teacher_id FROM school_timetable_covers c JOIN scheduling_timetableslot s ON s.id = c.slot_id
		WHERE s.institution_id = $1 AND c.on_date = $2 AND s.id <> $3
		  AND s.start_time < make_time($5 / 60, $5 % 60, 0) AND make_time($4 / 60, $4 % 60, 0) < s.end_time`, school, date, l.ID, l.Start, l.End)
	if err != nil {
		return nil, fmt.Errorf("the covers then: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func teaching(all []lesson, teacher int64, day, start, end int) bool {
	return slices.ContainsFunc(all, func(o lesson) bool {
		return o.Teacher != nil && o.Teacher.ID == teacher && o.Day == day && o.Start < end && start < o.End
	})
}

func taught(all []lesson, teacher int64) []string {
	out := []string{}
	for _, l := range all {
		if l.Teacher != nil && l.Teacher.ID == teacher && l.what() != "" && !slices.Contains(out, l.what()) {
			out = append(out, l.what())
		}
	}
	slices.Sort(out)
	return out
}

// freeAround is the run of the day's periods around l in which the teacher teaches nothing.
func freeAround(wk schoolWeek, teacher int64, l lesson) periodJSON {
	i := slices.IndexFunc(wk.day, func(p period) bool { return p.Start <= l.Start && l.Start < p.End })
	if i < 0 {
		return periodJSON{hhmm(l.Start), hhmm(l.End), ""}
	}
	free := func(p period) bool { return !teaching(wk.all, teacher, l.Day, p.Start, p.End) }
	first, last := i, i
	for first > 0 && free(wk.day[first-1]) {
		first--
	}
	for last < len(wk.day)-1 && free(wk.day[last+1]) {
		last++
	}
	return periodJSON{hhmm(wk.day[first].Start), hhmm(wk.day[last].End), ""}
}

func (h *Handler) substitutes(w http.ResponseWriter, r *http.Request) {
	v, err := h.leader(r)
	var out []substituteJSON
	if err == nil {
		err = h.read(r.Context(), func(tx pgx.Tx) error {
			wk, l, err := lessonWeek(r.Context(), tx, v.school, pathID(r))
			if err != nil {
				return err
			}
			date, err := coverDate(r.URL.Query().Get("date"), l, time.Now())
			if err != nil {
				return err
			}
			out, err = substitutesFor(r.Context(), tx, v.school, wk, l, date)
			return err
		})
	}
	if err != nil {
		answer(w, "substitutes", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"substitutes": out})
}

var errBusy = refusal{status: http.StatusConflict, code: "busy", detail: "That teacher isn't free for the whole lesson that day."}

// cover records a teacher covering the lesson on a date and tells them.
func (h *Handler) cover(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Teacher int64  `json:"teacher"`
		Date    string `json:"date"`
	}
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the teacher and date as JSON.")
	}
	var out cover
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, l, err := lessonWeek(r.Context(), tx, v.school, pathID(r))
			if err != nil {
				return err
			}
			date, err := coverDate(in.Date, l, time.Now())
			if err != nil {
				return err
			}
			free, err := substitutesFor(r.Context(), tx, v.school, wk, l, date)
			if err != nil {
				return err
			}
			i := slices.IndexFunc(free, func(s substituteJSON) bool { return s.Teacher.ID == in.Teacher })
			if i < 0 {
				return errBusy
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO school_timetable_covers (slot_id, on_date, teacher_id, assigned_by) VALUES ($1, $2, $3, $4)
				ON CONFLICT (slot_id, on_date) DO UPDATE SET teacher_id = excluded.teacher_id, assigned_by = excluded.assigned_by, assigned_at = now()`,
				l.ID, date, in.Teacher, v.id); err != nil {
				return fmt.Errorf("store the cover: %w", err)
			}
			out = cover{Teacher: free[i].Teacher, Date: date.Format(time.DateOnly)}
			return inbox.Notify(r.Context(), dbgen.New(tx), in.Teacher, coverNote(l, date))
		})
	}
	if err != nil {
		answer(w, "cover a lesson", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func coverNote(l lesson, date time.Time) inbox.Note {
	what := l.what()
	if what == "" {
		what = "a lesson"
	}
	where := ""
	if l.Room != nil {
		where = " in " + l.Room.Name
	}
	return inbox.Note{
		Kind:  "timetable_cover",
		Title: fmt.Sprintf("You're covering %s for %s", what, l.Class.Name),
		Body:  strings.TrimSpace(fmt.Sprintf("%s, %s to %s%s.", date.Format("Mon 2 Jan"), hhmm(l.Start), hhmm(l.End), where)),
		Link:  "/teach/calendar",
	}
}
