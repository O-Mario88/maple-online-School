package learnerlesson

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// lessonWorld is a learner in a Mathematics class with a lesson on Quadratic Expressions (strand Algebra),
// recorded with chapters and a transcript, with notes, a quick check, a practice paper and a quiz, and
// the class's next lesson after it.
type lessonWorld struct {
	w                       *testkit.World
	learner, teacher, class int64
	lesson, next, topic     int64
	recording, paper, quiz  int64
	subject                 string
}

func (v lessonWorld) exec(q string, args ...any) {
	v.w.T.Helper()
	if _, err := v.w.Pool.Exec(context.Background(), q, args...); err != nil {
		v.w.T.Fatalf("fixture: %v", err)
	}
}

func (v lessonWorld) scalar(q string, args ...any) int64 {
	v.w.T.Helper()
	var id int64
	if err := v.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		v.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func newLessonWorld(t *testing.T) lessonWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Lesson School")
	v := lessonWorld{w: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school)}
	v.subject = fmt.Sprintf("Lesson Maths %d", v.learner)
	level := w.ClassLevel()
	subject := v.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, v.subject)
	offered := v.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	v.topic = v.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, strand) VALUES ('Quadratic Expressions', 1, $1, $2, 'Algebra') RETURNING id`, level, subject)
	v.class = w.Class(school, v.teacher)
	v.exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, v.class)
	w.Enrol(v.class, v.learner)

	v.lesson = v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id, summary, difficulty, objectives)
		VALUES ('Completing the square', 'published', now() - interval '2 days', now() - interval '2 days', now(), $1, $2,
		  'Learn how to complete the square.', 'Intermediate', ARRAY['Understand completing the square.', 'Solve quadratics with it.']) RETURNING id`, v.class, v.topic)
	v.next = v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id, topic_id)
		VALUES ('Solving Quadratic Equations', 'published', now() + interval '1 day', now(), $1, $2) RETURNING id`, v.class, v.topic)
	v.recording = v.scalar(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/square.mp4', 1080, now(), $1) RETURNING id`, v.lesson)
	v.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/next.mp4', 760, now(), $1)`, v.next)
	v.exec(`INSERT INTO lessons_recording_chapters (recording_id, starts_at_seconds, title) VALUES ($1, 100, 'Half and square'), ($1, 0, 'Why complete the square')`, v.recording)
	v.exec(`INSERT INTO lesson_transcript_lines (recording_id, starts_at_seconds, text) VALUES ($1, 12, 'Today we turn any quadratic into a perfect square.')`, v.recording)
	v.exec(`INSERT INTO lessons_lessonnote (content_blocks, created_at, updated_at, lesson_id) VALUES ('["Halve the number in front of x, then square it."]', now(), now(), $1)`, v.lesson)
	v.exec(`INSERT INTO lesson_quick_checks (lesson_id, question, options, answer, right_note, wrong_note)
		VALUES ($1, 'Complete the square: x² + 10x + ___', ARRAY['5', '10', '25', '100'], 2, 'Half of 10 is 5, and 5² = 25.', 'Halve the 10 first, then square it.')`, v.lesson)
	v.paper = v.scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('lesson-test', $1, 2023, '1', 'UCE', $2, 'Maths', 'Section A', 60) RETURNING id`, fmt.Sprintf("lesson-%d", v.learner), v.subject)
	v.quiz = v.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config)
		VALUES ('quiz', 'teacher', 10, now(), '', true, 'Completing the square quiz', '{}') RETURNING id`)
	v.exec(`UPDATE lessons_lesson SET practice_paper_id = $1, quiz_assessment_id = $2 WHERE id = $3`, v.paper, v.quiz, v.lesson)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_attempts WHERE paper_id = $1`, v.paper)
		_, _ = w.Pool.Exec(ctx, `UPDATE lessons_lesson SET practice_paper_id = NULL, quiz_assessment_id = NULL, topic_id = NULL WHERE parent_class_id = $1`, v.class)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE id = $1`, v.paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_submission WHERE assessment_id = $1`, v.quiz)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE id = $1`, v.quiz)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`, v.topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, v.topic)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, v.class)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	return v
}

func (v lessonWorld) page(user int64, query string) (int, map[string]any) {
	return v.w.Call(user, http.MethodGet, "/api/v1/learner/lesson/"+query, nil)
}

func activities(body map[string]any) map[string]bool {
	out := map[string]bool{}
	for _, a := range body["activities"].([]any) {
		m := a.(map[string]any)
		out[m["key"].(string)] = m["done"].(bool)
	}
	return out
}

func TestALearnerReadsTheirLessonAsItsPageShowsIt(t *testing.T) {
	v := newLessonWorld(t)
	code, body := v.page(v.learner, fmt.Sprintf("?id=%d", v.lesson))
	if code != http.StatusOK {
		t.Fatalf("GET = %d %v", code, body)
	}
	if testkit.ID(body) != v.lesson || body["title"] != "Completing the square" || body["summary"] != "Learn how to complete the square." ||
		body["subject"] != v.subject || body["strand"] != "Algebra" || body["topic"] != "Quadratic Expressions" || body["level"] != "Intermediate" {
		t.Errorf("the lesson, its breadcrumb and its level: %v", body)
	}
	rec := body["recording"].(map[string]any)
	if rec["url"] != "https://example.com/square.mp4" || rec["seconds"] != float64(1080) || body["live"] != nil {
		t.Errorf("its recording: %v %v", rec, body["live"])
	}
	if place := body["place"].(map[string]any); place["seconds"] != float64(0) || place["done"] != false || body["saved"] != false {
		t.Errorf("not started or saved yet: %v %v", place, body["saved"])
	}
	if obj := body["objectives"].([]any); len(obj) != 2 || obj[0] != "Understand completing the square." {
		t.Errorf("the lesson's objectives: %v", obj)
	}
	chapters := body["chapters"].([]any)
	if len(chapters) != 2 || chapters[0].(map[string]any)["title"] != "Why complete the square" || chapters[1].(map[string]any)["at"] != float64(100) {
		t.Errorf("chapters in order: %v", chapters)
	}
	if tr := body["transcript"].([]any); len(tr) != 1 || tr[0].(map[string]any)["at"] != float64(12) {
		t.Errorf("the transcript: %v", tr)
	}
	if notes := body["notes"].([]any); len(notes) != 1 || notes[0] != "Halve the number in front of x, then square it." {
		t.Errorf("the notes: %v", notes)
	}
	next := body["next"].(map[string]any)
	if testkit.ID(next) != v.next || next["title"] != "Solving Quadratic Equations" || next["topic"] != "Quadratic Expressions" || next["seconds"] != float64(760) {
		t.Errorf("the class's next lesson: %v", next)
	}
	check := body["check"].(map[string]any)
	if check["question"] != "Complete the square: x² + 10x + ___" || len(check["options"].([]any)) != 4 || check["result"] != nil {
		t.Errorf("the quick check, unanswered: %v", check)
	}
	if _, told := check["answer"]; told {
		t.Errorf("the quick check doesn't give its answer away: %v", check)
	}
	want := map[string]bool{"watch": false, "notes": false, "check": false, "practice": false, "quiz": false}
	if got := activities(body); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("activities = %v, want %v", got, want)
	}
	if body["practice_paper"] != float64(v.paper) {
		t.Errorf("the practice paper it opens: %v", body["practice_paper"])
	}
}

func TestWithNoLessonNamedTheLearnerGetsTheOneTheyLastWatchedElseTheirLatest(t *testing.T) {
	v := newLessonWorld(t)
	code, body := v.page(v.learner, "")
	if code != http.StatusOK || testkit.ID(body) != v.lesson {
		t.Errorf("the latest past lesson, not the coming one = %d %v", code, body["id"])
	}
	earlier := v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
		VALUES ('Expanding brackets', 'published', now() - interval '9 days', now(), $1) RETURNING id`, v.class)
	v.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 60, false, now())`, v.learner, earlier)
	if _, body := v.page(v.learner, ""); testkit.ID(body) != earlier {
		t.Errorf("the lesson last watched = %v", body["id"])
	}
}

func TestPracticeIsDoneOnlyOnceItsPaperIsFinished(t *testing.T) {
	v := newLessonWorld(t)
	v.exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed) VALUES ($1, $2, '{}', 3, 2, 10, false)`, v.learner, v.paper)
	if _, body := v.page(v.learner, fmt.Sprintf("?id=%d", v.lesson)); activities(body)["practice"] {
		t.Errorf("a paper only started: %v", body["activities"])
	}
}

