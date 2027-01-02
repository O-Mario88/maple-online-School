package livesessions

import (
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	sessionsURL  = "/api/v1/live-sessions/live-session/"
	remindersURL = "/api/v1/live-sessions/session-reminder/"
	recoveryURL  = "/api/v1/live-sessions/missed-recovery/"
	meet         = "https://meet.google.com/abc-defg-hij"
)

func itoa(id int64) string { return strconv.FormatInt(id, 10) }

type world struct {
	w                                              *testkit.World
	school, teacher, colleague, student, classmate int64
	parent, outsider, class, lesson, draftLesson   int64
}

func newWorld(t *testing.T) world {
	tw := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(tw.Pool), access.NewLiveAllowance(tw.Pool), tw.Auth.RequireUser,
		WithPhotos(media.NewPhotoLinks(tw.Pool, media.NewSigner([]byte("test"), time.Hour)))).Mount(r)
	tw.Router = r
	w := world{w: tw, school: tw.School("Live School")}
	w.teacher = tw.Person("teacher", "subject_teacher", w.school)
	w.colleague = tw.Person("teacher", "subject_teacher", w.school)
	w.student = tw.Person("student", "student", w.school)
	w.classmate = tw.Person("student", "student", w.school)
	w.parent = tw.Person("parent", "", 0)
	w.outsider = tw.Person("teacher", "subject_teacher", tw.School("Other School"))
	w.class = tw.Class(w.school, w.teacher)
	tw.Enrol(w.class, w.student)
	tw.Enrol(w.class, w.classmate)
	tw.LinkParent(w.parent, w.student, "approved")
	w.lesson = w.addLesson(t, "published")
	w.draftLesson = w.addLesson(t, "draft")
	return w
}

// nextSlot spaces test lessons two hours apart so their live sessions never clash
// unless a test means them to.
var nextSlot atomic.Int32

func (w world) addLesson(t *testing.T, mode string) int64 {
	t.Helper()
	return w.lessonAt(t, mode, w.class, time.Now().Add(48*time.Hour+time.Duration(nextSlot.Add(2))*time.Hour))
}

func (w world) lessonAt(t *testing.T, mode string, class int64, at time.Time) int64 {
	t.Helper()
	var id int64
	err := w.w.Pool.QueryRow(t.Context(), `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
		VALUES ('Cells', $1, $3, now(), $2) RETURNING id`, mode, class, at).Scan(&id)
	if err != nil {
		t.Fatalf("add lesson: %v", err)
	}
	return id
}

func (w world) session(t *testing.T, lesson int64) int64 {
	t.Helper()
	code, body := w.w.Call(w.teacher, http.MethodPost, sessionsURL, map[string]any{"lesson": lesson, "meeting_link": meet})
	if code != http.StatusCreated {
		t.Fatalf("create session: %d %v", code, body)
	}
	return testkit.ID(body)
}

