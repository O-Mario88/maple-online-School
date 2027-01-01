package mastery

import (
	"context"
	"fmt"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// What My Progress says of a learner's study counts their own records: recorded lessons they finished, books they
// opened and days they studied on Maple. It read nothing at all for everyone (phone retest, 1 January 2027).
func TestSnapshotCountsTheLearnersStudy(t *testing.T) {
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

	school := w.School("Study School")
	teacher, colleague := w.Person("teacher", "teacher", school), w.Person("teacher", "teacher", school)
	learner, other := w.Person("student", "student", school), w.Person("student", "student", school)
	level := w.ClassLevel()
	subjects := map[int64]int64{}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentengagement WHERE student_id = $1`, learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE uploaded_by_id = $1`, teacher)
		for class, subject := range subjects {
			_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, class)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE subject_id = $1`, subject)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE subject_id = $1`, subject)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
		}
	})
	classOf := func(name string, by int64) int64 {
		subject := scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("%s %d", name, learner))
		offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
		exec(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Sets', 1, $1, $2)`, level, subject)
		class := w.Class(school, by)
		exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, class)
		w.Enrol(class, learner)
		subjects[class] = subject
		return class
	}
	maths, english := classOf("Study Maths", teacher), classOf("Study English", colleague)

	watched := func(class, who int64, finished bool) {
		lesson := scalar(`INSERT INTO lessons_lesson (title, access_mode, kind, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ('Recorded', 'published', 'video', now(), now(), now(), $1) RETURNING id`, class)
		exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed) VALUES ($1, $2, 60, $3)`, who, lesson, finished)
	}
	watched(maths, learner, true)
	watched(maths, learner, true)
	watched(maths, learner, false)
	watched(maths, other, true)
	watched(english, learner, true)

	opened := func(class int64, kind string) {
		var item string
		if err := w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
				publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
				is_featured, created_at, updated_at, uploaded_by_id, subject_id)
			VALUES (gen_random_uuid(), 'A book', '', $1, 'maple', 'secondary', 'global', 'published', 'approved', '', '', '', '', '', 'en', 1, false, now(), now(), $2, $3)
			RETURNING id`, kind, teacher, subjects[class]).Scan(&item); err != nil {
			t.Fatal(err)
		}
		exec(`INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position, is_completed, content_item_id, student_id, status)
			VALUES (gen_random_uuid(), 1, 0, 0, 0, false, $1, $2, 'started')`, item, learner)
	}
	opened(maths, "textbook")
	opened(english, "textbook")
	opened(maths, "worksheet")

	day := func(ago int, column string) {
		exec(`INSERT INTO user_activity_days (user_id, day, platform`+column+`) VALUES ($1, (now() AT TIME ZONE 'Africa/Kampala')::date - $2::int, 'web'`+map[bool]string{true: "", false: ", 1"}[column == ""]+`)`, learner, ago)
	}
	day(0, ", reading_visits")
	day(1, ", practice_min")
	// Maple was open, and nothing was studied.
	day(2, "")

	type study struct{ videos, books, days int }
	read := func(filter string, taughtBy int64) study {
		t.Helper()
		req, err := h.gatherAuthoritativeSnapshot(ctx, identity.User{ID: learner, Role: "student"}, filter, taughtBy)
		if err != nil {
			t.Fatal(err)
		}
		return study{req.Engagement.VideosWatched, req.Engagement.BooksOpened, req.Engagement.ActiveStudyDays}
	}
	if got, want := read("", 0), (study{3, 2, 2}); got != want {
		t.Errorf("all subjects: got %+v, want %+v", got, want)
	}
	if got, want := read(fmt.Sprintf("subject-%d", subjects[maths]), 0), (study{2, 1, 2}); got != want {
		t.Errorf("one subject: got %+v, want %+v", got, want)
	}
	if got, want := read("", colleague), (study{1, 1, 2}); got != want {
		t.Errorf("a teacher reads the subjects they teach: got %+v, want %+v", got, want)
	}
}