func TestTheLearnersActivitiesInALessonAreKept(t *testing.T) {
	v := newLessonWorld(t)
	path := fmt.Sprintf("/api/v1/learner/lesson/%d/", v.lesson)
	if code, b := v.w.Call(v.learner, http.MethodPost, path+"check/", map[string]any{"choice": 1}); code != http.StatusOK || b["correct"] != false || b["note"] != "Halve the 10 first, then square it." {
		t.Errorf("a wrong answer = %d %v", code, b)
	}
	if code, b := v.w.Call(v.learner, http.MethodPost, path+"check/", map[string]any{"choice": 2}); code != http.StatusOK || b["correct"] != true || b["note"] != "Half of 10 is 5, and 5² = 25." {
		t.Errorf("the right answer = %d %v", code, b)
	}
	var first bool
	if err := v.w.Pool.QueryRow(t.Context(), `SELECT first_correct FROM lesson_quick_check_answers WHERE user_id = $1`, v.learner).Scan(&first); err != nil || first {
		t.Errorf("the first answer is kept as it was, wrong: %t %v", first, err)
	}
	if code, _ := v.w.Call(v.learner, http.MethodPost, path+"check/", map[string]any{"choice": 4}); code != http.StatusBadRequest {
		t.Errorf("an option there isn't = %d", code)
	}
	if code, _ := v.w.Call(v.learner, http.MethodPut, path+"notes-read/", nil); code != http.StatusNoContent {
		t.Errorf("notes read = %d", code)
	}
	v.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed) VALUES ($1, $2, 1080, true)`, v.learner, v.lesson)
	v.exec(`INSERT INTO lesson_saves (user_id, lesson_id, list) VALUES ($1, $2, 'later')`, v.learner, v.lesson)
	v.exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed) VALUES ($1, $2, '{}', 10, 8, 10, true)`, v.learner, v.paper)

	_, body := v.page(v.learner, fmt.Sprintf("?id=%d", v.lesson))
	want := map[string]bool{"watch": true, "notes": true, "check": true, "practice": true, "quiz": false}
	if got := activities(body); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("activities = %v, want %v", got, want)
	}
	if r := body["check"].(map[string]any)["result"].(map[string]any); r["choice"] != float64(2) || r["correct"] != true || r["note"] != "Half of 10 is 5, and 5² = 25." {
		t.Errorf("the last answer: %v", r)
	}
	if place := body["place"].(map[string]any); place["done"] != true || body["saved"] != true {
		t.Errorf("watched and saved: %v %v", place, body["saved"])
	}

	v.exec(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', now(), '{}', $1, $2)`, v.quiz, v.learner)
	_, body = v.page(v.learner, fmt.Sprintf("?id=%d", v.lesson))
	if !activities(body)["quiz"] {
		t.Errorf("the quiz taken: %v", body["activities"])
	}
}

