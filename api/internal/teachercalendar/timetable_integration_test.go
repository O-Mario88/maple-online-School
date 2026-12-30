package teachercalendar

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTheSchoolsTimetableIsOnItsTeachersCalendars(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.now = func() time.Time { return time.Date(2027, 3, 1, 7, 0, 0, 0, kampala) } // Mon 1 Mar 2027
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	school := w.School("Calendar School")
	teacher := w.Person("teacher", "class_teacher", school)
	other := w.Person("teacher", "subject_teacher", school)
	class, term := w.Class(school, teacher), w.Term(school)
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE scheduling_academicterm SET start_date = '2027-02-01', end_date = '2027-04-30' WHERE id = $1`, term)
	exec(`INSERT INTO scheduling_timetableslot (day_of_week, start_time, end_time, is_active, is_draft, assigned_class_id, institution_id, teacher_id, term_id, label)
		VALUES (0, '08:00', '08:40', true, false, $1, $2, $3, $4, 'Guidance')`, class, school, teacher, term)

	lessons := func(who int64, week string) []map[string]any {
		t.Helper()
		code, body := w.Call(who, http.MethodGet, "/api/v1/teacher/calendar/?week="+week, nil)
		if code != http.StatusOK {
			t.Fatalf("GET calendar = %d %v", code, body)
		}
		out := []map[string]any{}
		for _, e := range body["events"].([]any) {
			if ev := e.(map[string]any); ev["source"] == "timetable" {
				out = append(out, ev)
			}
		}
		return out
	}
	got := lessons(teacher, "2027-03-01")
	if len(got) != 1 || got[0]["title"] != "Guidance" || got[0]["category"] != "school" || got[0]["editable"] != false || got[0]["duration_minutes"] != float64(40) {
		t.Fatalf("Monday's lesson: %v", got)
	}
	if at, err := time.Parse(time.RFC3339, got[0]["starts_at"].(string)); err != nil || !at.Equal(time.Date(2027, 3, 1, 8, 0, 0, 0, kampala)) {
		t.Fatalf("at 8:00 in Kampala: %v", got[0]["starts_at"])
	}
	if n := len(lessons(teacher, "2027-05-10")); n != 0 {
		t.Fatalf("after the term: %d lessons", n)
	}
	if code, out := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
		"title": "Call", "category": "tasks", "starts_at": "2027-03-01T08:15:00+03:00", "duration_minutes": 15,
	}); code != http.StatusConflict {
		t.Fatalf("an event during the lesson: want 409, got %d %v", code, out)
	}

	exec(`INSERT INTO school_timetable_covers (slot_id, on_date, teacher_id)
		SELECT id, '2027-03-01', $2 FROM scheduling_timetableslot WHERE assigned_class_id = $1`, class, other)
	if n := len(lessons(teacher, "2027-03-01")); n != 0 {
		t.Fatalf("a covered lesson leaves the teacher's day: %d", n)
	}
	if n := len(lessons(teacher, "2027-03-08")); n != 1 {
		t.Fatalf("and is back the next week: %d", n)
	}
	if n := len(lessons(other, "2027-03-01")); n != 1 {
		t.Fatalf("the covering teacher has it that day: %d", n)
	}
}
