package course

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// courseWorld is a school with a class of a subject of its own: two curriculum topics (one with an
// outcome in the active curriculum version and one in an old version), the class's lessons and a
// learner enrolled in it.
type courseWorld struct {
	w                       *testkit.World
	learner, teacher, class int64
	subject                 string
	topics                  [2]int64
}

func (c courseWorld) exec(q string, args ...any) {
	c.w.T.Helper()
	if _, err := c.w.Pool.Exec(context.Background(), q, args...); err != nil {
		c.w.T.Fatalf("fixture: %v", err)
	}
}

func (c courseWorld) scalar(q string, args ...any) int64 {
	c.w.T.Helper()
	var id int64
	if err := c.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		c.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func newCourseWorld(t *testing.T) courseWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Course School")
	c := courseWorld{w: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school)}
	c.subject = fmt.Sprintf("Course Test %d", c.learner)
	subject := c.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, c.subject)
	offered := c.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	level := w.ClassLevel()
	track := c.scalar(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1`, level)
	active := c.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('test-active', true, current_date, $1) RETURNING id`, track)
	old := c.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('test-old', false, current_date, $1) RETURNING id`, track)
	// Order 2 is stored first, so the topics must come back by their order, not their id.
	c.topics[1] = c.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Equivalent Fractions', 2, $1, $2) RETURNING id`, level, subject)
	c.topics[0] = c.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Understanding Fractions', 1, $1, $2) RETURNING id`, level, subject)
	c.exec(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES
		('Be able to find equivalent fractions', $1, $2), ('An outcome from an old version', $3, $2)`, active, c.topics[1], old)
	c.class = w.Class(school, c.teacher)
	c.exec(`UPDATE classes_class SET title = 'Fractions and Decimals', class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, c.class)
	w.Enrol(c.class, c.learner)
	// Runs before testkit's own clean-up (which deletes the lessons and classes), so it lets go of them first.
	t.Cleanup(func() {
		ctx, topics := context.Background(), c.topics[:]
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = 'course-pictures'`)
		_, _ = w.Pool.Exec(ctx, `UPDATE lessons_lesson SET topic_id = NULL WHERE topic_id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = ANY($1)`, []int64{active, old})
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	return c
}

// lesson adds a lesson to the class (topic 0 = none) and returns its id.
func (c courseWorld) lesson(title, mode string, topic int64, day int) int64 {
	var t any
	if topic != 0 {
		t = topic
	}
	return c.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, $2, now() + make_interval(days => $3), now(), now(), $4, $5) RETURNING id`, title, mode, day, c.class, t)
}

