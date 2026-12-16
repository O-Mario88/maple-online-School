package videolessons

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// videoWorld is a school with two classes of subjects of its own (one with a curriculum topic) and a
// learner enrolled in both.
type videoWorld struct {
	w                      *testkit.World
	learner, teacher       int64
	maths, science, topic  int64
	mathsName, scienceName string
	level                  string
}

func (v videoWorld) exec(q string, args ...any) {
	v.w.T.Helper()
	if _, err := v.w.Pool.Exec(context.Background(), q, args...); err != nil {
		v.w.T.Fatalf("fixture: %v", err)
	}
}

func (v videoWorld) scalar(q string, args ...any) int64 {
	v.w.T.Helper()
	var id int64
	if err := v.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		v.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func newVideoWorld(t *testing.T) videoWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Video School")
	v := videoWorld{w: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school)}
	v.mathsName, v.scienceName = fmt.Sprintf("Video Maths %d", v.learner), fmt.Sprintf("Video Science %d", v.learner)
	level := w.ClassLevel()
	if err := w.Pool.QueryRow(context.Background(), `SELECT name FROM curriculum_classlevel WHERE id = $1`, level).Scan(&v.level); err != nil {
		t.Fatalf("fixture: %v", err)
	}
	var subjects, offered []int64
	for _, name := range []string{v.mathsName, v.scienceName} {
		s := v.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, name)
		subjects = append(subjects, s)
		offered = append(offered, v.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, s))
	}
	v.topic = v.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Quadratics', 1, $1, $2) RETURNING id`, level, subjects[0])
	v.maths, v.science = w.Class(school, v.teacher), w.Class(school, v.teacher)
	v.exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered[0], v.maths)
	v.exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered[1], v.science)
	w.Enrol(v.maths, v.learner)
	w.Enrol(v.science, v.learner)
	// Runs before testkit's own clean-up (which deletes the lessons and classes), so it lets go of them first.
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_content WHERE key = $1`, PicturesKey)
		_, _ = w.Pool.Exec(ctx, `UPDATE lessons_lesson SET topic_id = NULL WHERE topic_id = $1`, v.topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, v.topic)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = ANY($1)`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = ANY($1)`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, subjects)
	})
	return v
}

// lesson adds a lesson to a class (topic 0 = none) on day `day` of the last month, recorded for
// `seconds` when above 0, and returns its id.
func (v videoWorld) lesson(class int64, title, mode string, topic int64, day, seconds int) int64 {
	var t any
	if topic != 0 {
		t = topic
	}
	id := v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, $2, now() - make_interval(days => $3), now() - make_interval(days => $3), now(), $4, $5) RETURNING id`, title, mode, 30-day, class, t)
	if seconds > 0 {
		v.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/v', $1, now(), $2)`, seconds, id)
	}
	return id
}

func (v videoWorld) attended(lesson int64, status string) {
	v.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ($1, 30, now(), $2, $3)`, status, lesson, v.learner)
}

func (v videoWorld) get(user int64) (int, map[string]any) {
	return v.w.Call(user, http.MethodGet, "/api/v1/learner/video-lessons/", nil)
}

func TestALearnersVideoLessonsAreTheirClassesRecordedLessons(t *testing.T) {
	v := newVideoWorld(t)
	v.lesson(v.maths, "Not recorded yet", "published", v.topic, 1, 0)
	intro := v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 2, 842)
	v.lesson(v.maths, "A recorded draft", "draft", v.topic, 3, 600)
	factor := v.lesson(v.maths, "Factorising", "premium", 0, 4, 965)
	cells := v.lesson(v.science, "Cells", "published", 0, 5, 1200)
	v.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/w', 100, now(), $1)`, factor)
	v.attended(intro, "late")
	v.attended(factor, "absent")
	v.attended(cells, "present")
	v.exec(`INSERT INTO site_content (key, body) VALUES ($1, '{"hero": "video-lessons/hero.png"}') ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body`, PicturesKey)

	code, body := v.get(v.learner)
	if code != http.StatusOK {
		t.Fatalf("GET video lessons = %d %v", code, body)
	}
	if body["hero"] != "/api/v1/site/assets/video-lessons/hero.png" {
		t.Errorf("the hero picture: %v", body["hero"])
	}
	lessons := body["lessons"].([]any)
	if len(lessons) != 3 {
		t.Fatalf("only recorded lessons that aren't drafts: %v", lessons)
	}
	one, two, three := lessons[0].(map[string]any), lessons[1].(map[string]any), lessons[2].(map[string]any)
	if testkit.ID(one) != intro || one["title"] != "Introduction to Quadratics" || one["subject"] != v.mathsName || one["level"] != v.level ||
		one["topic"] != "Quadratics" || one["number"] != float64(1) || one["seconds"] != float64(842) || one["done"] != true || one["added"] == "" {
		t.Errorf("a recorded lesson attended late, first among its class's recordings: %v", one)
	}
	if testkit.ID(two) != factor || two["topic"] != "" || two["number"] != float64(2) || two["seconds"] != float64(1065) || two["done"] != false {
		t.Errorf("a premium lesson on no topic, its recordings' length, missed: %v", two)
	}
	if testkit.ID(three) != cells || three["subject"] != v.scienceName || three["number"] != float64(1) || three["done"] != true {
		t.Errorf("each class numbers its own lessons: %v", three)
	}
}

func TestOnlyALearnersOwnClassesGiveVideoLessons(t *testing.T) {
	v := newVideoWorld(t)
	v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)
	stranger := v.w.Person("student", "", 0)
	code, body := v.get(stranger)
	if code != http.StatusOK || len(body["lessons"].([]any)) != 0 || body["hero"] != nil {
		t.Errorf("a learner in no class sees none, and no hero without pictures = %d %v", code, body)
	}
	if code, _ := v.get(v.teacher); code != http.StatusForbidden {
		t.Errorf("a teacher = %d", code)
	}
	v.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1`, v.maths)
	if code, body := v.get(v.learner); code != http.StatusOK || len(body["lessons"].([]any)) != 0 {
		t.Errorf("a learner who left the class = %d %v", code, body)
	}
}
