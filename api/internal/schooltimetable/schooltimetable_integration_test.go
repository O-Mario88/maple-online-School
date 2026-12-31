package schooltimetable_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schooltimetable"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, head, a, b, c, outsider int64
	p, q, term                      int64
	r1, r2, lab                     int64
	eng, maths, art                 int64
}

func scalar[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// photos gives every teacher a photo link named after them.
type photos struct{}

func (photos) Links(_ context.Context, users []int64) (map[int64]string, error) {
	out := map[int64]string{}
	for _, u := range users {
		out[u] = fmt.Sprintf("photo-%d", u)
	}
	return out, nil
}

// setup gives a school with its head, three teachers (A teaches class P, B class Q), a term, three rooms, three
// subjects, and a teacher at another school.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	schooltimetable.NewHandler(w.Pool, w.Auth.RequireUser).WithPhotos(photos{}).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Timetable School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.a = w.Person("teacher", "class_teacher", s.school)
	s.b = w.Person("teacher", "subject_teacher", s.school)
	s.c = w.Person("teacher", "subject_teacher", s.school)
	s.outsider = w.Person("teacher", "headteacher", w.School("Another Timetable School"))
	s.p, s.q = w.Class(s.school, s.a), w.Class(s.school, s.b)
	s.term = w.Term(s.school)
	room := func(name string) int64 {
		return scalar[int64](t, w, `INSERT INTO scheduling_room (name, capacity, is_active, institution_id) VALUES ($1, 40, true, $2) RETURNING id`, name, s.school)
	}
	s.r1, s.r2, s.lab = room("Room 1"), room("Room 2"), room("Lab 1")
	subject := func(name string) int64 {
		return scalar[int64](t, w, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("%s %d", name, s.school))
	}
	s.eng, s.maths, s.art = subject("English"), subject("Mathematics"), subject("Art")
	t.Cleanup(func() {
		ctx := context.Background()
		if _, err := w.Pool.Exec(ctx, `DELETE FROM scheduling_timetableslot WHERE institution_id = $1`, s.school); err != nil {
			t.Errorf("cleanup lessons: %v", err)
		}
		if _, err := w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, []int64{s.eng, s.maths, s.art}); err != nil {
			t.Errorf("cleanup subjects: %v", err)
		}
	})
	return s
}

func (s world) path(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/timetable/%s", s.school, rest)
}

func (s world) call(t *testing.T, method, rest string, body any, want int) map[string]any {
	t.Helper()
	code, out := s.Call(s.head, method, s.path(rest), body)
	if code != want {
		t.Fatalf("%s %s: want %d, got %d %v", method, rest, want, code, out)
	}
	return out
}

func (s world) days(t *testing.T, periods ...[3]string) {
	t.Helper()
	list := make([]map[string]any, 0, len(periods))
	for _, p := range periods {
		list = append(list, map[string]any{"start": p[0], "end": p[1], "label": p[2]})
	}
	s.call(t, http.MethodPut, "periods/", map[string]any{"periods": list}, http.StatusOK)
}

// slot stores a lesson as imported data would, without the API's collision check.
func (s world) slot(t *testing.T, class, subject, teacher, room int64, day int, start, end string) int64 {
	t.Helper()
	return scalar[int64](t, s.World, `INSERT INTO scheduling_timetableslot (day_of_week, start_time, end_time, is_active, is_draft,
		  assigned_class_id, institution_id, room_id, teacher_id, term_id, subject_id)
		VALUES ($1, $2::time, $3::time, true, false, $4, $5, $6, $7, $8, $9) RETURNING id`, day, start, end, class, s.school, room, teacher, s.term, subject)
}

func list(m map[string]any, key string) []map[string]any {
	raw, _ := m[key].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, x := range raw {
		out = append(out, x.(map[string]any))
	}
	return out
}

func name(m map[string]any, key string) string {
	x, _ := m[key].(map[string]any)
	n, _ := x["name"].(string)
	return n
}

func id(m map[string]any, key string) int64 {
	x, _ := m[key].(map[string]any)
	return testkit.ID(x)
}

