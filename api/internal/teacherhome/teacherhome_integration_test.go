package teacherhome

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	w       *testkit.World
	teacher int64
	student int64
	school  int64
	class   int64
	fixed   time.Time
}

func (tw world) exec(q string, args ...any) {
	tw.w.T.Helper()
	if _, err := tw.w.Pool.Exec(context.Background(), q, args...); err != nil {
		tw.w.T.Fatalf("fixture: %v", err)
	}
}

func (tw world) scalar(q string, args ...any) int64 {
	tw.w.T.Helper()
	var id int64
	if err := tw.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		tw.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func newWorld(t *testing.T, independent bool) world {
	t.Helper()
	w := testkit.New(t)
	// Fixed Monday 26 Oct 2026 at 09:35 Kampala (06:35 UTC).
	fixed := time.Date(2026, 10, 26, 9, 35, 0, 0, kampala)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	h.now = func() time.Time { return fixed }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	school := w.School("Independent Hub")
	var teacher int64
	if independent {
		// No school membership — pure independent teacher.
		teacher = w.Person("teacher", "", 0)
	} else {
		teacher = w.Person("teacher", "teacher", school)
	}
	student := w.Person("student", "student", school)
	class := w.Class(school, teacher)
	tw := world{w: w, teacher: teacher, student: student, school: school, class: class, fixed: fixed}
	tw.exec(`UPDATE classes_class SET title = 'O-Level Mathematics' WHERE id = $1`, class)
	w.Enrol(class, student)
	w.Joined(class, student, fixed.AddDate(0, -1, 0))
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = $1`, PicturesKey)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM wallet_entries WHERE user_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_classes WHERE host_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_bookings WHERE tutor_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_profiles WHERE user_id = $1`, teacher)
	})
	return tw
}