func (c courseWorld) attended(lesson int64, status string) {
	c.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ($1, 30, now(), $2, $3)`, status, lesson, c.learner)
}

func (c courseWorld) get(user int64, query string) (int, map[string]any) {
	return c.w.Call(user, http.MethodGet, "/api/v1/learner/course/"+query, nil)
}

func TestALearnersClassIsACourseOfItsCurriculumTopics(t *testing.T) {
	c := newCourseWorld(t)
	first := c.lesson("What are Equivalent Fractions?", "published", c.topics[1], 1)
	second := c.lesson("Finding Equivalent Fractions", "published", c.topics[1], 2)
	c.lesson("A draft the learner can't see", "draft", c.topics[1], 3)
	intro := c.lesson("Halves and Quarters", "published", c.topics[0], 0)
	extra := c.lesson("Revision", "premium", 0, 4)
	c.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/a', 600, now(), $1), ('https://example.com/b', 120, now(), $1)`, first)
	c.attended(intro, "present")
	c.attended(first, "late")
	c.attended(second, "absent")
	c.exec(`INSERT INTO site_content (key, body) VALUES ('course-pictures', $1) ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`,
		fmt.Sprintf(`{"subjects": {%q: {"hero": "course/hero.png", "hero_phone": null}}, "lessons": ["course/l1.png"]}`, c.subject))

	code, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class))
	if code != http.StatusOK {
		t.Fatalf("GET course = %d %v", code, body)
	}
	if body["title"] != "Fractions and Decimals" || body["subject"] != c.subject || body["level"] == "" || testkit.ID(body) != c.class {
		t.Errorf("the class as a course: %v", body)
	}
	photos := body["photos"].(map[string]any)
	if photos["hero"] != "/api/v1/site/assets/course/hero.png" || photos["hero_phone"] != nil || len(photos["lessons"].([]any)) != 1 {
		t.Errorf("the subject's pictures: %v", photos)
	}
	modules := body["modules"].([]any)
	if len(modules) != 3 {
		t.Fatalf("two topics and the lessons without one: %v", modules)
	}
	one, two, more := modules[0].(map[string]any), modules[1].(map[string]any), modules[2].(map[string]any)
	if one["name"] != "Understanding Fractions" || two["name"] != "Equivalent Fractions" || more["name"] != "More lessons" || more["topic"] != nil {
		t.Errorf("the topics in their order, then the rest: %v / %v / %v", one["name"], two["name"], more["name"])
	}
	if out := two["outcomes"].([]any); len(out) != 1 || out[0] != "Be able to find equivalent fractions" {
		t.Errorf("outcomes come from the active curriculum version: %v", out)
	}
	lessons := two["lessons"].([]any)
	if len(lessons) != 2 {
		t.Fatalf("drafts stay hidden: %v", lessons)
	}
	l1, l2 := lessons[0].(map[string]any), lessons[1].(map[string]any)
	if l1["title"] != "What are Equivalent Fractions?" || l1["seconds"] != float64(720) || l1["done"] != true {
		t.Errorf("a recorded lesson attended late is done, with its recordings' length: %v", l1)
	}
	if l2["seconds"] != float64(0) || l2["done"] != false {
		t.Errorf("a lesson missed is not done: %v", l2)
	}
	if ls := more["lessons"].([]any); len(ls) != 1 || testkit.ID(ls[0].(map[string]any)) != extra {
		t.Errorf("a premium lesson without a topic: %v", ls)
	}
}

func TestWithoutAClassTheCourseIsTheOneStudiedLast(t *testing.T) {
	c := newCourseWorld(t)
	other := c.w.Class(c.w.School("Other School"), c.teacher)
	c.w.Enrol(other, c.learner)
	// Before any lesson is attended, the first class the learner is in.
	if code, body := c.get(c.learner, ""); code != http.StatusOK || testkit.ID(body) != min(c.class, other) {
		t.Fatalf("no lessons attended = %d %v", code, body["id"])
	}
	c.attended(c.lesson("Halves", "published", c.topics[0], 0), "present")
	if code, body := c.get(c.learner, ""); code != http.StatusOK || testkit.ID(body) != c.class {
		t.Errorf("the class with the latest lesson attended = %d %v", code, body["id"])
	}
}