func TestALeaderSetsTheDayAndBuildsTheClassWeek(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.a, http.MethodGet, s.path(""), nil); code != http.StatusForbidden {
		t.Fatalf("a teacher opens the school timetable: want 403, got %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path(""), nil); code != http.StatusForbidden {
		t.Fatalf("another school's head: want 403, got %d", code)
	}
	if code, out := s.Call(s.head, http.MethodPut, s.path("periods/"), map[string]any{"periods": []map[string]any{
		{"start": "08:00", "end": "09:00"}, {"start": "08:30", "end": "09:30"},
	}}); code != http.StatusBadRequest {
		t.Fatalf("overlapping periods: want 400, got %d %v", code, out)
	}
	s.days(t, [3]string{"08:00", "08:40", ""}, [3]string{"08:40", "09:20", ""}, [3]string{"09:20", "09:40", "Break"}, [3]string{"09:40", "10:20", ""})

	lesson := map[string]any{"class": s.p, "subject": s.eng, "teacher": s.a, "room": s.r1, "day": 0, "start": "08:00", "end": "08:40"}
	first := s.call(t, http.MethodPost, "lessons/", lesson, http.StatusCreated)
	if name(first, "subject") == "" || id(first, "teacher") != s.a || id(first, "room") != s.r1 {
		t.Fatalf("the lesson: %v", first)
	}
	clash := map[string]any{"class": s.q, "subject": s.maths, "teacher": s.a, "day": 0, "start": "08:00", "end": "08:40"}
	if code, out := s.Call(s.head, http.MethodPost, s.path("lessons/"), clash); code != http.StatusConflict || out["code"] != "clash" {
		t.Fatalf("the teacher twice at once: want 409 clash, got %d %v", code, out)
	}
	library := s.call(t, http.MethodPost, "lessons/", map[string]any{"class": s.p, "label": "Library", "day": 4, "start": "09:40", "end": "10:20"}, http.StatusCreated)
	if library["label"] != "Library" || library["subject"] != nil || id(library, "teacher") != s.a {
		t.Fatalf("a Library period with no subject, taught by the class teacher: %v", library)
	}
	s.call(t, http.MethodDelete, fmt.Sprintf("lessons/%d/", testkit.ID(library)), nil, http.StatusNoContent)
	if code, _ := s.Call(s.head, http.MethodPost, s.path("lessons/"), map[string]any{"class": s.p, "day": 0, "start": "08:40", "end": "09:20"}); code != http.StatusBadRequest {
		t.Fatalf("a lesson with neither subject nor name: want 400, got %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path("lessons/"), map[string]any{"class": s.p, "subject": s.eng, "day": 0, "start": "09:20", "end": "09:40"}); code != http.StatusBadRequest {
		t.Fatalf("a lesson in the break: want 400, got %d", code)
	}

	page := s.call(t, http.MethodGet, fmt.Sprintf("?class=%d&week=2027-03-03", s.p), nil, http.StatusOK)
	if len(list(page, "periods")) != 4 || len(list(page, "lessons")) != 1 || len(list(page, "classes")) != 2 || len(list(page, "terms")) != 1 {
		t.Fatalf("the page: %v", page)
	}
	if testkit.ID(page["class"].(map[string]any)) != s.p {
		t.Fatalf("the class shown: %v", page["class"])
	}
	week := page["week"].(map[string]any)
	if week["start"] != "2027-03-01" || len(week["days"].([]any)) != 5 {
		t.Fatalf("the week from Monday: %v", week)
	}

	moved := s.call(t, http.MethodPatch, fmt.Sprintf("lessons/%d/", testkit.ID(first)), map[string]any{"room": s.r2, "day": 1}, http.StatusOK)
	if id(moved, "room") != s.r2 || moved["day"] != float64(1) || moved["start"] != "08:00" {
		t.Fatalf("moved: %v", moved)
	}
	other := s.call(t, http.MethodPost, "lessons/", map[string]any{"class": s.q, "subject": s.maths, "teacher": s.b, "room": s.r1, "day": 1, "start": "08:40", "end": "09:20"}, http.StatusCreated)
	if code, out := s.Call(s.head, http.MethodPatch, s.path(fmt.Sprintf("lessons/%d/", testkit.ID(other))), map[string]any{"room": s.r2, "start": "08:00", "end": "08:40"}); code != http.StatusConflict {
		t.Fatalf("moving into a booked room: want 409, got %d %v", code, out)
	}

	copied := s.call(t, http.MethodPost, fmt.Sprintf("lessons/%d/duplicate/", testkit.ID(first)), nil, http.StatusCreated)
	if copied["day"] != float64(0) || copied["start"] != "08:00" || id(copied, "teacher") != s.a {
		t.Fatalf("the copy goes to the class's first free period: %v", copied)
	}
	s.call(t, http.MethodDelete, fmt.Sprintf("lessons/%d/", testkit.ID(copied)), nil, http.StatusNoContent)
	if n := len(list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK), "lessons")); n != 1 {
		t.Fatalf("after the delete the class has %d lessons", n)
	}
}

