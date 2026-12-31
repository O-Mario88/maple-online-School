package teacherattendance

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const registerURL = "/api/v1/teacher/attendance/"

type world struct {
	w                                *testkit.World
	teacher, leader, outsider        int64
	engaged, partial, late, absentee int64
	stranger, class, session, lesson int64
	start                            time.Time
}

// newWorld is a class that met two hours ago for an hour: one learner was there throughout and engaged,
// one came 22 minutes late and stayed 38, one came 8 minutes late and stayed, and one never came.
func newWorld(t *testing.T) world {
	tw := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(tw.Pool, nil, tw.Auth.RequireUser).Mount(r)
	tw.Router = r
	school := tw.School("Register School")
	w := world{w: tw, start: time.Now().Add(-2 * time.Hour).Truncate(time.Minute)}
	w.teacher = tw.Person("teacher", "subject_teacher", school)
	w.leader = tw.Person("teacher", "headteacher", school)
	w.outsider = tw.Person("teacher", "subject_teacher", tw.School("Other Register School"))
	w.class = tw.Class(school, w.teacher)
	for _, id := range []*int64{&w.engaged, &w.partial, &w.late, &w.absentee} {
		*id = tw.Person("student", "student", school)
		tw.Enrol(w.class, *id)
	}
	w.stranger = tw.Person("student", "student", school)
	// An S3 class in the school's Mathematics: the register calls its course O-Level Mathematics.
	w.exec(t, `WITH offered AS (
		  INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		  SELECT true, 'Mathematics', $2, id FROM curriculum_subject WHERE name = 'Mathematics' ORDER BY id LIMIT 1 RETURNING id)
		UPDATE classes_class SET institution_subject_id = (SELECT id FROM offered),
		  class_level_id = (SELECT id FROM curriculum_classlevel WHERE name = 'S3') WHERE id = $1`, w.class, school)
	t.Cleanup(func() {
		_, _ = tw.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, w.class)
		_, _ = tw.Pool.Exec(context.Background(), `DELETE FROM institutions_institutionsubject WHERE institution_id = $1`, school)
	})
	w.lesson = w.scalar(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ('Quadratic Equations', 'published', $1, now(), now(), $2) RETURNING id`, w.start, w.class)
	w.session = w.scalar(t, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.jit.si/maple-register', 'jitsi', $1, 60, 30, 4, 'completed', 'none', $2) RETURNING id`, w.start, w.lesson)
	w.joined(t, w.engaged, -1, 60, 92)
	w.joined(t, w.partial, 22, 60, 34)
	w.joined(t, w.late, 8, 60, 61)
	recording := w.scalar(t, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, poster_key)
		VALUES ('https://recordings.example.test/quadratics.mp4', 3600, now(), $1, 'register/board.jpg') RETURNING id`, w.lesson)
	w.exec(t, `INSERT INTO lessons_recording_chapters (recording_id, starts_at_seconds, title)
		VALUES ($1, 0, 'Introduction'), ($1, 135, 'Reviewing Quadratic Equations'), ($1, 465, 'Factorization Method')`, recording)
	return w
}

func (w world) joined(t *testing.T, student int64, fromStart, untilStart int, engagement int) {
	t.Helper()
	w.exec(t, `INSERT INTO live_class_register (session_id, student_id, joined_at, left_at, engagement_pct) VALUES ($1, $2, $3, $4, $5)`,
		w.session, student, w.start.Add(time.Duration(fromStart)*time.Minute), w.start.Add(time.Duration(untilStart)*time.Minute), engagement)
}

func (w world) scalar(t *testing.T, query string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.w.Pool.QueryRow(t.Context(), query, args...).Scan(&id); err != nil {
		t.Fatalf("fixture: %v", err)
	}
	return id
}

func (w world) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := w.w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatalf("fixture: %v", err)
	}
}

func (w world) sessionURL() string { return registerURL + strconv.FormatInt(w.session, 10) + "/" }

func rowOf(t *testing.T, body map[string]any, student int64) map[string]any {
	t.Helper()
	rows, _ := body["students"].([]any)
	for _, r := range rows {
		row, _ := r.(map[string]any)
		if int64(row["id"].(float64)) == student {
			return row
		}
	}
	t.Fatalf("no row for learner %d in %v", student, body["students"])
	return nil
}

func TestTheRegisterWorksOutEachLearnersStatusFromTheRoom(t *testing.T) {
	w := newWorld(t)
	code, body := w.w.Call(w.teacher, http.MethodGet, registerURL, nil)
	if code != http.StatusOK {
		t.Fatalf("register: %d %v", code, body)
	}
	session, _ := body["session"].(map[string]any)
	if session == nil || int64(session["id"].(float64)) != w.session || int64(session["lesson"].(float64)) != w.lesson || session["topic"] != "Quadratic Equations" || session["status"] != "completed" ||
		session["course"] != "O-Level Mathematics" {
		t.Fatalf("without ?session the teacher's latest class opens: %v", session)
	}
	want := map[int64]struct {
		status  string
		minutes float64
	}{
		w.engaged: {"present_engaged", 61}, w.partial: {"partial", 38}, w.late: {"late", 52}, w.absentee: {"absent", 0},
	}
	for id, x := range want {
		row := rowOf(t, body, id)
		if row["status"] != x.status || row["auto_status"] != x.status || row["minutes"] != x.minutes {
			t.Errorf("learner %d: %v, want %s for %v minutes", id, row, x.status, x.minutes)
		}
	}
	if rowOf(t, body, w.absentee)["joined_at"] != nil || rowOf(t, body, w.absentee)["engagement_pct"] != nil {
		t.Errorf("a learner who never came has no join or engagement: %v", rowOf(t, body, w.absentee))
	}
	counts, _ := body["counts"].(map[string]any)
	if counts["total"] != 4.0 || counts["present"] != 2.0 || counts["engaged"] != 1.0 || counts["partial"] != 1.0 || counts["late"] != 1.0 || counts["absent"] != 1.0 || counts["excused"] != 0.0 {
		t.Errorf("counts: %v", counts)
	}
	rec, _ := session["recording"].(map[string]any)
	chapters, _ := rec["chapters"].([]any)
	if rec["url"] != "https://recordings.example.test/quadratics.mp4" || rec["poster_url"] != "/api/v1/site/assets/register/board.jpg" || len(chapters) != 3 {
		t.Fatalf("recording: %v", rec)
	}
	second, _ := chapters[1].(map[string]any)
	if second["starts_at_seconds"] != 135.0 || second["seconds"] != 330.0 || second["title"] != "Reviewing Quadratic Equations" {
		t.Errorf("a chapter runs until the next: %v", second)
	}
	if last, _ := chapters[2].(map[string]any); last["seconds"] != 3135.0 {
		t.Errorf("the last chapter runs to the recording's end: %v", last)
	}
	if reasons, _ := body["reason_codes"].([]any); len(reasons) != len(ReasonCodes) {
		t.Errorf("reason codes: %v", body["reason_codes"])
	}
}

// A parent's "Excuse an absence" says the class teacher sees it before the register, so the register starts from it.
func TestAnAbsenceAParentExplainedStartsAsExcused(t *testing.T) {
	w := newWorld(t)
	parent := w.w.Person("parent", "", 0)
	for _, child := range []int64{w.absentee, w.engaged} {
		w.exec(t, `INSERT INTO family_absence_excuses (parent_user_id, child_user_id, reason, note, excuse_date)
			VALUES ($1, $2, 'Sick', 'Fever', ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::date)`, parent, child, w.start)
	}
	_, body := w.w.Call(w.teacher, http.MethodGet, w.registerFor(), nil)
	row := rowOf(t, body, w.absentee)
	if row["status"] != "excused" || row["auto_status"] != "absent" || row["reason_code"] != guardianNote || row["notes"] != "Sick: Fever" || row["set_by"] != "" {
		t.Errorf("excused with what the parent said, and set by nobody yet: %v", row)
	}
	if came := rowOf(t, body, w.engaged); came["status"] != "present_engaged" || came["notes"] != "" {
		t.Errorf("a learner who came is present whatever was said: %v", came)
	}
	code, body := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []map[string]any{{"student": w.absentee, "status": "absent", "reason_code": "", "notes": ""}}})
	if code != http.StatusOK || rowOf(t, body, w.absentee)["status"] != "absent" {
		t.Errorf("the teacher decides: %d %v", code, body)
	}
}

func (w world) registerFor() string {
	return registerURL + "?session=" + strconv.FormatInt(w.session, 10)
}

func TestOnlyTheClassTeacherAndTheSchoolsLeadersSeeTheRegister(t *testing.T) {
	w := newWorld(t)
	if code, _ := w.w.Call(w.leader, http.MethodGet, registerURL+"?session="+strconv.FormatInt(w.session, 10), nil); code != http.StatusOK {
		t.Errorf("the school's leader: %d", code)
	}
	for _, who := range []int64{w.outsider, w.engaged} {
		if code, _ := w.w.Call(who, http.MethodGet, registerURL+"?session="+strconv.FormatInt(w.session, 10), nil); code != http.StatusForbidden {
			t.Errorf("user %d read the register: %d", who, code)
		}
		if code, _ := w.w.Call(who, http.MethodPut, w.sessionURL(), map[string]any{"changes": []any{}}); code != http.StatusForbidden {
			t.Errorf("user %d changed the register: %d", who, code)
		}
	}
	if code, _ := w.w.Call(w.teacher, http.MethodGet, registerURL+"?session=999999999", nil); code != http.StatusNotFound {
		t.Errorf("an unknown session: %d", code)
	}
	if code, body := w.w.Call(w.outsider, http.MethodGet, registerURL, nil); code != http.StatusOK || body["session"] != nil {
		t.Errorf("a teacher with no live class gets an empty register: %d %v", code, body)
	}
}

func TestATeacherOverridesAStatusWithAReasonAndMapleKeepsIt(t *testing.T) {
	w := newWorld(t)
	code, body := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []map[string]any{
		{"student": w.absentee, "status": "excused", "reason_code": "Medical Excuse", "notes": "Hospital letter from her guardian"},
		{"student": w.engaged, "status": "present_passive"},
	}})
	if code != http.StatusOK {
		t.Fatalf("save: %d %v", code, body)
	}
	row := rowOf(t, body, w.absentee)
	if row["status"] != "excused" || row["auto_status"] != "absent" || row["reason_code"] != "Medical Excuse" || row["notes"] != "Hospital letter from her guardian" || row["set_by"] == "" || row["set_at"] == nil {
		t.Errorf("the override: %v", row)
	}
	if counts, _ := body["counts"].(map[string]any); counts["excused"] != 1.0 || counts["absent"] != 0.0 || counts["engaged"] != 0.0 {
		t.Errorf("counts after saving: %v", counts)
	}
	var changes int
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM live_class_register_changes
		WHERE session_id = $1 AND changed_by = $2 AND ((student_id = $3 AND from_status = 'absent' AND to_status = 'excused' AND reason_code = 'Medical Excuse')
		  OR (student_id = $4 AND from_status = 'present_engaged' AND to_status = 'present_passive'))`, w.session, w.teacher, w.absentee, w.engaged).Scan(&changes); err != nil || changes != 2 {
		t.Errorf("the changes kept: %d %v", changes, err)
	}
	// The rest of Maple reads lessons_lessonattendance: an excused learner stays excused, a passive one was present.
	for student, want := range map[int64]string{w.absentee: "excused", w.engaged: "present"} {
		var status string
		var minutes int
		if err := w.w.Pool.QueryRow(t.Context(), `SELECT status, duration_minutes FROM lessons_lessonattendance WHERE lesson_id = $1 AND student_id = $2`,
			w.lesson, student).Scan(&status, &minutes); err != nil || status != want {
			t.Errorf("lesson attendance for %d: %q %v, want %q", student, status, err, want)
		}
	}
	// Saving the same status again changes nothing and keeps no new change.
	if code, _ := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []map[string]any{{"student": w.engaged, "status": "present_passive"}}}); code != http.StatusOK {
		t.Fatalf("save again: %d", code)
	}
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM live_class_register_changes WHERE session_id = $1`, w.session).Scan(&changes); err != nil || changes != 2 {
		t.Errorf("an unchanged status kept a change: %d %v", changes, err)
	}
	var rows int
	if err := w.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM lessons_lessonattendance WHERE lesson_id = $1 AND student_id = $2`, w.lesson, w.engaged).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("lesson attendance rows for one learner: %d %v", rows, err)
	}
}

