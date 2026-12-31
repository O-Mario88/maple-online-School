package schooltimetable

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxPeriods = 16
	maxLabel   = 40
	maxPerWeek = 40
)

// setPeriods replaces the school day's periods and breaks.
func (h *Handler) setPeriods(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Periods []periodJSON `json:"periods"`
	}
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the periods as JSON.")
	}
	var day []period
	if err == nil {
		day, err = readDay(in.Periods)
	}
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			if _, err := tx.Exec(r.Context(), `DELETE FROM school_timetable_periods WHERE institution_id = $1`, v.school); err != nil {
				return fmt.Errorf("clear the periods: %w", err)
			}
			for _, p := range day {
				if _, err := tx.Exec(r.Context(), `INSERT INTO school_timetable_periods (institution_id, starts, ends, label)
					VALUES ($1, make_time($2 / 60, $2 % 60, 0), make_time($3 / 60, $3 % 60, 0), $4)`, v.school, p.Start, p.End, p.Label); err != nil {
					return fmt.Errorf("store a period: %w", err)
				}
			}
			return nil
		})
	}
	if err != nil {
		answer(w, "set the periods", err)
		return
	}
	out := make([]periodJSON, 0, len(day))
	for _, p := range day {
		out = append(out, periodJSON{hhmm(p.Start), hhmm(p.End), p.Label})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"periods": out})
}

// readDay checks the periods: 1 to 16 of them, each ending after it starts, none overlapping.
func readDay(in []periodJSON) ([]period, error) {
	if len(in) == 0 || len(in) > maxPeriods {
		return nil, invalid(fmt.Sprintf("Give the school day as 1 to %d periods.", maxPeriods))
	}
	out := make([]period, 0, len(in))
	for _, p := range in {
		start, ok1 := clock(p.Start)
		end, ok2 := clock(p.End)
		label := strings.TrimSpace(p.Label)
		switch {
		case !ok1 || !ok2:
			return nil, invalid("Give times as hours and minutes, such as 08:40.")
		case end <= start:
			return nil, invalid("Each period ends after it starts.")
		case len([]rune(label)) > maxLabel:
			return nil, invalid(fmt.Sprintf("Keep a break's name to %d characters.", maxLabel))
		}
		out = append(out, period{start, end, label})
	}
	slices.SortFunc(out, func(a, b period) int { return a.Start - b.Start })
	for i := 1; i < len(out); i++ {
		if out[i].Start < out[i-1].End {
			return nil, invalid("Periods can't overlap.")
		}
	}
	return out, nil
}

// setRequirements replaces a class's periods per week.
func (h *Handler) setRequirements(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Class        int64 `json:"class"`
		Requirements []struct {
			Subject *int64 `json:"subject"`
			Label   string `json:"label"`
			Periods int    `json:"periods"`
			Teacher *int64 `json:"teacher"`
		} `json:"requirements"`
	}
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the periods per week as JSON.")
	}
	var out []requirementJSON
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			if _, _, err := classOf(r.Context(), tx, v.school, in.Class); err != nil {
				return err
			}
			if _, err := tx.Exec(r.Context(), `DELETE FROM school_timetable_requirements WHERE class_id = $1`, in.Class); err != nil {
				return fmt.Errorf("clear the periods per week: %w", err)
			}
			for _, q := range in.Requirements {
				label := strings.TrimSpace(q.Label)
				switch {
				case q.Periods < 0 || q.Periods > maxPerWeek:
					return invalid(fmt.Sprintf("A subject has 0 to %d periods a week.", maxPerWeek))
				case q.Subject == nil && label == "":
					return invalid("Give each period's subject or name.")
				case len([]rune(label)) > maxLabel:
					return invalid(fmt.Sprintf("Keep a period's name to %d characters.", maxLabel))
				}
				if _, _, _, err := named(r.Context(), tx, v.school, q.Subject, q.Teacher, nil); err != nil {
					return err
				}
				if _, err := tx.Exec(r.Context(), `INSERT INTO school_timetable_requirements (class_id, subject_id, label, periods, teacher_id)
					VALUES ($1, $2, $3, $4, NULLIF($5, 0))
					ON CONFLICT (class_id, (coalesce(subject_id, 0)), label) DO UPDATE SET periods = excluded.periods, teacher_id = excluded.teacher_id`,
					in.Class, q.Subject, label, q.Periods, q.Teacher); err != nil {
					return fmt.Errorf("store the periods per week: %w", err)
				}
			}
			reqs, err := requirements(r.Context(), tx, in.Class)
			for _, q := range reqs {
				out = append(out, q.json())
			}
			return err
		})
	}
	if err != nil {
		answer(w, "set the periods per week", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"requirements": out})
}

// usualRoom is where the class has the requirement's periods, else where it most often is, else nowhere.
func usualRoom(all []lesson, class int64, q requirement) *ref {
	var best *ref
	for _, pass := range []bool{true, false} {
		count := map[int64]int{}
		for _, l := range all {
			if l.Class.ID != class || l.Room == nil || (pass && !q.is(l)) {
				continue
			}
			count[l.Room.ID]++
			if best == nil || count[l.Room.ID] > count[best.ID] {
				best = l.Room
			}
		}
		if best != nil {
			return best
		}
	}
	return nil
}

type placeIn struct {
	Term    int64  `json:"term"`
	Class   int64  `json:"class"`
	Subject int64  `json:"subject"`
	Label   string `json:"label"`
}

