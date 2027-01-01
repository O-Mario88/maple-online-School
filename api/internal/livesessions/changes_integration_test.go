package livesessions

import (
	"context"
	"net/http"
	"testing"
	"time"
)

// Edwin, 21 Dec 2026: a lesson is complete only once its recording is posted and runs 30 minutes or more; a teacher
// can't mark it so, and can't move or cancel a lesson they missed.

func (w world) status(t *testing.T, session int64) string {
	t.Helper()
	var status string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT status FROM live_sessions_livesession WHERE id = $1`, session).Scan(&status); err != nil {
		t.Fatalf("status: %v", err)
	}
	return status
}

func TestALessonCompletesItselfFromItsRecording(t *testing.T) {
	const minute = int32(60)
	for _, c := range []struct {
		name       string
		recordings []SavedRecording
		want       string
	}{
		{"no recording came", nil, "scheduled"},
		{"a second short of 30 minutes", []SavedRecording{{"a.mp4", 30*minute - 1}}, "scheduled"},
		{"30 minutes", []SavedRecording{{"a.mp4", 30 * minute}}, "completed"},
		{"30 minutes in two parts", []SavedRecording{{"a.mp4", 12 * minute}, {"b.mp4", 18 * minute}}, "completed"},
	} {
		t.Run(c.name, func(t *testing.T) {
			w := newWorld(t)
			id := w.session(t, w.lesson)
			w.startsIn(t, id, -2*time.Hour)
			if err := NewPostgresStore(w.w.Pool).SaveTeamsRecordings(t.Context(), TeamsClass{SessionID: id, Lesson: w.lesson}, c.recordings); err != nil {
				t.Fatalf("save: %v", err)
			}
			if got := w.status(t, id); got != c.want {
				t.Errorf("status = %s, want %s", got, c.want)
			}
		})
	}

	w := newWorld(t)
	id := w.session(t, w.lesson)
	if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_sessions_livesession SET status = 'cancelled' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if err := NewPostgresStore(w.w.Pool).SaveTeamsRecordings(t.Context(), TeamsClass{SessionID: id, Lesson: w.lesson}, []SavedRecording{{"c.mp4", 45 * minute}}); err != nil {
		t.Fatal(err)
	}
	if got := w.status(t, id); got != "cancelled" {
		t.Errorf("a cancelled lesson stays cancelled: %s", got)
	}
}

func TestATeacherCantMarkOrMoveAMissedLessonAway(t *testing.T) {
	w := newWorld(t)
	head := w.w.Person("teacher", "headteacher", w.school)
	id := w.session(t, w.lesson)
	url := sessionsURL + itoa(id) + "/"
	patch := func(who int64, body map[string]any) int {
		code, _ := w.w.Call(who, http.MethodPatch, url, body)
		return code
	}
	tomorrow := time.Now().Add(24 * time.Hour).UTC().Format(time.RFC3339)

	w.startsIn(t, id, time.Hour)
	for _, who := range []int64{w.teacher, head} {
		if code := patch(who, map[string]any{"status": "completed"}); code != http.StatusConflict {
			t.Errorf("person %d marking it complete: want 409, got %d", who, code)
		}
	}
	if code := patch(w.teacher, map[string]any{"scheduled_start": tomorrow}); code != http.StatusOK {
		t.Errorf("a lesson still ahead may move: %d", code)
	}

	w.startsIn(t, id, -2*time.Hour)
	for name, body := range map[string]map[string]any{
		"move": {"scheduled_start": tomorrow}, "cancel": {"status": "cancelled"}, "stretch": {"duration_minutes": 480},
	} {
		if code := patch(w.teacher, body); code != http.StatusConflict {
			t.Errorf("%s once its time has come: want 409, got %d", name, code)
		}
	}
	if code := patch(w.teacher, map[string]any{"replay_url": "https://video.example/1", "capacity": 40}); code != http.StatusOK {
		t.Errorf("anything else may still change: %d", code)
	}
	if got := w.status(t, id); got != "scheduled" {
		t.Errorf("a replay link doesn't complete it: %s", got)
	}
	// The school's leader may correct it: the power was out and the lesson was called off.
	if code := patch(head, map[string]any{"status": "cancelled"}); code != http.StatusOK {
		t.Errorf("the head teacher cancelling it: %d", code)
	}
}

func TestEndingAClassClosesItsRoomAndDoesntCompleteIt(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	end := func(who int64) (int, map[string]any) {
		return w.w.Call(who, http.MethodPost, sessionsURL+itoa(id)+"/end/", nil)
	}
	w.startsIn(t, id, 10*time.Minute)
	if code, _ := end(w.teacher); code != http.StatusConflict {
		t.Errorf("before it starts: want 409, got %d", code)
	}
	w.startsIn(t, id, -10*time.Minute)
	if code, _ := end(w.student); code != http.StatusForbidden {
		t.Errorf("a learner ending it: want 403, got %d", code)
	}
	code, body := end(w.teacher)
	if code != http.StatusOK || body["status"] != "scheduled" || body["ended_at"] == nil {
		t.Fatalf("end: %d %v", code, body)
	}
	if _, again := end(w.teacher); again["ended_at"] != body["ended_at"] {
		t.Errorf("ending again keeps the first time: %v, was %v", again["ended_at"], body["ended_at"])
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(id)+"/", map[string]any{"replay_url": "https://video.example/1"}); code != http.StatusOK {
		t.Errorf("adding its replay: %d", code)
	}
	if code, _ := w.w.Call(w.student, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil); code != http.StatusConflict {
		t.Errorf("the room is closed: want 409, got %d", code)
	}
	var held int
	if err := w.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM live_reservations WHERE session_id = $1 AND status = 'confirmed'`, id).Scan(&held); err != nil || held != 0 {
		t.Errorf("its time is free: %d %v", held, err)
	}
}

