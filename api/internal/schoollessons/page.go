package schoollessons

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Share is how many of how many.
type Share struct {
	Done int `json:"done"`
	Of   int `json:"of"`
}

func (s Share) plus(done, of int) Share { return Share{s.Done + done, s.Of + of} }

// Figures count lessons, for the school or one teacher.
type Figures struct {
	Scheduled int `json:"scheduled"`
	Upcoming  int `json:"upcoming"`
	Cancelled int `json:"cancelled"`
	Missed    int `json:"missed"`
	// Now is the lessons running, and Waiting those of them whose teacher hasn't come.
	Now     int `json:"now"`
	Waiting int `json:"waiting"`
	// Held is the lessons held out of those due: running with their teacher, held or missed.
	Held Share `json:"held"`
	// Completed is the lessons held whose recording is long enough to complete them.
	Completed int `json:"completed"`
	// OnTime is the lessons the teacher opened on time, of those Maple knows the time of.
	OnTime Share `json:"on_time"`
	// Attendance is the learners who came, of those expected, at the lessons Maple can count.
	Attendance Share `json:"attendance"`
	// LearnersOnTime is the learners who came on time, of those who came.
	LearnersOnTime Share `json:"learners_on_time"`
	// Unmarked is the lessons held whose register nobody has taken.
	Unmarked int `json:"unmarked"`
}

func (f Figures) plus(l Lesson) Figures {
	f.Scheduled++
	switch l.State {
	case stateUpcoming:
		f.Upcoming++
	case stateCancelled:
		f.Cancelled++
	case stateWaiting:
		f.Now++
		f.Waiting++
	case stateLive:
		f.Now++
		f.Held = f.Held.plus(1, 1)
	case stateHeld, stateCompleted:
		f.Held = f.Held.plus(1, 1)
		if l.State == stateCompleted {
			f.Completed++
		}
		if !l.Register {
			f.Unmarked++
		}
	case stateMissed:
		f.Missed++
		f.Held = f.Held.plus(0, 1)
	}
	if l.TeacherJoinedAt != nil && l.State != stateCancelled {
		f.OnTime = f.OnTime.plus(1, 1)
		if l.lateTeacher() {
			f.OnTime.Done--
		}
	}
	if l.counted() {
		f.Attendance = f.Attendance.plus(l.Attended, l.Expected)
		f.LearnersOnTime = f.LearnersOnTime.plus(l.Attended-l.Late, l.Attended)
	}
	return f
}

// Teacher is one teacher's row.
type Teacher struct {
	Ref
	PhotoURL string `json:"photo_url"`
	// Classes are the teacher's classes with learners, or with a lesson in the span.
	Classes []Ref `json:"classes"`
	Figures
}

// Bucket is one day of a week, or one week of a longer span.
type Bucket struct {
	Start      string `json:"start"` // YYYY-MM-DD in Kampala
	Held       int    `json:"held"`
	Missed     int    `json:"missed"`
	Attendance Share  `json:"attendance"`
}

// Page is GET /api/v1/schools/{school}/lessons/.
type Page struct {
	School string `json:"school"`
	Period string `json:"period"`
	Back   int    `json:"back"`
	Start  string `json:"start"`
	End    string `json:"end"` // the last day, included
	// Term is the school's term, or "" when it has none to show.
	Term     string    `json:"term"`
	Totals   Figures   `json:"totals"`
	Trend    []Bucket  `json:"trend"`
	Teachers []Teacher `json:"teachers"`
	Classes  []Ref     `json:"classes"`
	Lessons  []Lesson  `json:"lessons"`
	Count    int       `json:"count"`
	Page     int       `json:"page"`
	PageSize int       `json:"page_size"`
}

func (h *Handler) load(ctx context.Context, school int64, period string, back int, f filter) (Page, error) {
	now := h.now()
	out := Page{Period: period, Back: back, Page: f.page, PageSize: f.size}
	if err := h.pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&out.School); err != nil {
		return Page{}, fmt.Errorf("the school: %w", err)
	}
	term, in, err := h.term(ctx, school, now)
	if err != nil {
		return Page{}, err
	}
	out.Term = term
	switch {
	case period != periodTerm:
		in = spanOf(period, now, back)
	case term == "":
		return Page{}, errNoTerm
	}
	out.Start, out.End = in.start.Format(time.DateOnly), in.end.AddDate(0, 0, -1).Format(time.DateOnly)
	all, err := h.lessons(ctx, school, in, now)
	if err != nil {
		return Page{}, err
	}
	for _, l := range all {
		out.Totals = out.Totals.plus(l)
	}
	out.Trend, out.Classes = trendOf(all, period, in), classesOf(all)
	if out.Teachers, err = h.teachers(ctx, school, in, all); err != nil {
		return Page{}, err
	}
	out.Lessons, out.Count = pageOf(all, f, now)
	return out, nil
}

