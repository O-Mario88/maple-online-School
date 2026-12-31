package livesessions

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

const planURL = sessionsURL + "plan/"

// at is a time on the hour, far enough ahead that no other test's class has it.
func at(days, hour int) time.Time {
	d := time.Now().In(eastAfrica).AddDate(0, 0, days)
	return time.Date(d.Year(), d.Month(), d.Day(), hour, 0, 0, 0, eastAfrica)
}

func (w world) plan(who int64, start time.Time, more map[string]any) (int, map[string]any) {
	body := map[string]any{"class": w.class, "title": "Percentages live", "scheduled_start": start.Format(time.RFC3339),
		"duration_minutes": 60, "meeting_link": meet}
	for k, v := range more {
		body[k] = v
	}
	return w.w.Call(who, http.MethodPost, planURL, body)
}

// lastNote is the newest live class notice a person has: its title and words.
func (w world) lastNote(t *testing.T, user int64) (string, string) {
	t.Helper()
	var title, body string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT title, body FROM inbox_notifications WHERE user_id = $1 AND kind = 'live_class' ORDER BY id DESC LIMIT 1`, user).Scan(&title, &body); err != nil {
		t.Fatalf("notice of %d: %v", user, err)
	}
	return title, body
}

func TestATeacherPlansALiveClassForAClass(t *testing.T) {
	w := newWorld(t)
	start := at(9, 15)
	code, s := w.plan(w.teacher, start, nil)
	if code != http.StatusCreated || s["title"] != "Percentages live" || s["status"] != "scheduled" {
		t.Fatalf("plan: %d %v", code, s)
	}
	if code, seen := w.w.Call(w.student, http.MethodGet, sessionsURL+itoa(int64(s["id"].(float64)))+"/", nil); code != http.StatusOK || seen["meeting_link"] != "" {
		t.Errorf("a learner of the class sees it, without its link: %d %v", code, seen)
	}
	if title, _ := w.lastNote(t, w.student); title != "New live class: Percentages live" {
		t.Errorf("the learner is told: %q", title)
	}

	for _, c := range []struct {
		name string
		who  int64
		more map[string]any
		want int
	}{
		{"no class", w.teacher, map[string]any{"class": 0}, http.StatusBadRequest},
		{"no title", w.teacher, map[string]any{"title": " "}, http.StatusBadRequest},
		{"no link", w.teacher, map[string]any{"meeting_link": ""}, http.StatusBadRequest},
		{"a link to somewhere else", w.teacher, map[string]any{"meeting_link": "https://evil.example/meet"}, http.StatusBadRequest},
		{"a time gone by", w.teacher, map[string]any{"scheduled_start": time.Now().Add(-time.Hour).Format(time.RFC3339)}, http.StatusBadRequest},
		{"a colleague's class", w.colleague, map[string]any{"scheduled_start": at(9, 18).Format(time.RFC3339)}, http.StatusForbidden},
		{"another school's class", w.outsider, map[string]any{"scheduled_start": at(9, 18).Format(time.RFC3339)}, http.StatusForbidden},
		{"a learner", w.student, map[string]any{"scheduled_start": at(9, 18).Format(time.RFC3339)}, http.StatusForbidden},
		{"a time the teacher has another class", w.teacher, nil, http.StatusConflict},
	} {
		if code, body := w.plan(c.who, start, c.more); code != c.want {
			t.Errorf("%s: want %d, got %d %v", c.name, c.want, code, body)
		}
	}
	if code, body := w.plan(w.teacher, at(9, 19), map[string]any{"meeting_link": "https://teams.microsoft.com/l/meetup-join/x"}); code != http.StatusCreated || body["provider"] != "microsoft_teams" {
		t.Errorf("a Teams link says its own provider: %d %v", code, body)
	}
	var lessons int
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM lessons_lesson WHERE parent_class_id = $1 AND title = 'Percentages live'`, w.class).Scan(&lessons); err != nil || lessons != 2 {
		t.Errorf("a class that wasn't planned leaves no lesson behind: %d %v", lessons, err)
	}
}