func TestTheRegisterRefusesWhatItCannotKeep(t *testing.T) {
	w := newWorld(t)
	for name, change := range map[string]map[string]any{
		"an unknown status":        {"student": w.late, "status": "asleep"},
		"an unknown reason":        {"student": w.late, "status": "late", "reason_code": "Bored"},
		"a learner not in class":   {"student": w.stranger, "status": "present_engaged"},
		"notes past 1,000 letters": {"student": w.late, "status": "late", "notes": strings.Repeat("x", 1001)},
	} {
		if code, _ := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []any{change}}); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	later := w.scalar(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ('Next week', 'published', now() + interval '7 days', now(), now(), $1) RETURNING id`, w.class)
	upcoming := w.scalar(t, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.jit.si/maple-later', 'jitsi', now() + interval '7 days', 60, 30, 4, 'scheduled', 'none', $1) RETURNING id`, later)
	code, _ := w.w.Call(w.teacher, http.MethodPut, registerURL+strconv.FormatInt(upcoming, 10)+"/", map[string]any{"changes": []map[string]any{{"student": w.late, "status": "late"}}})
	if code != http.StatusConflict {
		t.Errorf("a class that hasn't started: %d", code)
	}
}

func TestTheReportIsTheRegisterAsCSV(t *testing.T) {
	w := newWorld(t)
	req := httptest.NewRequest(http.MethodGet, w.sessionURL()+"report/", nil)
	code, body := w.w.Raw(w.teacher, req)
	if code != http.StatusOK {
		t.Fatalf("report: %d %s", code, body)
	}
	lines := strings.Split(strings.TrimSpace(body), "\n")
	if len(lines) != 5 || !strings.HasPrefix(lines[0], "#,Student,Cohort,Attendance Status,Engagement Level,Engagement %,Join Time,Leave Time,Duration") {
		t.Fatalf("report lines: %q", lines)
	}
	if !strings.Contains(body, "Present Engaged,High,92%") || !strings.Contains(body, "Absent,None,,—,—,0m") {
		t.Errorf("report rows: %s", body)
	}
	if code, _ := w.w.Raw(w.outsider, httptest.NewRequest(http.MethodGet, w.sessionURL()+"report/", nil)); code != http.StatusForbidden {
		t.Errorf("an outsider's report: %d", code)
	}
}