// placeNeeded places up to n of the class's periods of a requirement, and says how many it placed.
func placeNeeded(ctx context.Context, tx pgx.Tx, school int64, wk *schoolWeek, class ref, classTeacher *ref, q requirement, n int) ([]lesson, error) {
	var out []lesson
	teacher := q.Teacher
	if teacher == nil {
		teacher = classTeacher
	}
	for range n {
		l, err := wk.place(lesson{Class: class, Subject: q.Subject, Label: q.Label, Teacher: teacher, Room: usualRoom(wk.all, class.ID, q)}, 0, 0, nil)
		if err != nil {
			return out, err
		}
		if l, err = stored(ctx, tx, school, wk.term, l); err != nil {
			return out, err
		}
		wk.all = append(wk.all, l)
		out = append(out, l)
	}
	return out, nil
}

// schedule places one of a class's unscheduled periods of a subject.
func (h *Handler) schedule(w http.ResponseWriter, r *http.Request) {
	var in placeIn
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the class and subject as JSON.")
	}
	var out []lesson
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, class, classTeacher, reqs, err := planning(r.Context(), tx, v.school, in)
			if err != nil {
				return err
			}
			i := slices.IndexFunc(reqs, func(q requirement) bool {
				if q.Subject != nil {
					return q.Subject.ID == in.Subject
				}
				return in.Subject == 0 && q.Label == in.Label
			})
			if i < 0 || reqs[i].Periods-wk.placed(class.ID, reqs[i]) <= 0 {
				return invalid("That subject has no periods left to place for the class.")
			}
			out, err = placeNeeded(r.Context(), tx, v.school, &wk, class, classTeacher, reqs[i], 1)
			return err
		})
	}
	if err != nil {
		answer(w, "schedule a subject", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out[0].json())
}

// planning is what placing a class's periods needs: the week, the class and its teacher, and its periods per week.
func planning(ctx context.Context, tx pgx.Tx, school int64, in placeIn) (schoolWeek, ref, *ref, []requirement, error) {
	wk, err := load(ctx, tx, school, in.Term)
	if err != nil {
		return wk, ref{}, nil, nil, err
	}
	class, teacher, err := classOf(ctx, tx, school, in.Class)
	if err != nil {
		return wk, class, nil, nil, err
	}
	takes, err := taken(ctx, tx, school, class.ID)
	if err != nil {
		return wk, class, nil, nil, err
	}
	reqs, err := needs(ctx, tx, class.ID, takes)
	return wk, class, teacher, reqs, err
}

// autoSchedule places every unscheduled period of a class it can.
func (h *Handler) autoSchedule(w http.ResponseWriter, r *http.Request) {
	var in placeIn
	v, err := h.leader(r)
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the class as JSON.")
	}
	placed, left := []lessonJSON{}, 0
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, class, classTeacher, reqs, err := planning(r.Context(), tx, v.school, in)
			if err != nil {
				return err
			}
			for _, q := range reqs {
				need := q.Periods - wk.placed(class.ID, q)
				if need <= 0 {
					continue
				}
				got, err := placeNeeded(r.Context(), tx, v.school, &wk, class, classTeacher, q, need)
				if err != nil && !errors.Is(err, errNoFreePeriod) {
					return err
				}
				for _, l := range got {
					placed = append(placed, l.json())
				}
				left += need - len(got)
			}
			return nil
		})
	}
	if err != nil {
		answer(w, "auto-schedule", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"placed": len(placed), "left": left, "lessons": placed})
}

var errNoConflict = refusal{status: http.StatusNotFound, code: "not_found", detail: "That lesson doesn't collide with another."}

// resolve moves the later of two colliding lessons: to a free room at the same time when only the room collides,
// otherwise to the next period where its class, teacher and a room are free.
func (h *Handler) resolve(w http.ResponseWriter, r *http.Request) {
	v, err := h.leader(r)
	var out lesson
	if err == nil {
		err = h.change(r.Context(), v.school, func(tx pgx.Tx) error {
			wk, l, err := lessonWeek(r.Context(), tx, v.school, pathID(r))
			if err != nil {
				return err
			}
			i := slices.IndexFunc(wk.conflicts(), func(c conflictJSON) bool { return c.Lesson.ID == l.ID })
			if i < 0 {
				return errNoConflict
			}
			rs, err := rooms(r.Context(), tx, v.school)
			if err != nil {
				return err
			}
			options := roomsLike(rs, l.Room)
			if out, err = wk.place(l, l.Day, l.Start, options); err != nil {
				return err
			}
			out, err = stored(r.Context(), tx, v.school, wk.term, out)
			return err
		})
	}
	if err != nil {
		answer(w, "resolve a conflict", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out.json())
}

// roomsLike are the school's rooms, those named like room (Lab 2 for Lab 1) first.
func roomsLike(all []roomJSON, room *ref) []ref {
	out := make([]ref, 0, len(all))
	for _, r := range all {
		out = append(out, ref{r.ID, r.Name})
	}
	if room == nil {
		return out
	}
	kind := strings.Fields(room.Name + " ")[0]
	slices.SortStableFunc(out, func(a, b ref) int {
		ka, kb := strings.HasPrefix(a.Name, kind), strings.HasPrefix(b.Name, kind)
		switch {
		case ka == kb:
			return 0
		case ka:
			return -1
		}
		return 1
	})
	return out
}