// startsIn moves a session's start to d from now, for an hour, as its teacher moves one that hasn't started.
func (w world) startsIn(t *testing.T, session int64, d time.Duration) {
	t.Helper()
	if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_sessions_livesession SET scheduled_start = now() + interval '90 days' WHERE id = $1`, session); err != nil {
		t.Fatalf("before it starts: %v", err)
	}
	start := time.Now().Add(d)
	if d > 0 {
		body := map[string]any{"scheduled_start": start.Format(time.RFC3339), "duration_minutes": 60, "anyway": true}
		if code, res := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(session)+"/", body); code != http.StatusOK {
			t.Fatalf("reschedule session: %d %v", code, res)
		}
		return
	}
	// Nobody can move a class into the past, so its time goes by in the database.
	if _, err := w.w.Pool.Exec(t.Context(), `WITH s AS (UPDATE live_sessions_livesession SET scheduled_start = $2, duration_minutes = 60, ended_at = NULL WHERE id = $1 RETURNING id, duration_minutes)
		UPDATE live_reservations r SET slot = tstzrange($2, $2::timestamptz + make_interval(mins => s.duration_minutes), '[)') FROM s WHERE r.session_id = s.id`, session, start); err != nil {
		t.Fatalf("let the time come: %v", err)
	}
}

// T-03 (LP-008, D1): a learner gets the room link only by joining, from 15 minutes before the start until
// it ends; lists and the detail show it only to the people who run the session.
func TestLearnersGetTheRoomLinkOnlyByJoiningInItsWindow(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	join := func() (int, map[string]any) {
		return w.w.Call(w.student, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil)
	}
	linkIn := func(body map[string]any) string { link, _ := body["meeting_link"].(string); return link }

	if code, res := join(); code != http.StatusConflict {
		t.Errorf("a session with no start time can't be joined yet: want 409, got %d %v", code, res)
	}
	w.startsIn(t, id, 2*time.Hour)
	_, list := w.w.Call(w.student, http.MethodGet, sessionsURL, nil)
	for _, row := range list["results"].([]any) {
		if link := linkIn(row.(map[string]any)); link != "" {
			t.Errorf("a learner's list carries no room link, got %q", link)
		}
	}
	if _, one := w.w.Call(w.student, http.MethodGet, sessionsURL+itoa(id)+"/", nil); linkIn(one) != "" {
		t.Errorf("a learner's session detail carries no room link, got %q", linkIn(one))
	}
	if _, one := w.w.Call(w.teacher, http.MethodGet, sessionsURL+itoa(id)+"/", nil); linkIn(one) != meet {
		t.Errorf("the class's teacher still sees the link they set, got %q", linkIn(one))
	}
	if code, res := join(); code != http.StatusConflict {
		t.Errorf("two hours early: want 409, got %d %v", code, res)
	}
	w.startsIn(t, id, 10*time.Minute)
	if code, res := join(); code != http.StatusOK || linkIn(res) != meet {
		t.Errorf("ten minutes before the start: want 200 with the link, got %d %v", code, res)
	}
	w.startsIn(t, id, -2*time.Hour)
	if code, res := join(); code != http.StatusConflict {
		t.Errorf("after it ended: want 409, got %d %v", code, res)
	}
}

func TestWhoSeesAndRunsLiveSessions(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	hidden := w.session(t, w.draftLesson)

	for name, user := range map[string]int64{"teacher": w.teacher, "student": w.student, "parent": w.parent} {
		_, page := w.w.Call(user, http.MethodGet, sessionsURL, nil)
		if !testkit.Contains(testkit.IDs(page), id) {
			t.Errorf("%s should see the session: %v", name, page)
		}
	}
	// LP-008 / PC-012 (D1): Parents see their child's session on the schedule, but never receive its meeting_link
	// and cannot join the live room. Enrolled learners and the class's teacher can join.
	_, parentPage := w.w.Call(w.parent, http.MethodGet, sessionsURL, nil)
	for _, raw := range parentPage["results"].([]any) {
		row := raw.(map[string]any)
		if link, _ := row["meeting_link"].(string); link != "" {
			t.Errorf("parent list must not expose meeting_link, got %q", link)
		}
	}
	_, parentDetail := w.w.Call(w.parent, http.MethodGet, sessionsURL+itoa(id)+"/", nil)
	if link, _ := parentDetail["meeting_link"].(string); link != "" {
		t.Errorf("parent detail must not expose meeting_link, got %q", link)
	}
	if code, _ := w.w.Call(w.parent, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil); code != http.StatusForbidden {
		t.Errorf("parent joining live session must be 403, got %d", code)
	}
	w.startsIn(t, id, 5*time.Minute)
	if code, res := w.w.Call(w.student, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil); code != http.StatusOK || res["meeting_link"] != meet {
		t.Errorf("enrolled student joining live session: want 200 with link, got %d %v", code, res)
	}
	if code, res := w.w.Call(w.teacher, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil); code != http.StatusOK || res["meeting_link"] != meet {
		t.Errorf("class teacher joining live session: want 200 with link, got %d %v", code, res)
	}
	// Joining puts a learner on the class's register from the first time they come in; the teacher isn't on it.
	var first time.Time
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT joined_at FROM live_class_register WHERE session_id = $1 AND student_id = $2`, id, w.student).Scan(&first); err != nil {
		t.Fatalf("the learner's join on the register: %v", err)
	}
	if code, _ := w.w.Call(w.student, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil); code != http.StatusOK {
		t.Fatalf("join again: %d", code)
	}
	var again time.Time
	var onRegister int
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT (SELECT joined_at FROM live_class_register WHERE session_id = $1 AND student_id = $2),
		  (SELECT count(*) FROM live_class_register WHERE session_id = $1 AND student_id = $3)`, id, w.student, w.teacher).Scan(&again, &onRegister); err != nil || !again.Equal(first) || onRegister != 0 {
		t.Errorf("a second join keeps the first time (%v, was %v) and the teacher isn't on the register (%d): %v", again, first, onRegister, err)
	}
	if _, page := w.w.Call(w.student, http.MethodGet, sessionsURL, nil); testkit.Contains(testkit.IDs(page), hidden) {
		t.Errorf("a draft lesson's session stays with staff")
	}
	if code, _ := w.w.Call(w.outsider, http.MethodGet, sessionsURL+itoa(id)+"/", nil); code != http.StatusNotFound {
		t.Errorf("another school: want 404, got %d", code)
	}
	_, one := w.w.Call(w.student, http.MethodGet, sessionsURL+itoa(id)+"/", nil)
	if one["title"] != "Cells" || one["hostName"] == "" || one["scheduledStart"] == nil {
		t.Errorf("session shape: %v", one)
	}
	var level string
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT cl.name FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, w.class).Scan(&level); err != nil {
		t.Fatal(err)
	}
	_, listed := w.w.Call(w.student, http.MethodGet, sessionsURL, nil)
	if one["level"] != level || listed["results"].([]any)[0].(map[string]any)["level"] != level {
		t.Errorf("a session names its class's level, %q: %v", level, one["level"])
	}

	refused := []struct {
		name string
		user int64
		body map[string]any
		want int
	}{
		{"a second session for the lesson", w.teacher, map[string]any{"lesson": w.lesson, "meeting_link": meet}, http.StatusBadRequest},
		{"a link that isn't Google Meet", w.teacher, map[string]any{"lesson": w.addLesson(t, "published"), "meeting_link": "https://evil.example/meet"}, http.StatusBadRequest},
		{"a zoom link sent as Meet", w.teacher, map[string]any{"lesson": w.addLesson(t, "published"), "meeting_link": "https://us02web.zoom.us/j/1"}, http.StatusBadRequest},
		{"a student", w.student, map[string]any{"lesson": w.addLesson(t, "published"), "meeting_link": meet}, http.StatusForbidden},
		// Colleagues can't see another teacher's lessons, so the lesson "doesn't exist" for them.
		{"a colleague", w.colleague, map[string]any{"lesson": w.addLesson(t, "published"), "meeting_link": meet}, http.StatusBadRequest},
	}
	for _, r := range refused {
		if code, body := w.w.Call(r.user, http.MethodPost, sessionsURL, r.body); code != r.want {
			t.Errorf("%s: want %d, got %d %v", r.name, r.want, code, body)
		}
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPost, sessionsURL, map[string]any{"lesson": w.addLesson(t, "published"), "meeting_link": "https://us02web.zoom.us/j/123", "provider": "zoom"}); code != http.StatusCreated {
		t.Errorf("a zoom link with the zoom provider is fine: %d", code)
	}

	if code, _ := w.w.Call(w.student, http.MethodPatch, sessionsURL+itoa(id)+"/", map[string]any{"status": "cancelled"}); code != http.StatusForbidden {
		t.Errorf("a student changing a session: want 403, got %d", code)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPost, sessionsURL+"provision-webinar/", map[string]any{"title": "x"}); code != http.StatusServiceUnavailable {
		t.Errorf("automatic meeting links aren't set up yet: want 503, got %d", code)
	}
}

func TestRemindersAreForStaff(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	soon := time.Now().Add(time.Hour).Format(time.RFC3339)

	if code, _ := w.w.Call(w.student, http.MethodPost, remindersURL, map[string]any{"session": id, "send_at": soon}); code != http.StatusForbidden {
		t.Errorf("a student adding a reminder: want 403, got %d", code)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodPost, remindersURL, map[string]any{"session": id, "send_at": "2020-01-01T00:00:00Z"}); code != http.StatusBadRequest {
		t.Errorf("a reminder in the past: want 400, got %d", code)
	}
	code, rem := w.w.Call(w.teacher, http.MethodPost, remindersURL, map[string]any{"session": id, "send_at": soon})
	if code != http.StatusCreated {
		t.Fatalf("add reminder: %d %v", code, rem)
	}
	if _, page := w.w.Call(w.teacher, http.MethodGet, remindersURL+"?session="+itoa(id), nil); !testkit.Contains(testkit.IDs(page), testkit.ID(rem)) {
		t.Errorf("teacher lists reminders: %v", page)
	}
	if code, _ := w.w.Call(w.teacher, http.MethodDelete, remindersURL+itoa(testkit.ID(rem))+"/", nil); code != http.StatusNoContent {
		t.Errorf("remove reminder: %d", code)
	}
}

// held makes a session an hour-long class that ended ten minutes ago.
func (w world) held(t *testing.T, session int64) {
	t.Helper()
	if _, err := w.w.Pool.Exec(t.Context(), `UPDATE live_sessions_livesession SET scheduled_start = now() - interval '70 minutes', duration_minutes = 60 WHERE id = $1`, session); err != nil {
		t.Fatal(err)
	}
}

// Catch-up work is for whoever missed a class that was held. It could be opened for a learner who had attended, and a
// learner could only ask for it one class at a time (audit F-29).
func TestCatchUpWorkIsForWhoeverMissedTheClass(t *testing.T) {
	w := newWorld(t)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.w.Pool.Exec(t.Context(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	first, second := w.session(t, w.lesson), w.session(t, w.addLesson(t, "published"))
	open := func(session, student int64) (int, map[string]any) {
		return w.w.Call(w.teacher, http.MethodPost, recoveryURL, map[string]any{"session": session, "student": student, "summary": "Read pages 4 to 6."})
	}
	if code, body := open(first, w.student); code != http.StatusConflict || body["code"] != "not_held" {
		t.Errorf("a class still to come: want 409, got %d %v", code, body)
	}
	w.held(t, first)
	w.held(t, second)
	joins := func(session, student int64, minutesAgo int) {
		exec(`INSERT INTO live_class_register (session_id, student_id, joined_at) VALUES ($1, $2, now() - make_interval(mins => $3::int))`, session, student, minutesAgo)
	}
	joins(first, w.classmate, 69)
	if code, body := open(first, w.classmate); code != http.StatusConflict || body["code"] != "attended" {
		t.Errorf("a learner who came: want 409, got %d %v", code, body)
	}
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('absent', 0, now(), $1, $2)`, w.lesson, w.classmate)
	if code, body := open(first, w.classmate); code != http.StatusCreated {
		t.Errorf("a learner the teacher marked absent: want 201, got %d %v", code, body)
	}
	joins(second, w.classmate, 25)
	if code, body := open(second, w.classmate); code != http.StatusCreated {
		t.Errorf("a learner who saw the last quarter: want 201, got %d %v", code, body)
	}
	for _, session := range []int64{first, second} {
		if code, body := open(session, w.student); code != http.StatusCreated {
			t.Fatalf("a learner who never came: %d %v", code, body)
		}
	}

	all := func(who int64) []any {
		t.Helper()
		code, body := w.w.Call(who, http.MethodGet, recoveryURL, nil)
		if code != http.StatusOK {
			t.Fatalf("user %d's catch-up work: %d %v", who, code, body)
		}
		return body["results"].([]any)
	}
	for name, one := range map[string]struct {
		who  int64
		want int
	}{"the learner": {w.student, 2}, "their parent": {w.parent, 2}, "the class's teacher": {w.teacher, 4}, "a colleague": {w.colleague, 0}, "another school's teacher": {w.outsider, 0}} {
		if got := all(one.who); len(got) != one.want {
			t.Errorf("%s sees %d pieces of catch-up work, want %d: %v", name, len(got), one.want, got)
		}
	}
	for _, row := range all(w.student) {
		if r := row.(map[string]any); r["student"] != float64(w.student) || r["topic"] != "Cells" || r["session_date"] == nil {
			t.Errorf("the learner's own, with its class: %v", r)
		}
	}
	// A learner who left the class no longer sees its work.
	exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, w.class, w.student)
	if got := all(w.student); len(got) != 0 {
		t.Errorf("after leaving the class: %v", got)
	}
}