func TestOnlyAnEnrolledLearnerSeesACourse(t *testing.T) {
	c := newCourseWorld(t)
	stranger := c.w.Person("student", "", 0)
	if code, _ := c.get(stranger, fmt.Sprintf("?class=%d", c.class)); code != http.StatusNotFound {
		t.Errorf("a learner not in the class = %d", code)
	}
	if code, _ := c.get(stranger, ""); code != http.StatusNotFound {
		t.Errorf("a learner in no class = %d", code)
	}
	if code, _ := c.get(c.teacher, fmt.Sprintf("?class=%d", c.class)); code != http.StatusForbidden {
		t.Errorf("a teacher = %d", code)
	}
	if code, _ := c.get(c.learner, "?class=fractions"); code != http.StatusBadRequest {
		t.Errorf("a class that isn't a number = %d", code)
	}
	c.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1`, c.class)
	if code, _ := c.get(c.learner, fmt.Sprintf("?class=%d", c.class)); code != http.StatusNotFound {
		t.Errorf("a learner who left the class = %d", code)
	}
}

// The course page's details: the class's description and end, each topic's guide, each lesson's kind and
// domain, the lessons the learner has started, the class's files for the topic, its cohort and squad, the
// learner's achievements in the class, and how the class is doing on average.
func TestACourseCarriesItsGuideFilesCohortAndAchievements(t *testing.T) {
	c := newCourseWorld(t)
	classmate := c.w.Person("student", "student", 0)
	c.w.Enrol(c.class, classmate)
	c.exec(`UPDATE classes_class SET description = 'Fractions in real life.', ends_on = current_date + 42 WHERE id = $1`, c.class)
	c.exec(`INSERT INTO class_topic_guides (class_id, topic_id, description, skills) VALUES ($1, $2, 'Find and compare equivalent fractions.', '{computation,critical}')`, c.class, c.topics[1])
	video := c.lesson("What are Equivalent Fractions?", "published", c.topics[1], 1)
	c.exec(`UPDATE lessons_lesson SET domain = 'knowledge' WHERE id = $1`, video)
	c.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/v', 1200, now(), $1)`, video)
	started := c.lesson("Finding Equivalent Fractions", "published", c.topics[1], 2)
	c.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/s', 3600, now(), $1)`, started)
	practice := c.lesson("Practice", "published", c.topics[1], 3)
	c.exec(`UPDATE lessons_lesson SET kind = 'practice', question_count = 10, domain = 'values' WHERE id = $1`, practice)
	c.attended(video, "present")   // 30 minutes of a 20-minute lesson: done
	c.attended(started, "present") // 30 minutes of an hour: started
	// The classmate finished every lesson.
	for _, l := range []int64{video, started, practice} {
		c.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 60, now(), $1, $2)`, l, classmate)
	}
	c.exec(`INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
		  publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language,
		  version, is_featured, created_at, updated_at, uploaded_by_id, topic_id, file_size)
		VALUES (gen_random_uuid(), 'Module Notes', '', 'notes', 'teacher', '', 'class', 'published', '', '', '', 'application/pdf', '',
		  'none', 'en', 1, false, now(), now(), $1, $2, 2097152)`, c.teacher, c.topics[1])
	c.exec(`INSERT INTO resources_contentvisibilityrule (created_at, content_item_id, target_class_id)
		SELECT now(), id, $1 FROM resources_contentitem WHERE title = 'Module Notes' AND topic_id = $2`, c.class, c.topics[1])
	squad := fmt.Sprintf("cohort-%d", c.class)
	c.exec(`INSERT INTO study_squads (slug, name, join_code, class_id) VALUES ($1, 'Cohort Study Squad', $1, $2)`, squad, c.class)
	c.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset)
		SELECT id, $2, 'mate', 'Mate', '/api/v1/site/assets/course/face-1.png' FROM study_squads WHERE slug = $1`, squad, classmate)
	c.exec(`UPDATE class_topic_guides SET icon = 'percent' WHERE class_id = $1`, c.class)
	c.exec(`INSERT INTO learner_achievements (learner_id, achievement_code, title, category, description, class_id, icon, icon_tone)
		VALUES ($1, 'streak-3', 'Lesson Streak', 'module', '3 days', $2, 'bolt', 'amber')`, c.learner, c.class)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = c.w.Pool.Exec(ctx, `DELETE FROM resources_contentvisibilityrule WHERE target_class_id = $1`, c.class)
		_, _ = c.w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE topic_id = $1`, c.topics[1])
		_, _ = c.w.Pool.Exec(ctx, `DELETE FROM study_squads WHERE slug = $1`, squad)
		_, _ = c.w.Pool.Exec(ctx, `DELETE FROM learner_achievements WHERE class_id = $1`, c.class)
	})

	code, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class))
	if code != http.StatusOK {
		t.Fatalf("GET course = %d %v", code, body)
	}
	if body["description"] != "Fractions in real life." || body["ends_on"] == nil {
		t.Errorf("the class's description and end: %v %v", body["description"], body["ends_on"])
	}
	// The learner finished 1 of 3 lessons, the classmate all 3: (33 + 100) / 2.
	if body["class_average"] != float64(67) {
		t.Errorf("class average = %v", body["class_average"])
	}
	cohort := body["cohort"].(map[string]any)
	if cohort["learners"] != float64(2) || cohort["squad"] != squad || cohort["joined"] != false || cohort["members"] != float64(1) ||
		len(cohort["faces"].([]any)) != 1 {
		t.Errorf("the cohort and its squad: %v", cohort)
	}
	badges := body["badges"].([]any)
	if len(badges) != 1 || badges[0].(map[string]any)["detail"] != "3 days" || fmt.Sprint(badges[0].(map[string]any)["icon"]) != "map[name:bolt tone:amber]" {
		t.Errorf("the learner's achievements in the class: %v", badges)
	}
	two := body["modules"].([]any)[1].(map[string]any)
	if two["description"] != "Find and compare equivalent fractions." || len(two["skills"].([]any)) != 2 ||
		fmt.Sprint(two["icon"]) != "map[name:percent tone:blue]" {
		t.Errorf("the topic's guide: %v %v", two["description"], two["skills"])
	}
	files := two["resources"].([]any)
	if len(files) != 1 || files[0].(map[string]any)["title"] != "Module Notes" || files[0].(map[string]any)["kind"] != "notes" || files[0].(map[string]any)["size_bytes"] != float64(2097152) {
		t.Errorf("the class's files for the topic: %v", files)
	}
	lessons := two["lessons"].([]any)
	l1, l2, l3 := lessons[0].(map[string]any), lessons[1].(map[string]any), lessons[2].(map[string]any)
	if l1["done"] != true || l1["domain"] != "knowledge" || l1["kind"] != "video" || l1["watched"] != float64(1200) {
		t.Errorf("a video lesson watched through: %v", l1)
	}
	if l2["done"] != false || l2["started"] != true || l2["watched"] != float64(1800) {
		t.Errorf("a lesson watched in part is started: %v", l2)
	}
	if l3["kind"] != "practice" || l3["questions"] != float64(10) || l3["started"] != false {
		t.Errorf("a practice: %v", l3)
	}

	// Joining the cohort's squad.
	join := fmt.Sprintf("/api/v1/learner/course/squad/?class=%d", c.class)
	if code, _ := c.w.Call(c.learner, http.MethodPost, join, nil); code != http.StatusOK {
		t.Fatalf("join squad = %d", code)
	}
	if code, _ := c.w.Call(c.learner, http.MethodPost, join, nil); code != http.StatusOK {
		t.Errorf("joining again changes nothing = %d", code)
	}
	if _, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class)); body["cohort"].(map[string]any)["joined"] != true {
		t.Errorf("after joining: %v", body["cohort"])
	}
	stranger := c.w.Person("student", "", 0)
	if code, _ := c.w.Call(stranger, http.MethodPost, join, nil); code != http.StatusNotFound {
		t.Errorf("someone not in the class joining = %d", code)
	}
	c.exec(`DELETE FROM study_squad_members WHERE user_id = $1`, c.learner)
}

// Acceptance audit A51 and A52: watching a recording counts as attending it does, and the learner's last work opens.
func TestWatchingARecordingCountsInTheCourse(t *testing.T) {
	c := newCourseWorld(t)
	other := c.w.Class(c.w.School("Other School"), c.teacher)
	c.w.Enrol(other, c.learner)
	half, whole := c.lesson("Half watched", "published", c.topics[0], 0), c.lesson("Watched to the end", "published", c.topics[0], 1)
	c.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/a', 600, now(), $1), ('https://example.com/b', 300, now(), $2)`, half, whole)
	if _, body := c.get(c.learner, ""); testkit.ID(body) != c.class {
		t.Errorf("with nothing studied, the class with lessons opens before an empty one: %v", body["id"])
	}
	c.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 240, false, now()), ($1, $3, 300, true, now())`, c.learner, half, whole)
	_, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class))
	ls := body["modules"].([]any)[0].(map[string]any)["lessons"].([]any)
	a, b := ls[0].(map[string]any), ls[1].(map[string]any)
	if a["started"] != true || a["done"] != false || a["watched"] != float64(240) {
		t.Errorf("a recording part watched is started: %v", a)
	}
	if b["done"] != true || b["started"] != false || b["watched"] != float64(300) {
		t.Errorf("a recording watched to its end is done: %v", b)
	}
	if body["class_average"] != float64(50) {
		t.Errorf("the class average counts it too: %v", body["class_average"])
	}
	c.exec(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id) VALUES ('Theirs', 'published', now(), now(), now(), $1)`, other)
	c.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) SELECT $1, id, 5, false, now() + interval '1 hour' FROM lessons_lesson WHERE parent_class_id = $2`, c.learner, other)
	if _, body := c.get(c.learner, ""); testkit.ID(body) != other {
		t.Errorf("the class of the lesson watched last: %v", body["id"])
	}
}