func TestLearnersAreToldWhenTheirClassMoves(t *testing.T) {
	w := newWorld(t)
	first, second := at(10, 16), at(11, 10)
	_, s := w.plan(w.teacher, first, nil)
	id := int64(s["id"].(float64))
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.w.Pool.Exec(t.Context(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO learner_reminders (user_id, item, title, starts_at, send_at) VALUES ($1, $2, 'x', $3, $4)`, w.student, "live:"+itoa(id), first, first.Add(-15*time.Minute))
	patch := func(body map[string]any) (int, map[string]any) {
		return w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(id)+"/", body)
	}
	if code, _ := patch(map[string]any{"scheduled_start": time.Now().Add(-time.Hour).Format(time.RFC3339)}); code != http.StatusConflict {
		t.Errorf("to a time gone by: want 409, got %d", code)
	}

	// One of the two learners has another class then: the teacher is told, and may move it all the same.
	other := w.w.Class(w.school, w.colleague)
	w.w.Enrol(other, w.student)
	if code, body := w.plan(w.colleague, second, map[string]any{"class": other, "title": "Cells"}); code != http.StatusCreated {
		t.Fatalf("the other class: %d %v", code, body)
	}
	to := map[string]any{"scheduled_start": second.Format(time.RFC3339), "reason": "The school meeting is on Thursday."}
	code, body := patch(to)
	says, _ := body["detail"].(string)
	if code != http.StatusConflict || body["code"] != "learners_busy" || !strings.HasPrefix(says, "1 of the 2 learners has ") || !strings.HasSuffix(says, "Choose another time, or move it anyway.") {
		t.Fatalf("a learner's other class: %d %v", code, body)
	}
	to["anyway"] = true
	if code, body := patch(to); code != http.StatusOK {
		t.Fatalf("move it anyway: %d %v", code, body)
	}
	title, words := w.lastNote(t, w.classmate)
	if title != "Class moved: Percentages live" || !strings.Contains(words, first.Format("Mon 2 Jan, 3:04 PM")) || !strings.Contains(words, second.Format("Mon 2 Jan, 3:04 PM")) || !strings.HasSuffix(words, "The school meeting is on Thursday.") {
		t.Errorf("the notice: %q %q", title, words)
	}
	var remind, lesson time.Time
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT r.send_at, l.scheduled_at FROM learner_reminders r, live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id
		WHERE r.item = 'live:' || s.id AND s.id = $1`, id).Scan(&remind, &lesson); err != nil || !remind.Equal(second.Add(-15*time.Minute)) || !lesson.Equal(second) {
		t.Errorf("the reminder and the lesson move with it: %v %v %v", remind, lesson, err)
	}
	before := w.w.Notes(w.classmate, "live_class")
	if code, _ := patch(map[string]any{"capacity": 40}); code != http.StatusOK || w.w.Notes(w.classmate, "live_class") != before {
		t.Errorf("nobody is told when its time stays: %d", code)
	}
	if code, _ := patch(map[string]any{"status": "cancelled"}); code != http.StatusOK {
		t.Errorf("cancel it, and its reminder with it: %d", code)
	}
}

func TestFamiliesAreToldWhenAClassIsCancelled(t *testing.T) {
	w := newWorld(t)
	start := at(12, 16)
	_, s := w.plan(w.teacher, start, nil)
	id := int64(s["id"].(float64))
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO learner_reminders (user_id, item, title, starts_at, send_at) VALUES ($1, $2, 'x', $3, $4)`,
		w.student, "live:"+itoa(id), start, start.Add(-15*time.Minute)); err != nil {
		t.Fatal(err)
	}
	cancel := map[string]any{"status": "cancelled", "reason": "I am unwell. We will hold it next week."}
	for range 2 {
		if code, body := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(id)+"/", cancel); code != http.StatusOK || body["status"] != "cancelled" {
			t.Fatalf("cancel: %d %v", code, body)
		}
	}
	for name, who := range map[string]int64{"the learner": w.student, "their parent": w.parent} {
		title, words := w.lastNote(t, who)
		if title != "Class cancelled: Percentages live" || !strings.HasSuffix(words, "I am unwell. We will hold it next week.") {
			t.Errorf("%s is told: %q %q", name, title, words)
		}
	}
	if n := w.w.Notes(w.parent, "live_class"); n != 1 {
		t.Errorf("told once, however often it is pressed: %d", n)
	}
	var reminders int
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM learner_reminders WHERE item = $1`, "live:"+itoa(id)).Scan(&reminders); err != nil || reminders != 0 {
		t.Errorf("its reminder goes: %d %v", reminders, err)
	}
	if code, _ := w.plan(w.teacher, start, nil); code != http.StatusCreated {
		t.Errorf("its time is free again: %d", code)
	}
	mode := func(session int64) string {
		t.Helper()
		var m string
		if err := w.w.Pool.QueryRow(t.Context(), `SELECT l.access_mode FROM lessons_lesson l JOIN live_sessions_livesession s ON s.lesson_id = l.id WHERE s.id = $1`, session).Scan(&m); err != nil {
			t.Fatal(err)
		}
		return m
	}
	if got := mode(id); got != "draft" {
		t.Errorf("a lesson that was only its live class leaves the learners' lessons with it: %s", got)
	}
	noted := w.session(t, w.lesson)
	if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO lessons_lessonnote (content_blocks, created_at, updated_at, lesson_id) VALUES ('[]', now(), now(), $1)`, w.lesson); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(noted)+"/", map[string]any{"status": "cancelled"}); code != http.StatusOK || mode(noted) != "published" {
		t.Errorf("a lesson with notes stays: %d %s", code, mode(noted))
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(id)+"/", map[string]any{"status": "scheduled", "scheduled_start": at(13, 16).Format(time.RFC3339)}); code != http.StatusOK || mode(id) != "published" {
		t.Errorf("held after all, its lesson is back: %d %s", code, mode(id))
	}
}
