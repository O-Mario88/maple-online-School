package learnerhome

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// homeWorld is a learner in a class with lessons, and a teacher who runs it.
type homeWorld struct {
	w                       *testkit.World
	learner, teacher, class int64
}

func (h homeWorld) exec(q string, args ...any) {
	h.w.T.Helper()
	if _, err := h.w.Pool.Exec(context.Background(), q, args...); err != nil {
		h.w.T.Fatalf("fixture: %v", err)
	}
}

func (h homeWorld) scalar(q string, args ...any) int64 {
	h.w.T.Helper()
	var id int64
	if err := h.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		h.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func newHomeWorld(t *testing.T) homeWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Home School")
	h := homeWorld{w: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school)}
	h.class = w.Class(school, h.teacher)
	h.exec(`UPDATE classes_class SET title = 'Senior Three Science' WHERE id = $1`, h.class)
	w.Enrol(h.class, h.learner)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = 'learner-home'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentengagement WHERE student_id = $1`, h.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE uploaded_by_id = $1`, h.teacher)
	})
	return h
}

// lesson adds a lesson that ran daysAgo days ago, with a recording of seconds (none when 0).
func (h homeWorld) lesson(title string, daysAgo, seconds int) int64 {
	id := h.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ($1, 'published', now() - make_interval(days => $2), now(), now(), $3) RETURNING id`, title, daysAgo, h.class)
	if seconds > 0 {
		h.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/r', $1, now(), $2)`, seconds, id)
	}
	return id
}

