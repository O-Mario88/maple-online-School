package livesessions

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The host console: only the class's teacher (or a leader) opens it, and it lists the class's learners, who has
// joined, and the lesson's materials.
func TestHostConsole(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	url := sessionsURL + itoa(sess) + "/host/"

	w.w.Pool.Exec(t.Context(), `UPDATE accounts_user SET full_name = 'Grace Achen' WHERE id = $1`, w.student)
	w.w.Pool.Exec(t.Context(), `UPDATE accounts_user SET full_name = 'Amina Kato' WHERE id = $1`, w.classmate)
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		VALUES ('present', 0, now(), $1, $2)`, w.lesson, w.student); err != nil {
		t.Fatalf("join: %v", err)
	}
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, file, external_url, thumbnail, mime_type, file_size,
		vimeo_video_id, vimeo_upload_status, language, version, is_featured, created_at, updated_at, lesson_id, uploaded_by_id)
		VALUES (gen_random_uuid(), 'Lesson Slides.pdf', '', 'document', 'teacher', '', 'class', 'published', 'approved', '', 'lessons/slides.pdf',
		'', '', 'application/pdf', 1000, '', '', 'en', 1, false, now(), now(), $1, $2)`, w.lesson, w.teacher); err != nil {
		t.Fatalf("material: %v", err)
	}
	t.Cleanup(func() {
		w.w.Pool.Exec(context.Background(), `DELETE FROM resources_contentitem WHERE lesson_id = $1`, w.lesson)
	})

	// A parent or guardian chose "video off by default" for Amina on /consent, and video on for Grace (Edwin, 23 Dec
	// 2026). Classes run on Teams, so Maple tells the teacher rather than switching a camera.
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO guardian_permissions (learner_id, video_off, message_teachers, leaderboards)
		VALUES ($1, true, true, false), ($2, false, true, false)`, w.classmate, w.student); err != nil {
		t.Fatalf("guardian permissions: %v", err)
	}

	for _, who := range []int64{w.student, w.colleague, w.outsider, w.parent} {
		if code, _ := w.w.Call(who, http.MethodGet, url, nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("user %d opened the host console: %d", who, code)
		}
	}
	code, body := w.w.Call(w.teacher, http.MethodGet, url, nil)
	if code != http.StatusOK {
		t.Fatalf("host: %d %v", code, body)
	}
	if body["session"].(map[string]any)["id"].(float64) != float64(sess) {
		t.Errorf("session = %v", body["session"])
	}
	learners := body["learners"].([]any)
	if len(learners) != 2 {
		t.Fatalf("learners = %v", learners)
	}
	first := learners[0].(map[string]any)
	if first["name"] != "Amina Kato" || first["joined"] != false || learners[1].(map[string]any)["joined"] != true {
		t.Errorf("learners = %v", learners)
	}
	if first["video_off"] != true || learners[1].(map[string]any)["video_off"] != false {
		t.Errorf("the teacher sees whose family asked for video off: %v", learners)
	}
	materials := body["materials"].([]any)
	if len(materials) != 1 || materials[0].(map[string]any)["title"] != "Lesson Slides.pdf" || materials[0].(map[string]any)["kind"] != "pdf" {
		t.Errorf("materials = %v", materials)
	}
	if _, ok := body["level"].(string); !ok {
		t.Errorf("level = %v", body["level"])
	}
	var title string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT c.title FROM lessons_lesson l JOIN classes_class c ON c.id = l.parent_class_id
		WHERE l.id = $1`, w.lesson).Scan(&title); err != nil {
		t.Fatalf("class title: %v", err)
	}
	if body["class"] != title {
		t.Errorf("class = %v, want the class's title %q", body["class"], title)
	}
}

// Ending a class saves even when its stored room link is one Maple no longer accepts: only a changed link is checked.
func TestEndClassKeepsAnOldLink(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_sessions_livesession SET meeting_link = 'https://live.example.org/room' WHERE id = $1`, sess); err != nil {
		t.Fatalf("old link: %v", err)
	}
	url := sessionsURL + itoa(sess) + "/"
	w.startsIn(t, sess, -10*time.Minute)
	if code, body := w.w.Call(w.teacher, http.MethodPost, url+"end/", nil); code != http.StatusOK {
		t.Fatalf("end: %d %v", code, body)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPatch, url, map[string]any{"meeting_link": "https://live.example.org/other"}); code != http.StatusBadRequest {
		t.Errorf("a new link Maple doesn't accept saved: %d", code)
	}
}

// A teacher can paste a Microsoft Teams meeting link; a look-alike host is refused.
func TestTeamsLinks(t *testing.T) {
	w := newWorld(t)
	teams := "https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0"
	code, body := w.w.Call(w.teacher, http.MethodPost, sessionsURL, map[string]any{"lesson": w.lesson, "meeting_link": teams, "provider": "microsoft_teams"})
	if code != http.StatusCreated || body["provider"] != "microsoft_teams" || body["meeting_link"] != teams {
		t.Fatalf("teams link: %d %v", code, body)
	}
	url := sessionsURL + itoa(testkit.ID(body)) + "/"
	for _, link := range []string{"https://teams.live.com/meet/9876543210", "https://teams.cloud.microsoft/meet/123"} {
		if code, body := w.w.Call(w.teacher, http.MethodPatch, url, map[string]any{"meeting_link": link}); code != http.StatusOK {
			t.Errorf("%s: %d %v", link, code, body)
		}
	}
	for _, link := range []string{"https://teams.microsoft.com.evil.example/x", "http://teams.microsoft.com/l/x", "https://meet.google.com/abc-defg-hij"} {
		if code, _ := w.w.Call(w.teacher, http.MethodPatch, url, map[string]any{"meeting_link": link}); code != http.StatusBadRequest {
			t.Errorf("%s saved as a Teams link: %d", link, code)
		}
	}
}
