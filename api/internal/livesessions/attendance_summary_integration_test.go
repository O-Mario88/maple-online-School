package livesessions

import (
	"context"
	"net/http"
	"testing"
	"time"
)

// Live-class attendance is counted by day, week and month for the people who run the classes: the class's teacher
// and the school's leaders; learners and other schools see nothing.
func TestAttendanceSummary(t *testing.T) {
	w := newWorld(t)
	ctx := t.Context()
	at := func(sess int64, start time.Time) {
		if _, err := w.w.Pool.Exec(ctx, `UPDATE live_sessions_livesession SET scheduled_start = $2 WHERE id = $1`, sess, start); err != nil {
			t.Fatalf("move session: %v", err)
		}
	}
	mark := func(lesson, student int64, status string) {
		if _, err := w.w.Pool.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ($3, 40, now(), $1, $2)`, lesson, student, status); err != nil {
			t.Fatalf("mark: %v", err)
		}
	}
	now := time.Now().In(kampala)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 1, 0, kampala)
	first := w.session(t, w.lesson)
	at(first, today.AddDate(0, 0, -1))
	mark(w.lesson, w.student, "present")
	mark(w.lesson, w.classmate, "absent")
	second := w.addLesson(t, "published")
	at(w.session(t, second), today)
	mark(second, w.student, "late")
	mark(second, w.classmate, "present")

	code, body := w.w.Call(w.teacher, http.MethodGet, sessionsPrefix+"attendance-summary/?period=day", nil)
	if code != http.StatusOK {
		t.Fatalf("teacher: %d %v", code, body)
	}
	buckets := body["buckets"].([]any)
	if body["period"] != "day" || len(buckets) != 14 {
		t.Fatalf("days: %v", body)
	}
	last, before := buckets[13].(map[string]any), buckets[12].(map[string]any)
	if last["classes"] != 1.0 || last["attendances"] != 2.0 || last["learners"] != 2.0 {
		t.Errorf("today: %v", last)
	}
	if before["classes"] != 1.0 || before["attendances"] != 1.0 || before["learners"] != 1.0 {
		t.Errorf("yesterday (the absent learner isn't counted): %v", before)
	}
	if body["total_attendances"] != 3.0 || body["total_learners"] != 2.0 {
		t.Errorf("totals: %v", body)
	}

	if got := attendanceGroups(t, body, "class"); len(got) != 1 || got[0]["attendances"] != 3.0 || got[0]["classes"] != 2.0 || got[0]["learners"] != 2.0 || got[0]["name"] == "" {
		t.Errorf("by class: %v", got)
	}

	// A school's leaders see the counts grouped by class, level, subject and teacher.
	w.w.Pool.Exec(ctx, `UPDATE accounts_user SET full_name = 'Sarah Nakato' WHERE id = $1`, w.teacher)
	w.w.Pool.Exec(ctx, `WITH sub AS (SELECT id FROM curriculum_subject WHERE name = 'Mathematics' ORDER BY id LIMIT 1),
		os AS (INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) SELECT true, $2, id FROM sub
		  ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id)
		UPDATE classes_class SET institution_subject_id = (SELECT id FROM os) WHERE id = $1`, w.class, w.school)
	t.Cleanup(func() {
		w.w.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, w.class)
		w.w.Pool.Exec(context.Background(), `DELETE FROM institutions_institutionsubject WHERE institution_id = $1`, w.school)
	})
	head := w.w.Person("teacher", "headteacher", w.school)
	code, body = w.w.Call(head, http.MethodGet, sessionsPrefix+"attendance-summary/?period=week", nil)
	if code != http.StatusOK || body["total_attendances"] != 3.0 {
		t.Fatalf("headteacher: %d %v", code, body)
	}
	for group, name := range map[string]string{"teacher": "Sarah Nakato", "subject": "Mathematics", "level": ""} {
		got := attendanceGroups(t, body, group)
		if len(got) != 1 || got[0]["attendances"] != 3.0 || (name != "" && got[0]["name"] != name) || got[0]["name"] == "" {
			t.Errorf("by %s: %v", group, got)
		}
	}

	if code, body := w.w.Call(w.teacher, http.MethodGet, sessionsPrefix+"attendance-summary/?period=month", nil); code != http.StatusOK ||
		len(body["buckets"].([]any)) != 12 || body["total_attendances"] != 3.0 {
		t.Errorf("months: %d %v", code, body)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodGet, sessionsPrefix+"attendance-summary/?period=year", nil); code != http.StatusBadRequest {
		t.Errorf("a period that isn't day, week or month: %d", code)
	}
	for _, who := range []int64{w.student, w.parent} {
		if code, _ := w.w.Call(who, http.MethodGet, sessionsPrefix+"attendance-summary/", nil); code != http.StatusForbidden {
			t.Errorf("user %d saw attendance totals: %d", who, code)
		}
	}
	if code, body := w.w.Call(w.outsider, http.MethodGet, sessionsPrefix+"attendance-summary/?period=week", nil); code != http.StatusOK || body["total_attendances"] != 0.0 {
		t.Errorf("another school's teacher: %d %v", code, body)
	}
}

func attendanceGroups(t *testing.T, body map[string]any, group string) []map[string]any {
	t.Helper()
	groups, ok := body["groups"].(map[string]any)
	if !ok {
		t.Fatalf("no groups: %v", body)
	}
	rows, _ := groups[group].([]any)
	out := make([]map[string]any, 0, len(rows))
	for _, r := range rows {
		out = append(out, r.(map[string]any))
	}
	return out
}