func TestAutoStatus(t *testing.T) {
	start := time.Date(2026, 10, 29, 7, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	at := func(m int) *time.Time { x := start.Add(time.Duration(m) * time.Minute); return &x }
	pct := func(n int) *int { return &n }
	for _, c := range []struct {
		name         string
		joined, left *time.Time
		engagement   *int
		want         string
	}{
		{"never came", nil, nil, nil, "absent"},
		{"on time and engaged", at(-1), at(60), pct(92), "present_engaged"},
		{"on time, quiet", at(0), at(60), pct(58), "present_passive"},
		{"on time, no engagement reported", at(0), at(60), nil, "present_passive"},
		{"five minutes late is on time", at(5), at(60), pct(79), "present_engaged"},
		{"late but stayed", at(8), at(60), pct(61), "late"},
		{"under three quarters of the class", at(22), at(60), pct(34), "partial"},
		{"left early", at(0), at(37), pct(80), "partial"},
		{"never left the room", at(0), nil, pct(80), "present_engaged"},
	} {
		if got := autoStatus(start, end, c.joined, c.left, c.engagement); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}

func TestTheReportsFileNameIsASafeHeader(t *testing.T) {
	got := attachment("Attendance Quadratic Equations – Solving by Factorization 2026-10-29.csv")
	for _, r := range got {
		if r > 0x7e {
			t.Fatalf("not ASCII: %q", got)
		}
	}
	if !strings.HasPrefix(got, "attachment; filename*=utf-8''Attendance%20Quadratic%20Equations%20%E2%80%93") {
		t.Errorf("header: %q", got)
	}
	if got := attachment(`Attendance "x" 2026.csv`); got != `attachment; filename="Attendance \"x\" 2026.csv"` {
		t.Errorf("plain header: %q", got)
	}
}

// TestTheRegisterStaysInTheChosenSchool checks that with the X-Maple-School header a
// two-school teacher's register opens and saves only that school's live classes.
func TestTheRegisterStaysInTheChosenSchool(t *testing.T) {
	w := newWorld(t)
	schoolA := w.scalar(t, `SELECT institution_id FROM classes_class WHERE id = $1`, w.class)
	schoolB := w.w.School("Second Register School")
	w.exec(t, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('subject_teacher', 'active', now(), $1, $2)`, schoolB, w.teacher)
	classB := w.w.Class(schoolB, w.teacher)
	startB := w.start.Add(time.Hour)
	lessonB := w.scalar(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ('School B lesson', 'published', $1, now(), now(), $2) RETURNING id`, startB, classB)
	sessionB := w.scalar(t, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.jit.si/maple-b', 'jitsi', $1, 30, 30, 0, 'completed', 'none', $2) RETURNING id`, startB, lessonB)
	in := func(school int64) map[string]string {
		return map[string]string{"X-Maple-School": strconv.FormatInt(school, 10)}
	}
	latest := func(headers map[string]string) any {
		t.Helper()
		code, body := w.w.CallWithHeaders(w.teacher, http.MethodGet, registerURL, nil, headers)
		if code != http.StatusOK {
			t.Fatalf("register %v: %d %v", headers, code, body)
		}
		session, _ := body["session"].(map[string]any)
		return session["id"]
	}

	if got := latest(nil); got != float64(sessionB) {
		t.Errorf("no header opens the latest class anywhere: %v, want %d", got, sessionB)
	}
	if got := latest(in(schoolA)); got != float64(w.session) {
		t.Errorf("school A opens its own latest class: %v, want %d", got, w.session)
	}
	if code, _ := w.w.CallWithHeaders(w.teacher, http.MethodGet, registerURL+"?session="+strconv.FormatInt(sessionB, 10), nil, in(schoolA)); code != http.StatusNotFound {
		t.Errorf("school B's register from A: %d, want 404", code)
	}
	path := registerURL + strconv.FormatInt(sessionB, 10) + "/"
	if code, _ := w.w.CallWithHeaders(w.teacher, http.MethodPut, path, map[string]any{"changes": []any{}}, in(schoolA)); code != http.StatusNotFound {
		t.Errorf("saving school B's register from A: %d, want 404", code)
	}
	if code, _ := w.w.CallWithHeaders(w.teacher, http.MethodGet, path+"report/", nil, in(schoolA)); code != http.StatusNotFound {
		t.Errorf("school B's report from A: %d, want 404", code)
	}
}

// A class its teacher ended early is measured to when it ended: whoever stayed until then stayed for all of it.
func TestAClassEndedEarlyIsMeasuredToItsEnd(t *testing.T) {
	w := newWorld(t)
	w.exec(t, `UPDATE live_sessions_livesession SET ended_at = $2, status = 'scheduled' WHERE id = $1`, w.session, w.start.Add(30*time.Minute))
	w.exec(t, `UPDATE live_class_register SET left_at = NULL WHERE session_id = $1`, w.session)
	_, body := w.w.Call(w.teacher, http.MethodGet, w.registerFor(), nil)
	if row := rowOf(t, body, w.engaged); row["minutes"] != 31.0 || row["status"] != "present_engaged" {
		t.Errorf("there throughout: %v", row)
	}
	if row := rowOf(t, body, w.partial); row["minutes"] != 8.0 || row["status"] != "partial" {
		t.Errorf("in for the last eight minutes: %v", row)
	}
	session, _ := body["session"].(map[string]any)
	if ends, err := time.Parse(time.RFC3339, session["ends_at"].(string)); err != nil || !ends.Equal(w.start.Add(30*time.Minute)) {
		t.Errorf("the class ended at %v", session["ends_at"])
	}
}

// Saving a register takes one connection, not a second for the learners' photos while it holds the first: enough
// teachers saving together would leave the server waiting for itself (acceptance audit A01).
func TestSavingARegisterNeedsOneConnection(t *testing.T) {
	w := newWorld(t)
	pool := testkit.SmallPool(t, 1)
	r := chi.NewRouter()
	r.Use(middleware.Timeout(5 * time.Second))
	NewHandler(pool, media.NewPhotoLinks(pool, media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)), w.w.Auth.RequireUser).Mount(r)
	w.w.Router = r
	code, body := w.w.Call(w.teacher, http.MethodPut, w.sessionURL(), map[string]any{"changes": []map[string]any{{"student": w.absentee, "status": "absent"}}})
	if code != http.StatusOK {
		t.Fatalf("saving the register on one connection = %d %v", code, body)
	}
}