func TestALessonWithoutItsOwnDetailsFallsBackToItsTopic(t *testing.T) {
	v := newLessonWorld(t)
	track := v.scalar(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id
		JOIN classes_class c ON c.class_level_id = l.id WHERE c.id = $1`, v.class)
	active := v.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('lesson-active', true, current_date, $1) RETURNING id`, track)
	old := v.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('lesson-old', false, current_date, $1) RETURNING id`, track)
	t.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`, v.topic)
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_curriculumversion WHERE id IN ($1, $2)`, active, old)
	})
	v.exec(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id, position)
		VALUES ('Factorise quadratic expressions.', 'C1', $1, $2, 1), ('An outcome from an old version.', 'C0', $3, $2, 0)`, active, v.topic, old)
	_, body := v.page(v.learner, fmt.Sprintf("?id=%d", v.next))
	var level string
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT cl.name FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, v.class).Scan(&level); err != nil {
		t.Fatal(err)
	}
	if body["level"] != level || body["check"] != nil || body["next"] != nil || body["practice_paper"] != nil {
		t.Errorf("the class level, no quick check and no next lesson: %v", body)
	}
	if obj := body["objectives"].([]any); len(obj) != 1 || obj[0] != "Factorise quadratic expressions." {
		t.Errorf("the topic's competencies: %v", obj)
	}
	if got := activities(body); fmt.Sprint(got) != fmt.Sprint(map[string]bool{"watch": false}) {
		t.Errorf("only watching, without notes, a check, practice or a quiz: %v", got)
	}
}

