package teachercalendar

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherCalendarSettingsEventsAndZeroCollision(t *testing.T) {
	w := testkit.New(t)
	fixed := time.Date(2026, 10, 29, 10, 30, 0, 0, kampala) // Thu 29 Oct 2026
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.now = func() time.Time { return fixed }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	// Pure independent teacher (no school membership) and a student.
	teacher := w.Person("teacher", "", 0)
	student := w.Person("student", "", 0)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_profiles WHERE user_id = $1`, teacher)
	})

	// Seed tutor profile so we can verify availability sync.
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, 'Mathematics', 40000, 'UGX', 15, 'https://meet.maple.test/cal-tutor', true)`, teacher); err != nil {
		t.Fatalf("seed tutor profile: %v", err)
	}

	// 1. Default GET works for an independent teacher.
	code, body := w.Call(teacher, http.MethodGet, "/api/v1/teacher/calendar/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET calendar = %d %v", code, body)
	}
	if body["week_start"] != "2026-10-26" || body["today"] != "2026-10-29" {
		t.Errorf("week_start/today = %v / %v", body["week_start"], body["today"])
	}

	// 2. PUT settings updates preferences and syncs tutor_profiles.available.
	code, settings := w.Call(teacher, http.MethodPut, "/api/v1/teacher/calendar/settings/", map[string]any{
		"available_now":   false,
		"timezone":        "Africa/Nairobi (EAT)",
		"session_minutes": 30,
		"daily_hours":     "9:00 AM – 6:00 PM",
		"buffer_minutes":  10,
	})
	if code != http.StatusOK || settings["available_now"] != false || settings["session_minutes"] != float64(30) {
		t.Fatalf("PUT settings = %d %v", code, settings)
	}
	var avail bool
	if err := w.Pool.QueryRow(context.Background(), `SELECT available FROM tutor_profiles WHERE user_id = $1`, teacher).Scan(&avail); err != nil || avail {
		t.Errorf("expected tutor_profiles.available=false, got %v (err=%v)", avail, err)
	}

	// 3. POST creates a weekly recurring event.
	slotStart := time.Date(2026, 10, 29, 11, 0, 0, 0, kampala).Format(time.RFC3339)
	code, created := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
		"title":            "O-Level Mathematics Revision",
		"subtitle":         "Weekly Class",
		"category":         "school",
		"starts_at":        slotStart,
		"duration_minutes": 60,
		"weekly":           true,
		"meeting_link":     "https://meet.maple.test/math-rev",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST event = %d %v", code, created)
	}
	eventID := int64(created["event_id"].(float64))

	// 4. Overlapping POST is rejected with 409 Conflict (zero-collision enforcement).
	clashStart := time.Date(2026, 10, 29, 11, 30, 0, 0, kampala).Format(time.RFC3339)
	code, clash := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
		"title":            "Conflicting Tutoring",
		"category":         "tutoring",
		"starts_at":        clashStart,
		"duration_minutes": 45,
	})
	if code != http.StatusConflict {
		t.Fatalf("expected 409 on overlapping event, got %d %v", code, clash)
	}

	// 5. GET returns the created event, upcoming item, meeting links, and recurring rule.
	code, body2 := w.Call(teacher, http.MethodGet, "/api/v1/teacher/calendar/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET after create = %d %v", code, body2)
	}
	if len(body2["events"].([]any)) != 1 || len(body2["recurring_rules"].([]any)) != 1 || len(body2["upcoming"].([]any)) != 1 {
		t.Errorf("unexpected calendar lists: events=%v rules=%v upcoming=%v", body2["events"], body2["recurring_rules"], body2["upcoming"])
	}

	// 6. DELETE removes the event.
	code, _ = w.Call(teacher, http.MethodDelete, fmt.Sprintf("/api/v1/teacher/calendar/events/%d/", eventID), nil)
	if code != http.StatusNoContent {
		t.Fatalf("DELETE event = %d, want 204", code)
	}

	// 7. Students are forbidden.
	code, _ = w.Call(student, http.MethodGet, "/api/v1/teacher/calendar/", nil)
	if code != http.StatusForbidden {
		t.Errorf("student GET calendar = %d, want 403", code)
	}
}

