package livesessions

import (
	"fmt"
	"testing"
	"time"
)

// kept is a learner's attendance of a lesson as the rest of Maple reads it, "" while there is none.
func (w world) kept(t *testing.T, lesson, student int64) string {
	t.Helper()
	var out string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(status || ' ' || duration_minutes || CASE WHEN worked_out THEN '' ELSE ' marked' END, ', ' ORDER BY id), '')
		FROM lessons_lessonattendance WHERE lesson_id = $1 AND student_id = $2`, lesson, student).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

// Once a live class ends, who opened its room and who didn't is their attendance everywhere in Maple. Joining kept a
// row on the register alone, so a learner who came counted as attending nowhere else (audit F-15).
func TestAClassThatEndedKeepsWhoCame(t *testing.T) {
	w := newWorld(t)
	store := NewPostgresStore(w.w.Pool)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.w.Pool.Exec(t.Context(), q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	now := time.Now()
	start := now.Add(-70 * time.Minute)
	held := func(at time.Time) (session, lesson int64) {
		lesson = w.addLesson(t, "published")
		session = w.session(t, lesson)
		exec(`UPDATE classes_classenrollment SET enrolled_at = $2 WHERE enrolled_class_id = $1`, w.class, now.AddDate(0, 0, -30))
		exec(`UPDATE live_sessions_livesession SET scheduled_start = $2, duration_minutes = 60 WHERE id = $1`, session, at)
		return session, lesson
	}
	joins := func(session, student int64, at time.Time) {
		exec(`INSERT INTO live_class_register (session_id, student_id, joined_at) VALUES ($1, $2, $3)`, session, student, at)
	}
	pass := func() {
		t.Helper()
		if _, err := store.KeepAttendance(t.Context(), now); err != nil {
			t.Fatal(err)
		}
	}
	want := func(name string, lesson, student int64, status string) {
		t.Helper()
		if got := w.kept(t, lesson, student); got != status {
			t.Errorf("%s = %q, want %q", name, got, status)
		}
	}

	ended, lesson := held(start)
	joins(ended, w.student, start.Add(2*time.Minute))
	running, runningLesson := held(now.Add(-20 * time.Minute))
	joins(running, w.student, now.Add(-19*time.Minute))
	_, emptyLesson := held(start)
	late, lateLesson := held(start)
	joins(late, w.student, start.Add(15*time.Minute))
	joins(late, w.classmate, start)
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('excused', 0, now(), $1, $2)`, lateLesson, w.classmate)
	teams, teamsLesson := held(start)
	exec(`UPDATE live_sessions_livesession SET provider = 'microsoft_teams', provider_event_id = 'M-waiting' WHERE id = $1`, teams)
	joins(teams, w.student, start)
	excused, excusedLesson := held(start)
	joins(excused, w.student, start)
	away := w.w.Person("student", "student", w.school)
	w.w.Enrol(w.class, away)
	exec(`INSERT INTO family_absence_excuses (parent_user_id, child_user_id, reason, excuse_date) VALUES ($1, $2, 'Sick', ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::date)`,
		w.w.Person("parent", "", 0), away, start)
	early, earlyLesson := held(start) // enrols everyone a month back
	joins(early, w.student, start.Add(-3*time.Minute))
	exec(`UPDATE live_sessions_livesession SET ended_at = $2 WHERE id = $1`, early, start.Add(40*time.Minute))

	pass()
	pass() // a second pass adds nothing
	want("a learner who came", lesson, w.student, "present 58")
	want("a learner who never opened the room", lesson, w.classmate, "absent 0")
	want("a learner whose parent explained it", excusedLesson, away, "excused 0")
	want("a learner in a class still running", runningLesson, w.student, "")
	want("a class nobody came to", emptyLesson, w.student, "")
	want("a learner 15 minutes late", lateLesson, w.student, "late 45")
	want("a learner the teacher excused", lateLesson, w.classmate, "excused 0 marked")
	want("a Teams class whose report is still to come", teamsLesson, w.student, "")
	want("a class its teacher ended early", earlyLesson, w.student, "present 40")

	// The report came, or Maple stopped waiting for it: who it didn't name counts from the room they opened.
	exec(`UPDATE live_sessions_livesession SET attendance_synced_at = now() WHERE id = $1`, teams)
	pass()
	want("a Teams class after its report", teamsLesson, w.student, "present 60")

	// A learner who joined the class after it was held was never expected at it.
	newcomer := w.w.Person("student", "student", w.school)
	w.w.Enrol(w.class, newcomer)
	exec(`UPDATE classes_classenrollment SET enrolled_at = $2 WHERE student_id = $1`, newcomer, now)
	after, afterLesson := held(start)
	exec(`UPDATE classes_classenrollment SET enrolled_at = $2 WHERE student_id = $1`, newcomer, now)
	joins(after, w.student, start)
	pass()
	want(fmt.Sprintf("a learner who joined the class later (%d)", newcomer), afterLesson, newcomer, "")
}
