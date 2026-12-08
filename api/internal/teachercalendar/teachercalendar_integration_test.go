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