// Upcoming Sessions are the sessions with people (classes, tutoring and external meetings), five at
// most, each with its subtitle; every event keeps the icon it was saved with.
func TestTeacherCalendarUpcomingSessionsAndIcons(t *testing.T) {
	w := testkit.New(t)
	fixed := time.Date(2026, 10, 26, 7, 0, 0, 0, kampala) // Mon 26 Oct 2026, before the day starts
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.now = func() time.Time { return fixed }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)

	add := func(title, subtitle, category, icon string, day, hour int) {
		t.Helper()
		body := map[string]any{
			"title": title, "subtitle": subtitle, "category": category,
			"starts_at":        time.Date(2026, 10, 26+day, hour, 0, 0, 0, kampala).Format(time.RFC3339),
			"duration_minutes": 60,
		}
		if icon != "" {
			body["icon"] = icon
		}
		if code, out := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", body); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", title, code, out)
		}
	}
	add("Instant Help", "(Available)", "instant", "bolt", 0, 8)
	add("O-Level Mathematics", "Class (School)", "school", "book", 0, 9)
	add("Mark Assignments", "", "tasks", "", 0, 11)
	add("Private Tutoring", "(Adam K.)", "tutoring", "smile", 0, 13)
	add("Content Creation", "(Studio)", "content", "playFill", 0, 15)
	add("Parent Meeting", "(Online)", "instant", "people", 0, 19)
	add("O-Level Science", "Class (School)", "school", "book", 1, 9)
	add("Private Tutoring", "(Mary A.)", "tutoring", "smile", 1, 14)
	add("Teacher Meeting", "", "external", "people", 3, 11)
	add("O-Level Science", "Class (School)", "school", "book", 3, 17)

	code, body := w.Call(teacher, http.MethodGet, "/api/v1/teacher/calendar/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET calendar = %d %v", code, body)
	}
	var got []string
	for _, u := range body["upcoming"].([]any) {
		m := u.(map[string]any)
		got = append(got, fmt.Sprintf("%s|%s|%s", m["title"], m["subtitle"], m["category"]))
	}
	want := []string{
		"O-Level Mathematics|Class (School)|school", "Private Tutoring|(Adam K.)|tutoring",
		"O-Level Science|Class (School)|school", "Private Tutoring|(Mary A.)|tutoring", "Teacher Meeting||external",
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("upcoming:\n got %v\nwant %v", got, want)
	}
	icons := map[string]string{}
	for _, e := range body["events"].([]any) {
		m := e.(map[string]any)
		icons[m["title"].(string)] = fmt.Sprint(m["icon"])
	}
	if icons["Parent Meeting"] != "people" || icons["Content Creation"] != "playFill" || icons["Mark Assignments"] != "" {
		t.Errorf("icons: %v", icons)
	}

	code, out := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
		"title": "Bad icon", "category": "tasks", "icon": "<script>",
		"starts_at":        time.Date(2026, 10, 30, 9, 0, 0, 0, kampala).Format(time.RFC3339),
		"duration_minutes": 30,
	})
	if code != http.StatusBadRequest {
		t.Errorf("an icon that isn't a name: %d %v", code, out)
	}
}

// TestTheCalendarKeepsTheSchoolTimetableApartFromPersonalTeaching checks the X-Maple-School
// header: a school shows its own live classes and the teacher's own blocks, the personal
// workspace shows tutoring and the teacher's own blocks, and a new event still may not
// collide with anything anywhere.
func TestTheCalendarKeepsTheSchoolTimetableApartFromPersonalTeaching(t *testing.T) {
	w := testkit.New(t)
	fixed := time.Date(2026, 10, 26, 7, 0, 0, 0, kampala) // Mon 26 Oct 2026
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	h.now = func() time.Time { return fixed }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	a := w.School("Calendar A")
	b := w.School("Calendar B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	session := func(school int64, at time.Time) string {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, `WITH l AS (
			  INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			  VALUES ('Lesson', 'published', $1, now(), now(), $2) RETURNING id)
			INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
			  enrolled_count, status, artifact_sync_status, lesson_id)
			SELECT '', 'jitsi', $1, 60, 30, 0, 'scheduled', 'none', id FROM l RETURNING id`, at, w.Class(school, teacher)).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("live_session:%d", id)
	}
	inA := session(a, fixed.Add(2*time.Hour))
	inB := session(b, fixed.Add(26*time.Hour))
	event := func(category string, at time.Time) string {
		t.Helper()
		code, out := w.Call(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
			"title": category, "category": category, "starts_at": at.Format(time.RFC3339), "duration_minutes": 30,
		})
		if code != http.StatusCreated {
			t.Fatalf("event %s: %d %v", category, code, out)
		}
		return out["id"].(string)
	}
	tutoring := event("tutoring", fixed.Add(50*time.Hour))
	block := event("tasks", fixed.Add(74*time.Hour))

	ids := func(school string) map[string]bool {
		t.Helper()
		headers := map[string]string{}
		if school != "" {
			headers["X-Maple-School"] = school
		}
		code, body := w.CallWithHeaders(teacher, http.MethodGet, "/api/v1/teacher/calendar/", nil, headers)
		if code != http.StatusOK {
			t.Fatalf("calendar %q: %d %v", school, code, body)
		}
		out := map[string]bool{}
		for _, e := range body["events"].([]any) {
			out[e.(map[string]any)["id"].(string)] = true
		}
		return out
	}
	check := func(school string, want map[string]bool) {
		t.Helper()
		got := ids(school)
		for id, shown := range want {
			if got[id] != shown {
				t.Errorf("calendar %q shows %s = %v, want %v", school, id, got[id], shown)
			}
		}
	}
	check("", map[string]bool{inA: true, inB: true, tutoring: true, block: true})
	check(fmt.Sprint(a), map[string]bool{inA: true, inB: false, tutoring: false, block: true})
	check("personal", map[string]bool{inA: false, inB: false, tutoring: true, block: true})

	// From school A, a new block may still not land on school B's class.
	code, _ := w.CallWithHeaders(teacher, http.MethodPost, "/api/v1/teacher/calendar/events/", map[string]any{
		"title": "Clash", "category": "tasks", "starts_at": fixed.Add(26 * time.Hour).Format(time.RFC3339), "duration_minutes": 30,
	}, map[string]string{"X-Maple-School": fmt.Sprint(a)})
	if code != http.StatusConflict {
		t.Errorf("a block on school B's class from school A: %d, want 409", code)
	}
}
