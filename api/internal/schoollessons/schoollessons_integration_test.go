package schoollessons

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, head, teacher, other, class, otherClass, amina, brian int64
}

// noon is a Wednesday, in the middle of its week, so nothing here depends on the day the test runs.
var noon = time.Date(2026, 9, 16, 12, 0, 0, 0, kampala)

func newWorld(t *testing.T) world {
	tw := testkit.New(t)
	w := world{World: tw, school: tw.School("Lessons School")}
	w.head = tw.Person("institution", "headteacher", w.school)
	w.teacher = tw.Person("teacher", "subject_teacher", w.school)
	w.other = tw.Person("teacher", "subject_teacher", w.school)
	w.class, w.otherClass = tw.Class(w.school, w.teacher), tw.Class(w.school, w.other)
	w.amina, w.brian = tw.Person("student", "student", w.school), tw.Person("student", "student", w.school)
	for _, learner := range []int64{w.amina, w.brian} {
		tw.Enrol(w.class, learner)
	}
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = $2 WHERE enrolled_class_id = $1`, w.class, noon.AddDate(0, -3, 0))
	h := NewHandler(tw.Pool, nil, tw.Auth.RequireUser)
	h.now = func() time.Time { return noon }
	r := chi.NewRouter()
	h.Mount(r)
	tw.Router = r
	return w
}

func (w world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// add schedules an hour's lesson and says its session and lesson.
func (w world) add(t *testing.T, class int64, start time.Time, status string) (session, lesson int64) {
	t.Helper()
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
		VALUES ('Cells', 'published', $2, now(), $1) RETURNING id`, class, start).Scan(&lesson); err != nil {
		t.Fatalf("lesson: %v", err)
	}
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes,
		capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('', 'google_meet', $2, 60, 30, 0, $3, 'pending', $1) RETURNING id`, lesson, start, status).Scan(&session); err != nil {
		t.Fatalf("session: %v", err)
	}
	return session, lesson
}

func (w world) came(t *testing.T, session, teacher int64, at time.Time) {
	w.exec(t, `INSERT INTO live_session_hosts (session_id, teacher_id, joined_at, source) VALUES ($1, $2, $3, 'maple')`, session, teacher, at)
}

func (w world) mark(t *testing.T, lesson, learner int64, status string) {
	w.exec(t, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ($3, 50, now(), $1, $2)`, lesson, learner, status)
}

func share(v any) string {
	m, _ := v.(map[string]any)
	return fmt.Sprintf("%v/%v", m["done"], m["of"])
}

