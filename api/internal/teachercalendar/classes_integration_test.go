package teachercalendar

import (
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTheCalendarNamesTheTeachersClassesAndTheirLiveClasses(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.now = func() time.Time { return time.Date(2026, 10, 26, 7, 0, 0, 0, kampala) }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	school := w.School("Calendar School")
	teacher, colleague := w.Person("teacher", "subject_teacher", school), w.Person("teacher", "subject_teacher", school)
	class := w.Class(school, teacher)
	w.Class(school, colleague)
	for range 2 {
		w.Enrol(class, w.Person("student", "student", school))
	}
	start := time.Date(2026, 10, 27, 16, 0, 0, 0, kampala)
	if _, err := w.Pool.Exec(t.Context(), `WITH l AS (INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
		VALUES ('Percentages live', 'published', $2, now(), $1) RETURNING id)
		INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		SELECT 'https://meet.google.com/abc-defg-hij', 'google_meet', $2, 60, 100, 0, 'scheduled', 'none', id FROM l`, class, start); err != nil {
		t.Fatal(err)
	}

	_, body := w.Call(teacher, http.MethodGet, pathCalendar, nil)
	classes, _ := body["classes"].([]any)
	if len(classes) != 1 || testkit.ID(classes[0].(map[string]any)) != class || classes[0].(map[string]any)["learners"] != 2.0 {
		t.Fatalf("their own class only, with its learners: %v", body["classes"])
	}
	events, _ := body["events"].([]any)
	if len(events) != 1 {
		t.Fatalf("one live class: %v", events)
	}
	live, _ := events[0].(map[string]any)["live"].(map[string]any)
	if live["title"] != "Percentages live" || live["learners"] != 2.0 || live["class_name"] == "" {
		t.Fatalf("what the class is: %v", events[0])
	}

	taken := func(from time.Time, except string) string {
		t.Helper()
		what, err := Taken(t.Context(), w.Pool, teacher, from, from.Add(time.Hour), except)
		if err != nil {
			t.Fatal(err)
		}
		return what
	}
	if taken(start.Add(30*time.Minute), "") == "" || taken(start.Add(time.Hour), "") != "" || taken(start, events[0].(map[string]any)["id"].(string)) != "" {
		t.Errorf("taken while the class runs, free after it, and never by itself")
	}
}