// The recording posted on a class's lesson is the class's replay once the class is over, and never before.
func TestALessonsRecordingIsItsClassesReplay(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	seen := func(who int64, what string) any {
		_, body := w.w.Call(who, http.MethodGet, sessionsURL+itoa(id)+"/", nil)
		return body[what]
	}
	replay := func() any {
		if link := seen(w.student, "replay_url"); link != nil {
			t.Errorf("a learner was handed the lesson's recording: %v", link)
		}
		if lesson, link := seen(w.student, "recorded_lesson"), seen(w.teacher, "replay_url"); (lesson != nil) != (link != nil) || (lesson != nil && lesson != float64(w.lesson)) {
			t.Errorf("a learner is sent to the lesson's page when there is a recording: lesson %v, recording %v", lesson, link)
		}
		return seen(w.teacher, "replay_url")
	}
	const link = "https://video.example/lesson"
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, 2100, now(), $2)`, link, w.lesson); err != nil {
		t.Fatal(err)
	}
	w.startsIn(t, id, 10*time.Minute)
	if got := replay(); got != nil {
		t.Errorf("before the class: %v", got)
	}
	w.startsIn(t, id, -10*time.Minute)
	if got := replay(); got != nil {
		t.Errorf("while it runs: %v", got)
	}
	w.w.Call(w.teacher, http.MethodPost, sessionsURL+itoa(id)+"/end/", nil)
	if got := replay(); got != link {
		t.Errorf("once it ended: %v", got)
	}
	if got := w.status(t, id); got != "scheduled" {
		t.Errorf("a length nobody measured doesn't complete it: %s", got)
	}
	w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(id)+"/", map[string]any{"capacity": 40})
	var kept *string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT replay_url FROM live_sessions_livesession WHERE id = $1`, id).Scan(&kept); err != nil || kept != nil {
		t.Errorf("changing the class wrote the lesson's link into it: %v %v", kept, err)
	}
}