func TestALessonOpensOnlyForTheLearnersOwnClass(t *testing.T) {
	v := newLessonWorld(t)
	q := fmt.Sprintf("?id=%d", v.lesson)
	stranger := v.w.Person("student", "", 0)
	if code, _ := v.page(stranger, q); code != http.StatusNotFound {
		t.Errorf("a learner outside the class = %d", code)
	}
	if code, _ := v.w.Call(stranger, http.MethodPost, fmt.Sprintf("/api/v1/learner/lesson/%d/check/", v.lesson), map[string]any{"choice": 2}); code != http.StatusNotFound {
		t.Errorf("a stranger answering = %d", code)
	}
	if code, _ := v.page(v.teacher, q); code != http.StatusForbidden {
		t.Errorf("a teacher = %d", code)
	}
	v.exec(`UPDATE lessons_lesson SET access_mode = 'draft' WHERE id = $1`, v.lesson)
	if code, _ := v.page(v.learner, q); code != http.StatusNotFound {
		t.Errorf("a draft = %d", code)
	}
	if code, _ := v.page(v.learner, "?id=abc"); code != http.StatusBadRequest {
		t.Errorf("a bad id = %d", code)
	}
}

func TestALearnerSavesALessonForLaterFromItsPage(t *testing.T) {
	v := newLessonWorld(t)
	path := fmt.Sprintf("/api/v1/learner/lesson/%d/saved/", v.lesson)
	q := fmt.Sprintf("?id=%d", v.lesson)
	if code, _ := v.w.Call(v.learner, http.MethodPut, path, nil); code != http.StatusNoContent {
		t.Fatalf("PUT saved = %d", code)
	}
	v.w.Call(v.learner, http.MethodPut, path, nil)
	if _, body := v.page(v.learner, q); body["saved"] != true {
		t.Errorf("saved twice is saved once: %v", body["saved"])
	}
	var later int
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM lesson_saves WHERE user_id = $1 AND list = 'later'`, v.learner).Scan(&later); err != nil || later != 1 {
		t.Errorf("on the Watch Later list the video lessons page reads: %d %v", later, err)
	}
	if code, _ := v.w.Call(v.learner, http.MethodDelete, path, nil); code != http.StatusNoContent {
		t.Fatalf("DELETE saved = %d", code)
	}
	if _, body := v.page(v.learner, q); body["saved"] != false {
		t.Errorf("unsaved: %v", body["saved"])
	}
}

// exercise stores a published exercise on the lesson's topic with one question: the school's, or Maple's with school 0.
func (v lessonWorld) exercise(title string, school int64, lesson any) int64 {
	v.w.T.Helper()
	origin, owner := "maple", any(nil)
	if school != 0 {
		origin, owner = "school", school
	}
	id := v.scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, institution_id, status, published_at, lesson_id)
		SELECT $1::text, (SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1), t.class_level_id, t.subject_id, t.id, 'standard', $3::text, $4::bigint, 'published', now(), $5::bigint
		FROM curriculum_topic t WHERE t.id = $2 RETURNING id`, title, v.topic, origin, owner, lesson)
	v.exec(`INSERT INTO exercise_questions (exercise_id, position, type, prompt, options, answer, marks) VALUES ($1, 1, 'multiple_choice', 'Half of 10?', ARRAY['5', '2'], 0, 1)`, id)
	v.w.T.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM exercises WHERE id = $1`, id)
	})
	return id
}

func (v lessonWorld) tried(exercise int64) {
	v.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked) VALUES ($1, $2, '{}', '[]', 1, 1, true)`, exercise, v.learner)
}

func exercisesOf(body map[string]any) []map[string]any {
	out := []map[string]any{}
	for _, e := range body["exercises"].([]any) {
		out = append(out, e.(map[string]any))
	}
	return out
}

func TestALessonIsFollowedByTheExerciseItsTeacherPlacedThere(t *testing.T) {
	v := newLessonWorld(t)
	school := v.scalar(`SELECT institution_id FROM classes_class WHERE id = $1`, v.class)
	query := fmt.Sprintf("?id=%d", v.lesson)
	if _, body := v.page(v.learner, query); len(exercisesOf(body)) != 0 {
		t.Fatalf("a lesson with no exercise shows %v", body["exercises"])
	} else if _, asked := activities(body)["exercise"]; asked {
		t.Error("the progress asks for an exercise there isn't")
	}

	onTopic := v.exercise("On the sub-topic", 0, nil)
	_, body := v.page(v.learner, query)
	if got := exercisesOf(body); len(got) != 1 || testkit.ID(got[0]) != onTopic {
		t.Fatalf("without one of its own the lesson shows %v, not its sub-topic's", got)
	}

	first := v.exercise("After the lesson", school, v.lesson)
	second := v.exercise("After the lesson, harder", school, v.lesson)
	v.exercise("After the next lesson", school, v.next)
	_, body = v.page(v.learner, query)
	got := exercisesOf(body)
	if len(got) != 2 || testkit.ID(got[0]) != first || testkit.ID(got[1]) != second {
		t.Fatalf("the lesson shows %v, not the two placed after it", got)
	}
	if got[0]["subject_key"] != fmt.Sprintf("class-%d", v.class) || got[0]["questions"] != float64(1) || got[0]["best"] != nil || got[0]["attempts"] != float64(0) {
		t.Errorf("the exercise reads %v", got[0])
	}
	if done := activities(body)["exercise"]; done {
		t.Error("the exercise reads as done before it is tried")
	}

	v.tried(first)
	if _, body = v.page(v.learner, query); activities(body)["exercise"] {
		t.Error("one of two exercises finishes them")
	}
	v.tried(second)
	_, body = v.page(v.learner, query)
	if got := exercisesOf(body); !activities(body)["exercise"] || got[0]["best"] != float64(100) {
		t.Errorf("both tried reads %v with activities %v", got, activities(body))
	}
}