func TestMissedSessionRecovery(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	w.held(t, id)

	code, rec := w.w.Call(w.teacher, http.MethodPost, recoveryURL, map[string]any{"session": id, "student": w.student, "summary": "Watch the replay and answer 3 questions."})
	if code != http.StatusCreated {
		t.Fatalf("open recovery: %d %v", code, rec)
	}
	path := recoveryURL + itoa(testkit.ID(rec)) + "/"
	if code, _ := w.w.Call(w.teacher, http.MethodPost, recoveryURL, map[string]any{"session": id, "student": w.student}); code != http.StatusBadRequest {
		t.Errorf("a second recovery for the same student: want 400, got %d", code)
	}

	_, staff := w.w.Call(w.teacher, http.MethodGet, recoveryURL+"?session="+itoa(id), nil)
	_, own := w.w.Call(w.student, http.MethodGet, recoveryURL+"?session="+itoa(id), nil)
	_, other := w.w.Call(w.classmate, http.MethodGet, recoveryURL+"?session="+itoa(id), nil)
	if len(testkit.IDs(staff)) != 1 || len(testkit.IDs(own)) != 1 || len(testkit.IDs(other)) != 0 {
		t.Errorf("only staff and the student see a recovery: staff=%v own=%v other=%v", staff, own, other)
	}

	if code, _ := w.w.Call(w.student, http.MethodPatch, path, map[string]any{"recovery_status": "verified"}); code != http.StatusForbidden {
		t.Errorf("a student verifying their own recovery: want 403, got %d", code)
	}
	if code, _ := w.w.Call(w.parent, http.MethodPatch, path, map[string]any{"recovery_status": "submitted"}); code != http.StatusForbidden {
		t.Errorf("a parent submitting for the student: want 403, got %d", code)
	}
	code, sub := w.w.Call(w.student, http.MethodPatch, path, map[string]any{"summary": "I learned how cells divide.", "recovery_status": "submitted"})
	if code != http.StatusOK || sub["submitted_at"] == nil {
		t.Errorf("student submits: %d %v", code, sub)
	}
	if code, ver := w.w.Call(w.teacher, http.MethodPatch, path, map[string]any{"recovery_status": "verified"}); code != http.StatusOK || ver["recovery_status"] != "verified" {
		t.Errorf("teacher verifies: %d %v", code, ver)
	}
}