func TestIndependentTeacherHomeServesScheduleUngradedFlaggedAndEarnings(t *testing.T) {
	tw := newWorld(t, true)
	ctx := context.Background()

	// Next live class via open_classes (25 minutes after fixed 09:35 = 10:00 Kampala).
	startNext := time.Date(2026, 10, 26, 10, 0, 0, 0, kampala)
	tw.exec(`INSERT INTO open_classes (title, subject, kind, host_id, starts_at, minutes, meeting_link)
		VALUES ('Quadratic Equations – Solving by Factorization', 'O-Level Mathematics', 'class', $1, $2, 60, 'https://meet.maple.test/math')`,
		tw.teacher, startNext)
	// Tomorrow's lesson.
	startTomorrow := time.Date(2026, 10, 27, 10, 0, 0, 0, kampala)
	tw.exec(`INSERT INTO open_classes (title, subject, kind, host_id, starts_at, minutes, meeting_link)
		VALUES ('Photosynthesis', 'O-Level Science', 'class', $1, $2, 60, 'https://meet.maple.test/sci')`,
		tw.teacher, startTomorrow)

	// One 1-on-1 tutoring session later today.
	tw.exec(`INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, 'Mathematics', 40000, 'UGX', 60, 'https://meet.maple.test/tutor', true)`, tw.teacher)
	tw.exec(`INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
		VALUES ($1, $2, 'Homework Help Session', $3, 60, 40000, 'UGX', 'booked', 'k1')`,
		tw.student, tw.teacher, time.Date(2026, 10, 26, 11, 30, 0, 0, kampala))

	// Two published assessments: one overdue & ungraded submission, plus two more unsubmitted (triggers flagging).
	a1 := tw.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
		VALUES ('Quiz 1', '', 'assignment', 'manual_school_test', 100, true, $1, now(), now() - interval '2 days') RETURNING id`, tw.teacher)
	tw.exec(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
		VALUES ($1, $2, 'submitted', now(), '{}')`, a1, tw.student)
	tw.exec(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
		VALUES ('Quiz 2', '', 'assignment', 'manual_school_test', 100, true, $1, now(), now() + interval '2 days')`, tw.teacher)
	tw.exec(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
		VALUES ('Quiz 3', '', 'assignment', 'manual_school_test', 100, true, $1, now(), now() + interval '3 days')`, tw.teacher)
	tw.exec(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
		VALUES ('Quiz 4', '', 'assignment', 'manual_school_test', 100, true, $1, now(), now() + interval '4 days')`, tw.teacher)

	// Subject mark below 55% for the student.
	term := tw.scalar(`INSERT INTO scheduling_academicterm (institution_id, name, start_date, end_date, is_active)
		VALUES ($1, 'Term 3', '2026-10-05', '2026-12-18', true) RETURNING id`, tw.school)
	tw.exec(`INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, grade_letter, descriptor, finalized_by_id, finalized_at)
		VALUES ($1, $2, $3, 10, 32, 42, 'D', 'Needs support', $4, now())`, tw.student, tw.class, term, tw.teacher)

	// Earnings: 200,000 last week, 300,000 this Monday (+50%).
	tw.exec(`INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference, created_at)
		VALUES ($1, 200000, 'UGX', 'earning', 'EARN-PREV', $2),
		       ($1, 300000, 'UGX', 'earning', 'EARN-MON', $3)`,
		tw.teacher, time.Date(2026, 10, 20, 12, 0, 0, 0, kampala), time.Date(2026, 10, 26, 8, 0, 0, 0, kampala))

	// Site picture for live thumb.
	tw.exec(`INSERT INTO site_content (key, body) VALUES ($1, '{"live_thumb":"teacher-home/live.jpg","students":{}}')
		ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`, PicturesKey)

	code, body := tw.w.Call(tw.teacher, http.MethodGet, "/api/v1/teacher/home/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET teacher home = %d %v", code, body)
	}
	if body["independent"] != true {
		t.Errorf("expected independent=true, got %v", body["independent"])
	}
	ungraded := body["ungraded"].(map[string]any)
	if ungraded["count"] != float64(1) || ungraded["overdue"] != float64(1) {
		t.Errorf("ungraded = %v", ungraded)
	}
	next := body["next_class"].(map[string]any)
	if next["subject"] != "O-Level Mathematics" || next["thumb"] != "/api/v1/site/assets/teacher-home/live.jpg" {
		t.Errorf("next_class = %v", next)
	}
	tomorrow := body["tomorrow_lesson"].(map[string]any)
	if tomorrow["subject"] != "O-Level Science" {
		t.Errorf("tomorrow_lesson = %v", tomorrow)
	}
	sched := body["schedule"].([]any)
	if len(sched) != 2 {
		t.Fatalf("expected 2 items in today's schedule, got %d: %v", len(sched), sched)
	}
	earnings := body["earnings"].(map[string]any)
	if earnings["week_minor"] != float64(300000) || earnings["all_time_minor"] != float64(500000) || earnings["change_pct"] != float64(50) {
		t.Errorf("earnings = %v", earnings)
	}
	flagged := body["flagged"].([]any)
	if len(flagged) != 1 || body["struggling"] != float64(1) {
		t.Fatalf("expected 1 flagged student, got %v", flagged)
	}
	f0 := flagged[0].(map[string]any)
	if f0["score"] != float64(42) || f0["intervened_today"] != false {
		t.Errorf("flagged[0] = %v", f0)
	}

	// Intervene on the flagged student and verify it persists on reload.
	code, res := tw.w.Call(tw.teacher, http.MethodPost, "/api/v1/teacher/home/intervene/", map[string]any{
		"class_id":   tw.class,
		"student_id": tw.student,
	})
	if code != http.StatusCreated {
		t.Fatalf("POST intervene = %d %v", code, res)
	}
	var inboxCount int
	if err := tw.w.Pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1`, tw.student).Scan(&inboxCount); err != nil || inboxCount == 0 {
		t.Errorf("expected inbox notification for learner, got %d (err=%v)", inboxCount, err)
	}
	code, body2 := tw.w.Call(tw.teacher, http.MethodGet, "/api/v1/teacher/home/", nil)
	if code != http.StatusOK {
		t.Fatalf("second GET = %d %v", code, body2)
	}
	f0After := body2["flagged"].([]any)[0].(map[string]any)
	if f0After["intervened_today"] != true {
		t.Errorf("expected intervened_today=true after intervention, got %v", f0After)
	}

	// Non-teachers are forbidden.
	code, _ = tw.w.Call(tw.student, http.MethodGet, "/api/v1/teacher/home/", nil)
	if code != http.StatusForbidden {
		t.Errorf("student calling teacher home = %d, want 403", code)
	}
}