// Acceptance audit A52: a lesson had no way to the lessons before and after it, and the one it offered was the class's
// next by date, not the course's next.
func TestALessonKnowsItsPlaceInTheCourse(t *testing.T) {
	v := newLessonWorld(t)
	early := v.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) SELECT 'Numbers', 0, class_level_id, subject_id FROM curriculum_topic WHERE id = $1 RETURNING id`, v.topic)
	first := v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id, topic_id) VALUES ('Whole numbers', 'published', now() + interval '9 days', now(), $1, $2) RETURNING id`, v.class, early)
	last := v.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ('Revision', 'published', now() - interval '30 days', now(), $1) RETURNING id`, v.class)
	v.exec(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ('A draft', 'draft', now(), now(), $1)`, v.class)
	t.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `UPDATE lessons_lesson SET topic_id = NULL WHERE topic_id = $1`, early)
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, early)
	})
	order := []int64{first, v.lesson, v.next, last}
	for i, id := range order {
		_, body := v.page(v.learner, fmt.Sprintf("?id=%d", id))
		in := body["in_course"].(map[string]any)
		if in["n"] != float64(i+1) || in["of"] != float64(len(order)) || in["class"] != float64(v.class) || in["title"] == "" {
			t.Errorf("lesson %d of the course: %v", i+1, in)
		}
		if i > 0 && testkit.ID(in["previous"].(map[string]any)) != order[i-1] || i == 0 && in["previous"] != nil {
			t.Errorf("before lesson %d: %v", i+1, in["previous"])
		}
		if i+1 < len(order) && (testkit.ID(in["next"].(map[string]any)) != order[i+1] || testkit.ID(body["next"].(map[string]any)) != order[i+1]) {
			t.Errorf("after lesson %d: %v %v", i+1, in["next"], body["next"])
		}
		if i+1 == len(order) && (in["next"] != nil || body["next"] != nil) {
			t.Errorf("nothing follows the last: %v %v", in["next"], body["next"])
		}
	}
}

// Acceptance audit A51: a video that could not load said nothing.
func TestALearnerTellsTheirTeacherAVideoWontPlay(t *testing.T) {
	v := newLessonWorld(t)
	path := fmt.Sprintf("/api/v1/learner/lesson/%d/video-fault/", v.lesson)
	outsider := v.w.Person("student", "", 0)
	if code, _ := v.w.Call(outsider, http.MethodPost, path, map[string]any{"seconds": 100}); code != http.StatusNotFound {
		t.Errorf("a learner outside the class = %d", code)
	}
	if code, _ := v.w.Call(v.learner, http.MethodPost, path, map[string]any{"seconds": -1}); code != http.StatusBadRequest {
		t.Errorf("a place before the start = %d", code)
	}
	code, body := v.w.Call(v.learner, http.MethodPost, path, map[string]any{"seconds": 100})
	if code != http.StatusCreated {
		t.Fatalf("tell the teacher = %d %v", code, body)
	}
	t.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM msg_threads WHERE staff_id = $1`, v.teacher)
	})
	if n := v.scalar(`SELECT count(*) FROM msg_threads t JOIN msg_messages m ON m.thread_id = t.id
		WHERE t.staff_id = $1 AND t.student_id = $2 AND m.body = 'The video in “Completing the square” won’t play for me. I was at 1:40.'`, v.teacher, v.learner); n != 1 {
		t.Errorf("the teacher's message: %d", n)
	}
	if v.w.Notes(v.teacher, "message") != 1 {
		t.Error("the teacher is told once")
	}
}