func TestALeaderSeesHowTheSchoolsLessonsAreGoing(t *testing.T) {
	w := newWorld(t)
	url := fmt.Sprintf("/api/v1/schools/%d/lessons/", w.school)
	monday := noon.AddDate(0, 0, -2)

	// Held on time: one learner present, one late.
	onTime, first := w.add(t, w.class, monday.Add(-3*time.Hour), "completed")
	w.came(t, onTime, w.teacher, monday.Add(-3*time.Hour-4*time.Minute))
	w.mark(t, first, w.amina, "present")
	w.mark(t, first, w.brian, "late")
	// Held twelve minutes late: the register wasn't taken, but Amina opened the room.
	late, _ := w.add(t, w.class, monday, "scheduled")
	w.came(t, late, w.teacher, monday.Add(12*time.Minute))
	w.exec(t, `INSERT INTO live_class_register (session_id, student_id, joined_at) VALUES ($1, $2, $3)`, late, w.amina, monday.Add(time.Minute))
	// Nobody came to the other teacher's; one is cancelled, one is on now without its teacher, one is still to come.
	missed, _ := w.add(t, w.otherClass, monday.Add(3*time.Hour), "scheduled")
	w.add(t, w.otherClass, monday.AddDate(0, 0, 1), "cancelled")
	w.add(t, w.otherClass, noon.Add(-10*time.Minute), "scheduled")
	w.add(t, w.class, noon.AddDate(0, 0, 1), "scheduled")
	// Last week's isn't this week's.
	before, _ := w.add(t, w.class, monday.AddDate(0, 0, -7), "completed")

	// A third teacher has a class and scheduled nothing for it this week.
	idle := w.Person("teacher", "subject_teacher", w.school)
	idleClass := w.Class(w.school, idle)
	w.Enrol(idleClass, w.brian)

	code, body := w.Call(w.head, http.MethodGet, url, nil)
	if code != http.StatusOK {
		t.Fatalf("page: %d %v", code, body)
	}
	if body["start"] != "2026-09-14" || body["end"] != "2026-09-20" || body["count"] != 6.0 {
		t.Errorf("week: %v to %v, %v lessons", body["start"], body["end"], body["count"])
	}
	totals := body["totals"].(map[string]any)
	for key, want := range map[string]any{"scheduled": 6.0, "upcoming": 1.0, "cancelled": 1.0, "missed": 1.0, "now": 1.0, "waiting": 1.0, "unmarked": 1.0, "completed": 1.0} {
		if totals[key] != want {
			t.Errorf("%s = %v, want %v", key, totals[key], want)
		}
	}
	for key, want := range map[string]string{"held": "2/3", "on_time": "1/2", "attendance": "3/4", "learners_on_time": "2/3"} {
		if got := share(totals[key]); got != want {
			t.Errorf("%s = %s, want %s", key, got, want)
		}
	}
	teachers := body["teachers"].([]any)
	if len(teachers) != 3 {
		t.Fatalf("teachers: %v", teachers)
	}
	top := teachers[0].(map[string]any)
	if testkit.ID(top) != w.other || top["missed"] != 1.0 || share(top["held"]) != "0/1" || len(top["classes"].([]any)) != 1 {
		t.Errorf("whoever missed the most comes first: %v", top)
	}
	if last := teachers[2].(map[string]any); testkit.ID(last) != idle || last["scheduled"] != 0.0 || len(last["classes"].([]any)) != 1 {
		t.Errorf("a teacher who scheduled nothing comes last: %v", last)
	}

	if _, only := w.Call(w.head, http.MethodGet, url+"?state=missed", nil); only["count"] != 1.0 ||
		testkit.ID(only["lessons"].([]any)[0].(map[string]any)) != missed || only["totals"].(map[string]any)["scheduled"] != 6.0 {
		t.Errorf("the missed ones, with the week's figures: %v", only)
	}
	if _, theirs := w.Call(w.head, http.MethodGet, url+fmt.Sprintf("?teacher=%d&page_size=2&page=2", w.teacher), nil); theirs["count"] != 3.0 || len(theirs["lessons"].([]any)) != 1 {
		t.Errorf("one teacher's second page: %v", theirs)
	}
	if _, last := w.Call(w.head, http.MethodGet, url+"?back=1", nil); last["count"] != 1.0 || testkit.ID(last["lessons"].([]any)[0].(map[string]any)) != before {
		t.Errorf("last week: %v", last)
	}

	code, one := w.Call(w.head, http.MethodGet, fmt.Sprintf("%s%d/", url, late), nil)
	if code != http.StatusOK {
		t.Fatalf("lesson: %d %v", code, one)
	}
	if l := one["lesson"].(map[string]any); l["late_minutes"] != 12.0 || l["state"] != stateHeld || l["register"] != false {
		t.Errorf("the late lesson: %v", l)
	}
	seen := map[int64]string{}
	for _, row := range one["learners"].([]any) {
		r := row.(map[string]any)
		seen[testkit.ID(r)] = fmt.Sprint(r["status"], " ", r["marked"])
	}
	if seen[w.amina] != "present false" || seen[w.brian] != "absent false" {
		t.Errorf("its learners: %v", seen)
	}

	// What Maple works out from the room after the class is the same, and still isn't a register anyone took.
	w.exec(t, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id, worked_out)
		SELECT x.status, 0, now(), s.lesson_id, x.learner, true FROM live_sessions_livesession s,
		  (VALUES ('present', $2::bigint), ('absent', $3::bigint)) x(status, learner) WHERE s.id = $1`, late, w.amina, w.brian)
	if _, again := w.Call(w.head, http.MethodGet, url, nil); again["totals"].(map[string]any)["unmarked"] != 1.0 || share(again["totals"].(map[string]any)["attendance"]) != "3/4" {
		t.Errorf("after the attendance was worked out: %v", again["totals"])
	}
}

func TestOnlyASchoolsLeadersFollowItsLessons(t *testing.T) {
	w := newWorld(t)
	session, _ := w.add(t, w.class, noon, "scheduled")
	url := fmt.Sprintf("/api/v1/schools/%d/lessons/", w.school)
	elsewhere := w.School("Other School")
	theirHead := w.Person("institution", "headteacher", elsewhere)
	for name, who := range map[string]int64{"teacher": w.teacher, "learner": w.amina, "registrar": w.Person("institution", "registrar", w.school), "another school's head": theirHead} {
		for _, path := range []string{url, fmt.Sprintf("%s%d/", url, session)} {
			if code, _ := w.Call(who, http.MethodGet, path, nil); code != http.StatusForbidden {
				t.Errorf("%s reading %s: %d", name, path, code)
			}
		}
	}
	if code, _ := w.Call(theirHead, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/lessons/%d/", elsewhere, session), nil); code != http.StatusNotFound {
		t.Errorf("another school's lesson through one's own school: %d", code)
	}
	for _, bad := range []string{"period=year", "back=-1", "back=53", "period=term&back=1", "state=late", "page=0", "page_size=501"} {
		if code, _ := w.Call(w.head, http.MethodGet, url+"?"+bad, nil); code != http.StatusBadRequest {
			t.Errorf("%s: %d", bad, code)
		}
	}
	if code, body := w.Call(w.head, http.MethodGet, url+"?period=term", nil); code != http.StatusConflict || body["code"] != "no_term" {
		t.Errorf("no term: %d %v", code, body)
	}
	w.Term(w.school)
	if code, _ := w.Call(w.head, http.MethodGet, url+"?period=term", nil); code != http.StatusOK {
		t.Errorf("term: %d", code)
	}
}
