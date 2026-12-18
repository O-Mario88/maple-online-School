package teacherearnings

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Earnings page's commitment meter, achievements and leaderboard come from the teacher's own records (Edwin,
// 17 Dec 2026): live classes held, learners at them and marking on time over the last six weeks, ranked against the
// other teachers at their school.
func TestTeachingImpactComesFromTheTeachersRecords(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}

	school := w.School("Impact school")
	me := w.Person("teacher", "subject_teacher", school)
	peer := w.Person("teacher", "subject_teacher", school)
	elsewhere := w.School("Another school")
	stranger := w.Person("teacher", "subject_teacher", elsewhere)
	ana, ben := w.Person("student", "student", school), w.Person("student", "student", school)
	mine := w.Class(school, me)
	w.Enrol(mine, ana)
	w.Enrol(mine, ben)
	session := func(class int64, ago, status string) int64 {
		lesson := scalar(`INSERT INTO lessons_lesson (title, access_mode, kind, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ('Live', 'published', 'video', now() - $2::interval, now() - interval '120 days', now(), $1) RETURNING id`, class, ago)
		exec(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
			VALUES ('https://example.test/m', 'teams', now() - $1::interval, 40, 30, 2, $2, 'none', $3)`, ago, status, lesson)
		return lesson
	}
	attend := func(lesson, student int64) {
		exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 40, now(), $1, $2)`, lesson, student)
	}
	// Mine: three of four past classes held (one missed, one cancelled, one still to come, one long ago).
	a, b, c := session(mine, "1 day", "completed"), session(mine, "8 days", "completed"), session(mine, "15 days", "completed")
	session(mine, "22 days", "scheduled")
	session(mine, "3 days", "cancelled")
	session(mine, "-2 days", "scheduled")
	session(mine, "90 days", "completed")
	// Ana came to all three, Ben to one: 4 of 6 places, 67%.
	attend(a, ana)
	attend(b, ana)
	attend(c, ana)
	attend(a, ben)
	// Two pieces marked: one within 48 hours of its due date, one four days late. 50% on time.
	work := scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, created_by_id, due_at)
		VALUES ('assignment', 'teacher', 20, now(), '', true, 'Homework', '{}', $1, now() - interval '10 days') RETURNING id`, me)
	mark := func(student int64, late string) {
		sub := scalar(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now() - interval '11 days') RETURNING id`, work, student)
		exec(`INSERT INTO grading_graderecord (score, graded_at, submission_id, rubric_scores, quick_comments) VALUES (15, now() - interval '10 days' + $1::interval, $2, '{}', '{}')`, late, sub)
	}
	mark(ana, "1 day")
	mark(ben, "4 days")
	// A colleague at the school held their one class; a teacher at another school isn't ranked here.
	session(w.Class(school, peer), "2 days", "completed")
	session(w.Class(elsewhere, stranger), "2 days", "completed")

	code, dash := w.Call(me, http.MethodGet, "/api/v1/teacher/earnings/?range=30d", nil)
	if code != http.StatusOK {
		t.Fatalf("get earnings: %d %v", code, dash)
	}
	impact, ok := dash["impact"].(map[string]any)
	if !ok {
		t.Fatalf("no impact in %v", dash)
	}
	want := map[string]float64{
		"live_held": 3, "live_scheduled": 4, "live_pct": 75, "engagement_pct": 67,
		"graded": 2, "graded_on_time": 1, "on_time_pct": 50, "commitment_pct": 64, "classes_taught": 4,
		"rank": 2, "peers": 2,
	}
	for k, v := range want {
		if impact[k] != v {
			t.Errorf("%s = %v, want %v", k, impact[k], v)
		}
	}
	achievements := impact["achievements"].([]any)
	if len(achievements) != 4 {
		t.Fatalf("achievements: %v", achievements)
	}
	for _, x := range achievements {
		if a := x.(map[string]any); a["earned"] != false {
			t.Errorf("%v earned without the record for it", a["title"])
		}
	}
	board := impact["leaderboard"].([]any)
	if len(board) != 2 {
		t.Fatalf("leaderboard should hold this school's two teachers: %v", board)
	}
	first, second := board[0].(map[string]any), board[1].(map[string]any)
	if first["commitment_pct"] != float64(100) || first["is_me"] == true || second["is_me"] != true || second["commitment_pct"] != float64(64) {
		t.Errorf("leaderboard order: %v", board)
	}
}