func TestUnscheduledPeriodsArePlacedWithoutCollisions(t *testing.T) {
	s := setup(t)
	s.days(t, [3]string{"08:00", "08:40", ""}, [3]string{"08:40", "09:20", ""})
	s.call(t, http.MethodPut, "requirements/", map[string]any{"class": s.p, "requirements": []map[string]any{
		{"subject": s.art, "periods": 3, "teacher": s.b}, {"subject": s.eng, "periods": 1}, {"label": "Guidance", "periods": 1},
	}}, http.StatusOK)
	s.slot(t, s.p, s.art, s.b, s.r1, 0, "08:00", "08:40")
	s.slot(t, s.q, s.maths, s.b, s.r2, 0, "08:40", "09:20")

	page := s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK)
	left := map[string]float64{}
	for _, u := range list(page, "unscheduled") {
		left[name(u, "subject")+u["label"].(string)] = u["periods"].(float64)
	}
	if left[fmt.Sprintf("Art %d", s.school)] != 2 || left[fmt.Sprintf("English %d", s.school)] != 1 || left["Guidance"] != 1 {
		t.Fatalf("unscheduled: %v", page["unscheduled"])
	}
	if first := list(page, "unscheduled")[0]; name(first, "subject") != fmt.Sprintf("Art %d", s.school) {
		t.Fatalf("the subject with most periods a week comes first: %v", page["unscheduled"])
	}
	if faces := page["photos"].(map[string]any); faces[fmt.Sprint(s.b)] != fmt.Sprintf("photo-%d", s.b) {
		t.Fatalf("the teachers' photos: %v", page["photos"])
	}

	placed := s.call(t, http.MethodPost, "schedule/", map[string]any{"class": s.p, "subject": s.art}, http.StatusCreated)
	if placed["day"] != float64(1) || placed["start"] != "08:00" || id(placed, "teacher") != s.b || id(placed, "room") != s.r1 {
		t.Fatalf("Art goes to Tuesday 8:00, as its teacher is busy on Monday 8:40: %v", placed)
	}
	auto := s.call(t, http.MethodPost, "auto-schedule/", map[string]any{"class": s.p}, http.StatusOK)
	if auto["placed"] != float64(3) || auto["left"] != float64(0) {
		t.Fatalf("auto-schedule: %v", auto)
	}
	if n := len(list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK), "unscheduled")); n != 0 {
		t.Fatalf("%d subjects still unscheduled", n)
	}
	teacherA := scalar[int64](t, s.World, `SELECT teacher_id FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND subject_id = $2`, s.p, s.eng)
	if teacherA != s.a {
		t.Fatalf("English is taught by the class teacher, got %d", teacherA)
	}
	if n := scalar[int](t, s.World, `SELECT count(*) FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND label = 'Guidance' AND subject_id IS NULL AND is_active`, s.p); n != 1 {
		t.Fatalf("Guidance, a period with no curriculum subject, is placed once, got %d", n)
	}

	s.call(t, http.MethodPut, "requirements/", map[string]any{"class": s.p, "requirements": []map[string]any{{"subject": s.art, "periods": 20, "teacher": s.b}}}, http.StatusOK)
	full := s.call(t, http.MethodPost, "auto-schedule/", map[string]any{"class": s.p}, http.StatusOK)
	if full["left"].(float64) == 0 {
		t.Fatalf("a full week can't take 20 periods of Art: %v", full)
	}
	if code, out := s.Call(s.head, http.MethodPost, s.path("schedule/"), map[string]any{"class": s.p, "subject": s.art}); code != http.StatusConflict || out["code"] != "no_free_period" {
		t.Fatalf("no free period: want 409, got %d %v", code, out)
	}
}

