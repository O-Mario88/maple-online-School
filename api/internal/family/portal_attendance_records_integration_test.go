package family

import (
	"context"
	"net/http"
	"testing"
	"time"
)

func at(day time.Time, hour, minute int) *time.Time {
	t := time.Date(day.Year(), day.Month(), day.Day(), hour, minute, 0, 0, kampala)
	return &t
}

func TestADayOfAttendanceReads(t *testing.T) {
	day := time.Date(2026, 10, 28, 0, 0, 0, 0, kampala)
	for name, c := range map[string]struct {
		day            attendanceDay
		status, detail string
	}{
		"through the gate":                     {attendanceDay{register: "present", arrived: at(day, 7, 42), arrivedOK: "ok"}, "present", "Arrived 07:42"},
		"late, with what the parent said":      {attendanceDay{register: "late", arrived: at(day, 8, 21), arrivedOK: "late", reason: "Family", note: "bus delay", byMe: true}, "late", "Arrived 08:21 · bus delay"},
		"another guardian's words stay theirs": {attendanceDay{register: "late", arrived: at(day, 8, 21), arrivedOK: "late", reason: "Family", note: "bus delay"}, "late", "Arrived 08:21"},
		"at school but missed a live class":    {attendanceDay{register: "present", live: 2, joined: 1}, "present", "Marked present · missed 1 live class"},
		"live classes alone":                   {attendanceDay{live: 3, joined: 3}, "present", "Joined 3 of 3 live classes"},
		"late to a live class":                 {attendanceDay{live: 1, joined: 1, joinedLate: 1}, "late", "Joined 1 of 1 live class"},
		"missed them all":                      {attendanceDay{live: 2}, "absent", "Missed 2 live classes"},
		"absent and unexplained":               {attendanceDay{register: "absent"}, "absent", "Marked absent"},
		"absent and explained":                 {attendanceDay{register: "absent", reason: "Sick", byMe: true}, "excused", "Sick · excused by you"},
		"explained by the other guardian":      {attendanceDay{live: 1, reason: "Sick"}, "excused", "Sick · excused by another guardian"},
		"excused by the teacher":               {attendanceDay{live: 1, excusedOff: 1}, "excused", "Excused by the teacher"},
		"explained before any register":        {attendanceDay{reason: "Offline", byMe: true}, "excused", "Offline · excused by you"},
	} {
		if status, detail := c.day.reads(); status != c.status || detail != c.detail {
			t.Errorf("%s: %s, %q; want %s, %q", name, status, detail, c.status, c.detail)
		}
	}
}

func TestTheWeekStartsOnMondayInKampala(t *testing.T) {
	for in, want := range map[string]string{
		"2026-12-25T10:00:00Z": "2026-12-21", "2026-12-21T00:00:00Z": "2026-12-21", "2026-12-27T20:00:00Z": "2026-12-21",
		"2026-12-27T21:30:00Z": "2026-12-28", // already Monday in Kampala
	} {
		now, err := time.Parse(time.RFC3339, in)
		if err != nil {
			t.Fatal(err)
		}
		if got := weekStart(now).Format(time.DateOnly); got != want {
			t.Errorf("%s: week of %s, want %s", in, got, want)
		}
	}
}

