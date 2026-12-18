package mastery

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A learner's learning time per day, in their own time zone: minutes of video watched, time spent on practice papers
// and minutes attended in live classes (present or late); absences, older days and other learners' time are left out.
func TestLearnerActivityCountsTimePerDay(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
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

	school := w.School("Activity School")
	teacher := w.Person("teacher", "teacher", school)
	learner := w.Person("student", "student", school)
	other := w.Person("student", "student", school)
	class := w.Class(school, teacher)
	w.Enrol(class, learner)
	lesson := func(title string) int64 {
		return scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ($1, 'enrolled', now(), now(), now(), $2) RETURNING id`, title, class)
	}
	video, live, missed, old := lesson("Video"), lesson("Live"), lesson("Missed"), lesson("Old")
	paper := scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('activity-test', $1, 2025, 'Paper 1', 'UCE', 'Activity', 'Act', 'Section A', 60) RETURNING id`, fmt.Sprintf("activity-%d", learner))

	// 23:30 in Kampala on 15 December is still the 15th there, though it is 20:30 UTC.
	exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 1800, true, '2026-12-15 23:30+03')`, learner, video)
	exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 900, false, '2026-12-15 10:00+03')`, other, video)
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 45, '2026-12-16 10:00+03', $1, $2)`, live, learner)
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('absent', 0, '2026-12-16 11:00+03', $1, $2)`, missed, learner)
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 40, '2026-11-01 10:00+03', $1, $2)`, old, learner)
	// Twenty minutes left of the hour: forty minutes spent.
	exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, seconds_left, created_at)
		VALUES ($1, $2, '{}', 3, 2, 4, false, 1200, '2026-12-17 09:00+03')`, learner, paper)

	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE id = $1`, paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lesson_watch_progress WHERE lesson_id = $1`, video)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lessons_lessonattendance WHERE lesson_id = ANY($1)`, []int64{live, missed, old})
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lessons_lesson WHERE id = ANY($1)`, []int64{video, live, missed, old})
	})

	kampala, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 17, 12, 0, 0, 0, kampala)
	got, err := h.activityDays(ctx, learner, kampala, now, 31)
	if err != nil {
		t.Fatal(err)
	}
	want := []ActivityDay{
		{Date: "2026-12-15", Video: 30},
		{Date: "2026-12-16", Live: 45},
		{Date: "2026-12-17", Practice: 40},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("activity = %+v, want %+v", got, want)
	}
}