// TestTeacherHomeFollowsTheChosenSchool checks that the X-Maple-School header limits
// a two-school teacher's home to that school's classes.
func TestTeacherHomeFollowsTheChosenSchool(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	h.now = func() time.Time { return time.Date(2026, 10, 26, 9, 35, 0, 0, kampala) }
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	a := w.School("Home A")
	b := w.School("Home B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	classA := w.Class(a, teacher)
	classB := w.Class(b, teacher)
	student := w.Person("student", "student", b)
	w.Enrol(classB, student)
	in := func(school int64) map[string]string {
		return map[string]string{"X-Maple-School": strconv.FormatInt(school, 10)}
	}

	// One piece of work to mark in each school's term.
	for _, school := range []int64{a, b} {
		var work int64
		if err := w.Pool.QueryRow(context.Background(), `
			INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, term_id)
			VALUES ('assignment', 'teacher', 100, now(), $1, '', true, 'Work', $2) RETURNING id`, teacher, w.Term(school)).Scan(&work); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Pool.Exec(context.Background(), `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			VALUES ('submitted', now(), '{}'::jsonb, $1, $2)`, work, student); err != nil {
			t.Fatal(err)
		}
	}

	for school, want := range map[int64]int64{a: classA, b: classB} {
		code, body := w.CallWithHeaders(teacher, http.MethodGet, pathHome, nil, in(school))
		if code != http.StatusOK {
			t.Fatalf("home in %d = %d %v", school, code, body)
		}
		if got, _ := body["first_class_id"].(float64); int64(got) != want {
			t.Fatalf("home in %d first_class_id = %v, want %d", school, body["first_class_id"], want)
		}
		if got := body["ungraded"].(map[string]any)["count"]; got != float64(1) {
			t.Fatalf("home in %d has %v to mark, want 1", school, got)
		}
	}
	if _, body := w.Call(teacher, http.MethodGet, pathHome, nil); body["ungraded"].(map[string]any)["count"] != float64(2) {
		t.Fatalf("home with no school has %v to mark, want 2", body["ungraded"])
	}

	if code, _ := w.CallWithHeaders(teacher, http.MethodGet, pathHome, nil, in(w.School("Home C"))); code != http.StatusForbidden {
		t.Fatalf("home in another school = %d, want 403", code)
	}

	// Support for a school B learner can't be sent from school A.
	if code, _ := w.CallWithHeaders(teacher, http.MethodPost, pathIntervene, map[string]any{
		"class_id": classB, "student_id": student,
	}, in(a)); code != http.StatusNotFound {
		t.Fatalf("intervene on school B class from A = %d, want 404", code)
	}
}

// TestALearnerIsOnlyFlaggedForWorkSetForTheirClass checks that only work set for the learner's own class and
// already due counts as work they haven't handed in.
func TestALearnerIsOnlyFlaggedForWorkSetForTheirClass(t *testing.T) {
	tw := newWorld(t, false)
	other := tw.w.Class(tw.school, tw.teacher)
	classmate := tw.w.Person("student", "student", tw.school)
	tw.w.Enrol(other, classmate)
	tw.w.Joined(other, classmate, tw.fixed.AddDate(0, -1, 0))
	newcomer := tw.w.Person("student", "student", tw.school)
	tw.w.Enrol(other, newcomer)
	tw.w.Joined(other, newcomer, tw.fixed.AddDate(0, 0, -1)) // after the quizzes were due
	for i := 1; i <= 4; i++ {
		a := tw.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
			VALUES ($1, '', 'assignment', 'manual_school_test', 100, true, $2, $3, $4) RETURNING id`,
			"Other class quiz "+strconv.Itoa(i), tw.teacher, tw.fixed.AddDate(0, 0, -7), tw.fixed.AddDate(0, 0, -2))
		tw.exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, a, other)
	}
	// Work set for the first class that isn't due yet, and work with no due day, can't be late.
	for _, due := range []any{tw.fixed.AddDate(0, 0, 2), nil} {
		a := tw.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at)
			VALUES ('Not due yet', '', 'assignment', 'manual_school_test', 100, true, $1, $2, $3) RETURNING id`,
			tw.teacher, tw.fixed.AddDate(0, 0, -1), due)
		tw.exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, a, tw.class)
	}

	code, body := tw.w.Call(tw.teacher, http.MethodGet, "/api/v1/teacher/home/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET teacher home = %d %v", code, body)
	}
	for _, f := range body["flagged"].([]any) {
		if row := f.(map[string]any); row["student_id"] == float64(tw.student) {
			t.Errorf("the learner in the first class has no work due, so nothing late: %v", row)
		}
	}
	found := false
	for _, f := range body["flagged"].([]any) {
		if row := f.(map[string]any); row["student_id"] == float64(classmate) {
			found = row["reason"] == "4 assignments not handed in"
		} else if row["student_id"] == float64(newcomer) {
			t.Errorf("the quizzes were due before the newcomer joined: %v", row)
		}
	}
	if !found {
		t.Errorf("the classmate hasn't handed in the other class's four quizzes: %v", body["flagged"])
	}
}