// pageOf is the filtered list's page: the lessons that have begun, the latest first, then those still to come.
func pageOf(all []Lesson, f filter, now time.Time) ([]Lesson, int) {
	kept := []Lesson{}
	for _, l := range all {
		if (f.teacher == 0 || l.Teacher.ID == f.teacher) && (f.class == 0 || l.Class.ID == f.class) && (f.state == "" || l.State == f.state) {
			kept = append(kept, l)
		}
	}
	slices.SortStableFunc(kept, func(a, b Lesson) int {
		begunA, begunB := !a.StartsAt.After(now), !b.StartsAt.After(now)
		switch {
		case begunA && begunB:
			return b.StartsAt.Compare(a.StartsAt)
		case begunA:
			return -1
		case begunB:
			return 1
		}
		return a.StartsAt.Compare(b.StartsAt)
	})
	from := min((f.page-1)*f.size, len(kept))
	return kept[from:min(from+f.size, len(kept))], len(kept)
}

// trendOf counts a week by its days and a month or term by its weeks; a day has no trend.
func trendOf(all []Lesson, period string, in span) []Bucket {
	out := []Bucket{}
	if period == periodDay {
		return out
	}
	step, startOf := 7, monday
	if period == periodWeek {
		step, startOf = 1, midnight
	}
	at := map[string]int{}
	for day := startOf(in.start); day.Before(in.end); day = day.AddDate(0, 0, step) {
		key := day.Format(time.DateOnly)
		at[key] = len(out)
		out = append(out, Bucket{Start: key})
	}
	for _, l := range all {
		b := &out[at[startOf(l.StartsAt).Format(time.DateOnly)]]
		f := Figures{}.plus(l)
		b.Held += f.Held.Done
		b.Missed += f.Missed
		b.Attendance = b.Attendance.plus(f.Attendance.Done, f.Attendance.Of)
	}
	return out
}

func classesOf(all []Lesson) []Ref {
	out := []Ref{}
	for _, l := range all {
		if !slices.Contains(out, l.Class) {
			out = append(out, l.Class)
		}
	}
	slices.SortFunc(out, func(a, b Ref) int { return cmp.Or(cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID)) })
	return out
}

// teaching is one class and who teaches it.
type teaching struct{ class, teacher Ref }

// taught is the school's classes with learners that hadn't ended when the span began.
func (h *Handler) taught(ctx context.Context, school int64, in span) ([]teaching, error) {
	rows, err := h.pool.Query(ctx, `SELECT c.id, c.title, u.id, u.full_name FROM classes_class c JOIN accounts_user u ON u.id = c.teacher_id
		WHERE c.institution_id = $1 AND (c.ends_on IS NULL OR c.ends_on >= $2::date)
		  AND EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
		ORDER BY c.title, c.id`, school, in.start.Format(time.DateOnly))
	if err != nil {
		return nil, fmt.Errorf("the school's classes: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (teaching, error) {
		var t teaching
		err := row.Scan(&t.class.ID, &t.class.Name, &t.teacher.ID, &t.teacher.Name)
		return t, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the school's classes: %w", err)
	}
	return list, nil
}

// teachers is everyone who teaches a class of the school's, whoever missed the most lessons first and those who
// scheduled none last.
func (h *Handler) teachers(ctx context.Context, school int64, in span, all []Lesson) ([]Teacher, error) {
	classes, err := h.taught(ctx, school, in)
	if err != nil {
		return nil, err
	}
	out := rowsOf(classes, all)
	if h.photos == nil || len(out) == 0 {
		return out, nil
	}
	ids := make([]int64, len(out))
	for i, t := range out {
		ids[i] = t.ID
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("sign the teachers' photos: %w", err)
	}
	for i := range out {
		out[i].PhotoURL = links[out[i].ID]
	}
	return out, nil
}

func rowsOf(classes []teaching, all []Lesson) []Teacher {
	out := []Teacher{}
	at := map[int64]int{}
	row := func(t teaching) *Teacher {
		i, ok := at[t.teacher.ID]
		if !ok {
			i = len(out)
			at[t.teacher.ID] = i
			out = append(out, Teacher{Ref: t.teacher, Classes: []Ref{}})
		}
		if !slices.Contains(out[i].Classes, t.class) {
			out[i].Classes = append(out[i].Classes, t.class)
		}
		return &out[i]
	}
	for _, t := range classes {
		row(t)
	}
	for _, l := range all {
		r := row(teaching{l.Class, l.Teacher})
		r.Figures = r.Figures.plus(l)
	}
	none := func(t Teacher) int { return min(t.Scheduled, 1) }
	slices.SortStableFunc(out, func(a, b Teacher) int {
		return cmp.Or(cmp.Compare(b.Missed, a.Missed), cmp.Compare(none(b), none(a)), cmp.Compare(a.Name, b.Name))
	})
	return out
}