func TestConflictsAreFoundAndResolved(t *testing.T) {
	s := setup(t)
	s.days(t, [3]string{"10:20", "11:00", ""}, [3]string{"11:00", "11:40", ""})
	s.slot(t, s.p, s.eng, s.c, s.lab, 2, "10:20", "11:00")
	later := s.slot(t, s.q, s.eng, s.c, s.lab, 2, "10:20", "11:00")

	conflicts := list(s.call(t, http.MethodGet, "", nil, http.StatusOK), "conflicts")
	if len(conflicts) != 1 || testkit.ID(conflicts[0]["lesson"].(map[string]any)) != later || conflicts[0]["kind"] != "teacher" {
		t.Fatalf("conflicts: %v", conflicts)
	}
	moved := s.call(t, http.MethodPost, fmt.Sprintf("conflicts/%d/resolve/", later), nil, http.StatusOK)
	if moved["day"] != float64(2) || moved["start"] != "11:00" {
		t.Fatalf("the later lesson moves to the teacher's next free period: %v", moved)
	}
	if n := len(list(s.call(t, http.MethodGet, "", nil, http.StatusOK), "conflicts")); n != 0 {
		t.Fatalf("%d conflicts left", n)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path(fmt.Sprintf("conflicts/%d/resolve/", later)), nil); code != http.StatusNotFound {
		t.Fatalf("resolving a lesson with no conflict: want 404, got %d", code)
	}
}

func TestASubstituteCoversALessonOnADate(t *testing.T) {
	s := setup(t)
	s.days(t, [3]string{"08:00", "08:40", ""}, [3]string{"08:40", "09:20", ""}, [3]string{"09:20", "10:00", ""})
	lesson := s.slot(t, s.p, s.eng, s.a, s.r1, 0, "08:00", "08:40")
	s.slot(t, s.q, s.maths, s.b, s.r2, 0, "09:20", "10:00")
	s.slot(t, s.q, s.eng, s.c, s.r2, 0, "08:00", "08:40")

	// D teaches the class on Tuesday; E teaches nothing. Those teaching the subject come first, then the class's
	// teachers, then anyone with lessons, then the rest.
	d := s.Person("teacher", "subject_teacher", s.school)
	e := s.Person("teacher", "subject_teacher", s.school)
	s.slot(t, s.p, s.art, d, s.r2, 1, "08:00", "08:40")
	s.slot(t, s.q, s.eng, s.b, s.r2, 1, "08:40", "09:20")

	subs := list(s.call(t, http.MethodGet, fmt.Sprintf("lessons/%d/substitutes/?date=2038-03-01", lesson), nil, http.StatusOK), "substitutes")
	if len(subs) != 3 || id(subs[0], "teacher") != s.b || id(subs[1], "teacher") != d || id(subs[2], "teacher") != e {
		t.Fatalf("B (teaches English), D (teaches the class), E: %v", subs)
	}
	free := subs[0]["free"].(map[string]any)
	if free["start"] != "08:00" || free["end"] != "09:20" || len(subs[0]["subjects"].([]any)) != 2 {
		t.Fatalf("B's free time and subjects: %v", subs[0])
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path(fmt.Sprintf("lessons/%d/substitutes/?date=2038-03-02", lesson)), nil); code != http.StatusBadRequest {
		t.Fatalf("a Tuesday for a Monday lesson: want 400, got %d", code)
	}
	past := map[string]any{"teacher": s.b, "date": "2026-03-02"}
	if code, _ := s.Call(s.head, http.MethodPost, s.path(fmt.Sprintf("lessons/%d/covers/", lesson)), past); code != http.StatusBadRequest {
		t.Fatalf("cover for a lesson that has been: want 400, got %d", code)
	}
	if code, _ := s.Call(s.head, http.MethodPost, s.path(fmt.Sprintf("lessons/%d/covers/", lesson)), map[string]any{"teacher": s.c, "date": "2038-03-01"}); code != http.StatusConflict {
		t.Fatalf("a busy teacher covering: want 409, got %d", code)
	}
	s.call(t, http.MethodPost, fmt.Sprintf("lessons/%d/covers/", lesson), map[string]any{"teacher": s.b, "date": "2038-03-01"}, http.StatusCreated)
	if n := s.Notes(s.b, "timetable_cover"); n != 1 {
		t.Fatalf("B is told once, got %d", n)
	}
	covered := list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d&week=2038-03-01", s.p), nil, http.StatusOK), "lessons")
	if len(covered) != 2 || id(covered[0]["cover"].(map[string]any), "teacher") != s.b || covered[1]["cover"] != nil {
		t.Fatalf("the week shows the cover: %v", covered)
	}
	next := list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d&week=2038-03-08", s.p), nil, http.StatusOK), "lessons")
	if next[0]["cover"] != nil {
		t.Fatalf("the next week has no cover: %v", next[0])
	}
}