func TestASupportPackAlsoGoesBySMSToALearnerWhoAskedForIt(t *testing.T) {
	tw := newWorld(t, true)
	other := tw.w.Person("student", "student", tw.school)
	tw.w.Enrol(tw.class, other)
	tw.exec(`UPDATE accounts_user SET phone = '+256772123418' WHERE id IN ($1, $2)`, tw.student, other)
	tw.exec(`INSERT INTO learner_settings (account_id, sms_from_teachers) VALUES ($1, true)`, tw.student)

	for _, learner := range []int64{tw.student, other} {
		code, res := tw.w.Call(tw.teacher, http.MethodPost, "/api/v1/teacher/home/intervene/", map[string]any{"class_id": tw.class, "student_id": learner})
		if code != http.StatusCreated {
			t.Fatalf("POST intervene = %d %v", code, res)
		}
	}
	texts := tw.scalar(`SELECT count(*) FROM sms_outbox WHERE account_id = $1 AND purpose = 'teacher_message' AND provider = 'sandbox'
		AND to_phone = '+256772123418' AND body LIKE 'Maple: Support pack from %'`, tw.student)
	if texts != 1 {
		t.Errorf("the learner who asked for SMS gets the teacher's message by text, through the sandbox: %d", texts)
	}
	if n := tw.scalar(`SELECT count(*) FROM sms_outbox WHERE account_id = $1`, other); n != 0 {
		t.Errorf("a learner who didn't ask gets no text: %d", n)
	}
}

// The home's new messages follow the Messages page: a conversation whose latest message is someone else's
// counts, unless the teacher has archived it or read it since.
func TestNewMessagesLeaveOutArchivedAndReadConversations(t *testing.T) {
	tw := newWorld(t, false)
	thread := func(subject string) int64 {
		id := tw.scalar(`INSERT INTO msg_threads (school_id, student_id, staff_id, subject, created_by, created_at, last_message_at, category)
			VALUES ($1, $2, $3, $4, $2, $5, $5, 'academic') RETURNING id`, tw.school, tw.student, tw.teacher, subject, tw.fixed.Add(-time.Hour))
		tw.exec(`INSERT INTO msg_messages (thread_id, author_id, body, created_at) VALUES ($1, $2, 'Hello', $3)`, id, tw.student, tw.fixed.Add(-time.Hour))
		return id
	}
	thread("New")
	archived := thread("Archived")
	read := thread("Read")
	tw.exec(`INSERT INTO msg_thread_state (thread_id, user_id, starred, archived, updated_at) VALUES ($1, $2, false, true, now())`, archived, tw.teacher)
	tw.exec(`INSERT INTO msg_thread_state (thread_id, user_id, starred, archived, last_read_at, updated_at) VALUES ($1, $2, false, false, $3, now())`,
		read, tw.teacher, tw.fixed.Add(-30*time.Minute))
	t.Cleanup(func() {
		_, _ = tw.w.Pool.Exec(context.Background(), `DELETE FROM msg_threads WHERE staff_id = $1`, tw.teacher)
	})

	code, body := tw.w.Call(tw.teacher, http.MethodGet, "/api/v1/teacher/home/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET teacher home = %d %v", code, body)
	}
	if got := body["unread_messages"]; got != float64(1) {
		t.Fatalf("unread_messages = %v, want 1", got)
	}
}