// attended records the learner at a lesson daysAgo days ago.
func (h homeWorld) attended(lesson int64, daysAgo int) {
	h.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		VALUES ('present', 30, now() - make_interval(days => $1), $2, $3)`, daysAgo, lesson, h.learner)
}

// reading starts a library item for the learner, last opened hoursAgo hours ago.
func (h homeWorld) reading(title string, percent, hoursAgo int, done bool) {
	item := fmt.Sprintf("%08x-0000-4000-8000-%012x", h.learner, hoursAgo)
	h.exec(`INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
		publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
		is_featured, created_at, updated_at, uploaded_by_id, thumbnail, published_at)
		VALUES ($1, $2, '', 'textbook', 'platform', 'secondary', 'global', 'published', 'approved', '', '', '', '', 'none', 'en', 1, false,
		        now(), now(), $3, 'home/earth.png', now())`, item, title, h.teacher)
	h.exec(`INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position, is_completed,
		first_accessed, last_accessed, content_item_id, student_id, status)
		VALUES (gen_random_uuid(), 1, 60, $1, 0, $2, now(), now() - make_interval(hours => $3), $4, $5, 'in_progress')`, percent, done, hoursAgo, item, h.learner)
}

func (h homeWorld) get(user int64) (int, map[string]any) {
	return h.w.Call(user, http.MethodGet, "/api/v1/learner/home/", nil)
}

func TestALearnersHomeHasTheirStreakReadingAndRecordedLessons(t *testing.T) {
	h := newHomeWorld(t)
	// Learning on each of the last four days (today included), then a gap, then an older day.
	for _, day := range []int{0, 1, 2, 6} {
		h.attended(h.lesson(fmt.Sprintf("Lesson %d days ago", day), day, 0), day)
	}
	watched := h.lesson("Watched already", 3, 600)
	h.attended(watched, 3)
	h.lesson("Acids, Bases and Salts", 1, 997)
	h.lesson("Human Cell Structure", 2, 1330)
	h.lesson("Not run yet", -2, 900)
	h.reading("Our Changing Earth", 65, 1, false)
	h.reading("A finished book", 100, 0, true)
	h.exec(`INSERT INTO site_content (key, body) VALUES ('learner-home', $1) ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`,
		`{"hero": "home/hero.png", "hero_phone": null, "live": "home/live.png", "assignments": "home/books.png", "subjects": {"Senior Three Science": "home/science.png"}}`)

	code, body := h.get(h.learner)
	if code != http.StatusOK {
		t.Fatalf("GET home = %d %v", code, body)
	}
	streak := body["streak"].(map[string]any)
	if streak["days"] != float64(4) || streak["today"] != true {
		t.Errorf("four days in a row up to today (lessons attended): %v", streak)
	}
	if goal := body["goal"].(map[string]any); goal["target"] != nil {
		t.Errorf("no term target until the learner sets one: %v", goal)
	}
	reading := body["reading"].(map[string]any)
	if reading["title"] != "Our Changing Earth" || reading["percent"] != float64(65) || reading["cover"] != "/api/v1/site/assets/home/earth.png" {
		t.Errorf("the book the learner is reading, not the one they finished: %v", reading)
	}
	recorded := body["recorded"].([]any)
	if len(recorded) != 2 {
		t.Fatalf("recorded lessons the learner hasn't attended and that have run: %v", recorded)
	}
	first := recorded[0].(map[string]any)
	if first["title"] != "Acids, Bases and Salts" || first["seconds"] != float64(997) || first["subject"] != "Senior Three Science" ||
		first["level"] == "" || first["picture"] != "/api/v1/site/assets/home/science.png" {
		t.Errorf("the newest recording first, with its class's subject, level and picture: %v", first)
	}
	photos := body["photos"].(map[string]any)
	if photos["hero"] != "/api/v1/site/assets/home/hero.png" || photos["hero_phone"] != nil || photos["live"] != "/api/v1/site/assets/home/live.png" {
		t.Errorf("the home's pictures: %v", photos)
	}
}

func TestANewLearnersHomeIsEmpty(t *testing.T) {
	h := newHomeWorld(t)
	stranger := h.w.Person("student", "", 0)
	code, body := h.get(stranger)
	if code != http.StatusOK {
		t.Fatalf("GET home = %d %v", code, body)
	}
	if s := body["streak"].(map[string]any); s["days"] != float64(0) || s["today"] != false {
		t.Errorf("no streak: %v", s)
	}
	if body["reading"] != nil || len(body["recorded"].([]any)) != 0 {
		t.Errorf("nothing to read or watch: %v", body)
	}
	if p := body["photos"].(map[string]any); p["hero"] != nil {
		t.Errorf("no pictures until Maple stores them: %v", p)
	}
}

func TestAStreakEndingYesterdayStillCounts(t *testing.T) {
	h := newHomeWorld(t)
	for _, day := range []int{1, 2} {
		h.attended(h.lesson("Earlier", day, 0), day)
	}
	_, body := h.get(h.learner)
	if s := body["streak"].(map[string]any); s["days"] != float64(2) || s["today"] != false {
		t.Errorf("two days up to yesterday, not yet today: %v", s)
	}
}

func TestALearnerSetsTheirTermTarget(t *testing.T) {
	h := newHomeWorld(t)
	put := func(user int64, body any) int {
		code, _ := h.w.Call(user, http.MethodPut, "/api/v1/learner/home/goal/", body)
		return code
	}
	if code := put(h.learner, map[string]any{"target": 90}); code != http.StatusOK {
		t.Fatalf("set the target = %d", code)
	}
	if _, body := h.get(h.learner); body["goal"].(map[string]any)["target"] != float64(90) {
		t.Errorf("the target is kept: %v", body["goal"])
	}
	for _, bad := range []any{map[string]any{"target": 49}, map[string]any{"target": 101}, map[string]any{"target": "ninety"}, map[string]any{}} {
		if code := put(h.learner, bad); code != http.StatusBadRequest {
			t.Errorf("target %v = %d", bad, code)
		}
	}
	if code := put(h.learner, map[string]any{"target": 85}); code != http.StatusOK {
		t.Errorf("change the target = %d", code)
	}
	if _, body := h.get(h.learner); body["goal"].(map[string]any)["target"] != float64(85) {
		t.Errorf("the new target replaces the old: %v", body["goal"])
	}
}

func TestOnlyALearnerHasALearnerHome(t *testing.T) {
	h := newHomeWorld(t)
	if code, _ := h.get(h.teacher); code != http.StatusForbidden {
		t.Errorf("a teacher's GET = %d", code)
	}
	if code, _ := h.w.Call(h.teacher, http.MethodPut, "/api/v1/learner/home/goal/", map[string]any{"target": 90}); code != http.StatusForbidden {
		t.Errorf("a teacher's PUT = %d", code)
	}
}

// A learner's goals for a day come in order for the day they ask about, and only they tick their own off
// (migration 00297).
func TestALearnerTicksOffTheirGoalsForTheDay(t *testing.T) {
	h := newHomeWorld(t)
	other := h.w.Person("student", "", 0)
	first := h.scalar(`INSERT INTO learner_day_goals (learner_id, day, position, label, done) VALUES ($1, '2026-10-31', 2, 'Join a live period', false) RETURNING id`, h.learner)
	h.exec(`INSERT INTO learner_day_goals (learner_id, day, position, label, done) VALUES ($1, '2026-10-31', 1, 'Complete 1 lesson', true),
		($1, '2026-11-01', 1, 'Tomorrow''s goal', false), ($2, '2026-10-31', 1, 'Someone else''s', false)`, h.learner, other)
	const path = "/api/v1/learner/home/day-goals/"

	code, body := h.w.Call(h.learner, http.MethodGet, path+"?day=2026-10-31", nil)
	if code != http.StatusOK {
		t.Fatalf("the day's goals = %d %v", code, body)
	}
	goals := body["results"].([]any)
	if len(goals) != 2 || goals[0].(map[string]any)["label"] != "Complete 1 lesson" || goals[0].(map[string]any)["done"] != true ||
		goals[1].(map[string]any)["label"] != "Join a live period" || goals[1].(map[string]any)["done"] != false {
		t.Errorf("that day's goals of theirs, in order: %v", goals)
	}
	for _, bad := range []string{"", "?day=31-10-2026", "?day=tomorrow"} {
		if code, _ := h.w.Call(h.learner, http.MethodGet, path+bad, nil); code != http.StatusBadRequest {
			t.Errorf("day %q = %d", bad, code)
		}
	}

	tick := fmt.Sprintf("%s%d/", path, first)
	if code, got := h.w.Call(h.learner, http.MethodPut, tick, map[string]any{"done": true}); code != http.StatusOK || got["done"] != true {
		t.Errorf("tick a goal off = %d %v", code, got)
	}
	if code, _ := h.w.Call(other, http.MethodPut, tick, map[string]any{"done": false}); code != http.StatusNotFound {
		t.Errorf("another learner's tick = %d", code)
	}
	if code, _ := h.w.Call(h.learner, http.MethodPut, tick, map[string]any{}); code != http.StatusBadRequest {
		t.Errorf("a tick without done = %d", code)
	}
	if code, _ := h.w.Call(h.teacher, http.MethodGet, path+"?day=2026-10-31", nil); code != http.StatusForbidden {
		t.Errorf("a teacher's GET = %d", code)
	}
}

// A library book placed outside the curriculum's topics shows the topic Maple filed it under, as the library does.
func TestTheBookInProgressShowsItsSupplementaryTopic(t *testing.T) {
	h := newHomeWorld(t)
	h.reading("Our Changing Earth", 65, 1, false)
	item := fmt.Sprintf("%08x-0000-4000-8000-%012x", h.learner, 1)
	h.exec(`INSERT INTO library_item_placements (item_id, supplementary_topic) VALUES ($1, 'Chapter 3')`, item)

	code, body := h.get(h.learner)
	if code != http.StatusOK {
		t.Fatalf("GET home = %d %v", code, body)
	}
	if reading := body["reading"].(map[string]any); reading["topic"] != "Chapter 3" {
		t.Errorf("the book's supplementary topic: %v", reading)
	}
}

// mark gives the learner a subject total this term in a class.
func (h homeWorld) mark(class, term int64, total float64) int64 {
	return h.scalar(`INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score,
		grade_letter, descriptor, teacher_remarks, finalized_by_id, finalized_at) VALUES ($1, $2, $3, 0, $4, $4, '', '', '', $5, now()) RETURNING id`,
		h.learner, class, term, total, h.teacher)
}

func TestTheHomeSaysHowTheTermAverageMovedThisWeek(t *testing.T) {
	h := newHomeWorld(t)
	school := h.scalar(`SELECT institution_id FROM classes_class WHERE id = $1`, h.class)
	term := h.w.Term(school)
	other := h.w.Class(school, h.teacher)

	code, body := h.get(h.learner)
	if code != http.StatusOK {
		t.Fatalf("GET home = %d %v", code, body)
	}
	if p := body["progress"].(map[string]any); p["week_change"] != nil {
		t.Errorf("no change to tell before anything is marked: %v", p)
	}

	science := h.mark(h.class, term, 80)
	maths := h.mark(other, term, 86)
	// Both marks were first given ten days ago, lower than now; Science was raised again two days ago.
	h.exec(`UPDATE grading_subjectgrade_history SET recorded_at = now() - interval '10 days' WHERE subjectgrade_id IN ($1, $2)`, science, maths)
	h.exec(`UPDATE grading_subjectgrade_history SET total_score = total_score - 6 WHERE subjectgrade_id IN ($1, $2)`, science, maths)
	h.exec(`UPDATE grading_subjectgrade SET total_score = 84 WHERE id = $1`, science)
	h.exec(`UPDATE grading_subjectgrade_history SET recorded_at = now() - interval '2 days' WHERE subjectgrade_id = $1 AND total_score = 84`, science)
	h.exec(`UPDATE grading_subjectgrade SET total_score = 82 WHERE id = $1`, science)

	_, body = h.get(h.learner)
	// A week ago: (74 + 80) / 2 = 77. Now: (82 + 86) / 2 = 84.
	if p := body["progress"].(map[string]any); p["week_change"] != float64(7) {
		t.Errorf("the term average rose 7 points this week: %v", p)
	}
}