func TestNoDoubleBooking(t *testing.T) {
	w := newWorld(t)
	at := time.Now().Add(30 * 24 * time.Hour).Truncate(time.Hour)
	post := func(lesson int64, start time.Time) (int, map[string]any) {
		return w.w.Call(w.teacher, http.MethodPost, sessionsURL, map[string]any{
			"lesson": lesson, "meeting_link": meet, "scheduled_start": start.Format(time.RFC3339), "duration_minutes": 60,
		})
	}

	code, first := post(w.lessonAt(t, "published", w.class, at), at)
	if code != http.StatusCreated {
		t.Fatalf("first session: %d %v", code, first)
	}
	if code, res := post(w.lessonAt(t, "published", w.class, at), at.Add(30*time.Minute)); code != http.StatusConflict {
		t.Errorf("the same class can't have two live sessions at once: %d %v", code, res)
	}
	otherClass := w.w.Class(w.school, w.teacher)
	if code, _ := post(w.lessonAt(t, "published", otherClass, at), at.Add(45*time.Minute)); code != http.StatusConflict {
		t.Errorf("the same teacher can't teach two live sessions at once: %d", code)
	}
	if code, _ := post(w.lessonAt(t, "published", w.class, at), at.Add(60*time.Minute)); code != http.StatusCreated {
		t.Errorf("back-to-back sessions are fine: %d", code)
	}

	if code, _ := w.w.Call(w.teacher, http.MethodPatch, sessionsURL+itoa(testkit.ID(first))+"/", map[string]any{"status": "cancelled"}); code != http.StatusOK {
		t.Fatalf("cancel: %d", code)
	}
	if code, _ := post(w.lessonAt(t, "published", otherClass, at), at); code != http.StatusCreated {
		t.Errorf("a cancelled session frees its time: %d", code)
	}

	// Two requests racing for the same hour: exactly one wins.
	raceTeacher := w.w.Person("teacher", "subject_teacher", w.school)
	raceClass := w.w.Class(w.school, raceTeacher)
	raceAt := at.Add(5 * time.Hour)
	lessons := []int64{w.lessonAt(t, "published", raceClass, raceAt), w.lessonAt(t, "published", raceClass, raceAt)}
	codes := make([]int, len(lessons))
	var wg sync.WaitGroup
	for i, lesson := range lessons {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i], _ = w.w.Call(raceTeacher, http.MethodPost, sessionsURL, map[string]any{
				"lesson": lesson, "meeting_link": meet, "scheduled_start": raceAt.Format(time.RFC3339),
			})
		}()
	}
	wg.Wait()
	created, clashed := 0, 0
	for _, c := range codes {
		switch c {
		case http.StatusCreated:
			created++
		case http.StatusConflict:
			clashed++
		}
	}
	if created != 1 || clashed != 1 {
		t.Errorf("racing for the same hour: want one 201 and one 409, got %v", codes)
	}
}