// Audit finding F-53: the page is the child's own registers, and an excuse reaches the class teacher and the school.
func TestAParentsAttendanceIsTheChildsRegisters(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	store := NewPostgresStore(f.w.Pool)
	f.w.Router = familyRouter(f.w, store)
	parent, other := f.w.Person("parent", "", 0), f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	f.w.LinkParent(other, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	term := f.w.Term(f.school)
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM school_attendance_notices WHERE school_id = $1`, f.school)
	})
	monday := time.Date(2031, 3, 3, 0, 0, 0, 0, kampala)
	register := func(day int, status string) {
		f.exec(t, `INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, student_id, term_id)
			VALUES ($1::date, $2, 'Staff only: seen near the shops', now(), $3, $4, $5)`, monday.AddDate(0, 0, day).Format(time.DateOnly), status, f.school, f.student, term)
	}
	register(-3, "present") // last week
	register(0, "present")
	register(1, "absent")
	f.exec(t, `INSERT INTO school_gate_scans (school_id, person_id, person_role, mode, result, scanned_at, client_key)
		VALUES ($1, $2, 'student', 'entry', 'denied', $3, 'family-test-denied'), ($1, $2, 'student', 'entry', 'ok', $4, 'family-test-first'), ($1, $2, 'student', 'entry', 'ok', $5, 'family-test-again')`,
		f.school, f.student, at(monday, 7, 1), at(monday, 7, 38), at(monday, 13, 5))
	lesson := f.id(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id) VALUES ('Fractions live', 'published', $1, now(), now(), $2) RETURNING id`, at(monday.AddDate(0, 0, 2), 9, 0), class)
	f.exec(t, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.jit.si/maple-family', 'jitsi', $1, 60, 30, 4, 'completed', 'none', $2)`, at(monday.AddDate(0, 0, 2), 9, 0), lesson)
	f.exec(t, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('late', 40, now(), $1, $2)`, lesson, f.student)

	week, err := store.weekOf(ctx, parent, f.student, monday.AddDate(0, 0, 4))
	if err != nil {
		t.Fatal(err)
	}
	want := []AttendanceFeedDay{
		{ID: 20310305, ChildUserID: f.student, Day: "Wed 5 Mar", Status: "late", Detail: "Joined 1 of 1 live class"},
		{ID: 20310304, ChildUserID: f.student, Day: "Tue 4 Mar", Status: "absent", Detail: "Marked absent"},
		{ID: 20310303, ChildUserID: f.student, Day: "Mon 3 Mar", Status: "present", Detail: "Arrived 07:38"},
	}
	if len(week) != len(want) {
		t.Fatalf("this week only, newest first: %+v", week)
	}
	for i := range want {
		if week[i] != want[i] {
			t.Errorf("day %d: %+v, want %+v", i, week[i], want[i])
		}
	}

	excuse := func(who int64, reason, note string) (int, map[string]any) {
		return f.w.Call(who, http.MethodPost, attendancePrefix+"excuse/", map[string]any{"child_user_id": f.student, "reason": reason, "note": note})
	}
	for range 2 { // pressed twice
		if code, body := excuse(parent, "Sick", "Fever, back on Monday"); code != http.StatusCreated {
			t.Fatalf("excuse: %d %v", code, body)
		}
	}
	count := func(q string, args ...any) int64 { return f.id(t, q, args...) }
	if n := count(`SELECT count(*) FROM family_absence_excuses WHERE child_user_id = $1`, f.student); n != 1 {
		t.Errorf("one excuse for the day, not %d", n)
	}
	if n := count(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'attendance' AND body LIKE '%Fever, back on Monday%'`, f.teacher); n != 1 {
		t.Errorf("the class teacher is told once: %d", n)
	}
	if n := count(`SELECT count(*) FROM school_attendance_notices WHERE school_id = $1 AND person_id = $2 AND kind = 'absent'`, f.school, f.student); n != 1 {
		t.Errorf("the school's Attendance page has it once: %d", n)
	}
	if code, _ := excuse(parent, "Family", "Travelling"); code != http.StatusCreated {
		t.Errorf("changing what was said: %d", code)
	}
	if n := count(`SELECT count(*) FROM family_absence_excuses WHERE child_user_id = $1 AND reason = 'Family'`, f.student); n != 1 {
		t.Errorf("the excuse is changed, not doubled: %d", n)
	}
	if code, _ := excuse(parent, "Because", ""); code != http.StatusBadRequest {
		t.Errorf("a reason the page doesn't offer: %d, want 400", code)
	}
	page := func(who int64) string {
		_, body := f.w.Call(who, http.MethodGet, attendancePrefix, nil)
		return body["feed"].([]any)[0].(map[string]any)["detail"].(string)
	}
	if mine, theirs := page(parent), page(other); mine != "Family · excused by you" || theirs != "Family · excused by another guardian" {
		t.Errorf("each guardian reads it from their side: %q, %q", mine, theirs)
	}
}