// A school class's session names the school day's lesson period it starts on, counted without the breaks, as
// the learner's timetable does ("Period 4"); one that starts between periods names none.
func TestASessionNamesTheLessonPeriodItStartsOn(t *testing.T) {
	w := newWorld(t)
	for _, p := range [][3]string{{"08:00", "08:40", ""}, {"08:40", "09:20", ""}, {"09:20", "10:00", ""}, {"10:00", "10:20", "Break"}, {"10:20", "11:00", ""}} {
		if _, err := w.w.Pool.Exec(t.Context(), `INSERT INTO school_timetable_periods (institution_id, starts, ends, label) VALUES ($1, $2, $3, $4)`,
			w.school, p[0], p[1], p[2]); err != nil {
			t.Fatalf("add period: %v", err)
		}
	}
	kampala := time.FixedZone("EAT", 3*3600)
	day := time.Now().In(kampala).AddDate(0, 0, 9)
	at := func(clock string) time.Time {
		t2, _ := time.ParseInLocation("2006-01-02 15:04", day.Format(time.DateOnly)+" "+clock, kampala)
		return t2
	}
	onPeriod := w.session(t, w.lessonAt(t, "published", w.class, at("10:20")))
	between := w.session(t, w.lessonAt(t, "published", w.class, at("15:05")))

	_, list := w.w.Call(w.student, http.MethodGet, sessionsURL, nil)
	periods := map[int64]any{}
	for _, row := range list["results"].([]any) {
		r := row.(map[string]any)
		periods[testkit.ID(r)] = r["period"]
	}
	if got := periods[onPeriod]; got != float64(4) {
		t.Errorf("a session at 10:20 starts on period 4 (the break isn't counted): got %v", got)
	}
	if got, ok := periods[between]; !ok || got != nil {
		t.Errorf("a session at 15:05 starts on no period: got %v (listed %v)", got, ok)
	}
}

// Audit D-26: the class's learners are told when a live class is scheduled for a lesson they can see.
func TestLearnersAreToldOfANewLiveClass(t *testing.T) {
	w := newWorld(t)
	notes := func(user int64) int64 {
		var n int64
		if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'live_class'
			AND title = 'New live class: Cells' AND link = '/learn/live' AND body LIKE '%scheduled%'`, user).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	w.session(t, w.lesson)
	for name, user := range map[string]int64{"the learner": w.student, "a classmate": w.classmate} {
		if n := notes(user); n != 1 {
			t.Errorf("%s has %d notices of the new class, want 1", name, n)
		}
	}
	for name, user := range map[string]int64{"the teacher": w.teacher, "a teacher at another school": w.outsider, "a parent": w.parent} {
		if n := notes(user); n != 0 {
			t.Errorf("%s was told of the class: %d", name, n)
		}
	}
	w.session(t, w.draftLesson)
	if n := notes(w.student); n != 1 {
		t.Errorf("a class on a draft lesson, which learners can't see, told them: %d notices", n)
	}
}
