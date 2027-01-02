package videolessons

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func lessonPath(id int64, rest string) string {
	return fmt.Sprintf("/api/v1/learner/video-lessons/%d/%s", id, rest)
}

// lessonIn is the hub's lesson with that id.
func lessonIn(t *testing.T, body map[string]any, id int64) map[string]any {
	t.Helper()
	for _, l := range body["lessons"].([]any) {
		if m := l.(map[string]any); testkit.ID(m) == id {
			return m
		}
	}
	t.Fatalf("lesson %d is not in %v", id, body["lessons"])
	return nil
}

func TestWatchingALessonKeepsTheLearnersPlaceAndFinishesIt(t *testing.T) {
	v := newVideoWorld(t)
	intro := v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)

	_, body := v.get(v.learner)
	if l := lessonIn(t, body, intro); l["watched"] != float64(0) || l["last_watched"] != nil {
		t.Errorf("an unwatched lesson: %v", l)
	}
	if code, b := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 300}); code != http.StatusNoContent {
		t.Fatalf("PUT progress = %d %v", code, b)
	}
	_, body = v.get(v.learner)
	if l := lessonIn(t, body, intro); l["watched"] != float64(300) || l["last_watched"] == nil || l["done"] != false {
		t.Errorf("part-watched: %v", l)
	}
	if code, _ := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 5000}); code != http.StatusNoContent {
		t.Fatalf("PUT progress past the end = %d", code)
	}
	_, body = v.get(v.learner)
	if l := lessonIn(t, body, intro); l["watched"] != float64(842) || l["done"] != true {
		t.Errorf("watched to the end, no further than its length: %v", l)
	}
	// Starting it again keeps it finished.
	v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 0})
	_, body = v.get(v.learner)
	if l := lessonIn(t, body, intro); l["watched"] != float64(842) || l["done"] != true {
		t.Errorf("restarted after finishing: %v", l)
	}
	// Watching, at any speed and however often, says nothing of what the learner can do (the audit's T03).
	var claims int
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM competency_evidence WHERE learner_id = $1)
		+ (SELECT count(*) FROM learner_skill_mastery WHERE learner_id = $1) + (SELECT count(*) FROM learner_mastery_history WHERE learner_id = $1)`,
		v.learner).Scan(&claims); err != nil || claims != 0 {
		t.Errorf("watching a video made %d claims about the learner's skill (%v)", claims, err)
	}

	if code, _ := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": -1}); code != http.StatusBadRequest {
		t.Errorf("a negative place = %d", code)
	}
	stranger := v.w.Person("student", "", 0)
	if code, _ := v.w.Call(stranger, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 10}); code != http.StatusNotFound {
		t.Errorf("a lesson outside the learner's classes = %d", code)
	}
	if code, _ := v.w.Call(v.teacher, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 10}); code != http.StatusForbidden {
		t.Errorf("a teacher = %d", code)
	}
}

// A phone that lost its connection sends its place late. One the learner reached since, on another device, stands.
func TestAPlaceSentLateDoesNotReplaceANewerOne(t *testing.T) {
	v := newVideoWorld(t)
	intro := v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)
	for _, step := range []struct {
		say     string
		sent    map[string]any
		watched float64
		done    bool
	}{
		{"late, with nothing newer", map[string]any{"seconds": 100, "held_ms": 60_000}, 100, false},
		{"on another device", map[string]any{"seconds": 500}, 500, false},
		{"from before that, late", map[string]any{"seconds": 130, "held_ms": 30_000}, 500, false},
		{"going back, in its turn", map[string]any{"seconds": 40, "held_ms": 0}, 40, false},
		{"the end, reached before that and sent late", map[string]any{"seconds": 842, "held_ms": 30_000}, 842, true},
	} {
		if code, b := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), step.sent); code != http.StatusNoContent {
			t.Fatalf("%s: PUT = %d %v", step.say, code, b)
		}
		_, body := v.get(v.learner)
		if l := lessonIn(t, body, intro); l["watched"] != step.watched || l["done"] != step.done {
			t.Errorf("%s: %v", step.say, l)
		}
	}
	var seconds int
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT seconds FROM lesson_watch_progress WHERE user_id = $1 AND lesson_id = $2`, v.learner, intro).Scan(&seconds); err != nil || seconds != 40 {
		t.Errorf("finished late, the place is still the newer one: %d (%v)", seconds, err)
	}
	if code, _ := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 10, "held_ms": -1}); code != http.StatusBadRequest {
		t.Errorf("held for less than no time = %d", code)
	}
}

func TestALearnerSavesLessonsToWatchLaterAndForOffline(t *testing.T) {
	v := newVideoWorld(t)
	intro := v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)
	cells := v.lesson(v.science, "Cells", "published", 0, 2, 1200)

	_, body := v.get(v.learner)
	saved := body["saved"].(map[string]any)
	if len(saved["later"].([]any)) != 0 || len(saved["downloaded"].([]any)) != 0 {
		t.Errorf("nothing saved yet: %v", saved)
	}
	for _, p := range []string{lessonPath(intro, "saved/later/"), lessonPath(intro, "saved/later/"), lessonPath(cells, "saved/downloaded/")} {
		if code, b := v.w.Call(v.learner, http.MethodPut, p, nil); code != http.StatusNoContent {
			t.Fatalf("PUT %s = %d %v", p, code, b)
		}
	}
	_, body = v.get(v.learner)
	saved = body["saved"].(map[string]any)
	if later := saved["later"].([]any); len(later) != 1 || later[0] != float64(intro) {
		t.Errorf("saved to watch later, once: %v", saved)
	}
	if down := saved["downloaded"].([]any); len(down) != 1 || down[0] != float64(cells) {
		t.Errorf("downloaded: %v", saved)
	}
	if code, _ := v.w.Call(v.learner, http.MethodDelete, lessonPath(intro, "saved/later/"), nil); code != http.StatusNoContent {
		t.Errorf("DELETE = %d", code)
	}
	_, body = v.get(v.learner)
	if later := body["saved"].(map[string]any)["later"].([]any); len(later) != 0 {
		t.Errorf("removed from watch later: %v", later)
	}

	if code, _ := v.w.Call(v.learner, http.MethodPut, lessonPath(intro, "saved/favourites/"), nil); code != http.StatusNotFound {
		t.Errorf("a list there isn't = %d", code)
	}
	stranger := v.w.Person("student", "", 0)
	if code, _ := v.w.Call(stranger, http.MethodPut, lessonPath(intro, "saved/later/"), nil); code != http.StatusNotFound {
		t.Errorf("someone else's class's lesson = %d", code)
	}
}

func TestALessonShowsWhoUploadedItAndItsFigures(t *testing.T) {
	v := newVideoWorld(t)
	intro := v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)
	cells := v.lesson(v.science, "Cells", "published", 0, 2, 1200)
	uploader := v.w.Person("teacher", "teacher", 0)
	v.exec(`UPDATE accounts_user SET full_name = 'Mr. James Kato' WHERE id = $1`, uploader)
	v.exec(`UPDATE lessons_lessonrecording SET uploaded_by_id = $1, board = 'x² + 5x + 6' WHERE lesson_id = $2`, uploader, intro)
	v.exec(`INSERT INTO lesson_video_brought_forward (lesson_id, views, likes, comments, rating) VALUES ($1, 18419, 2140, 186, 4.9)`, intro)
	other := v.w.Person("student", "", 0)
	v.w.Enrol(v.maths, other)
	v.w.Call(other, http.MethodPut, lessonPath(intro, "progress/"), map[string]any{"seconds": 60})

	_, body := v.get(v.learner)
	l := lessonIn(t, body, intro)
	if l["uploader"] != "Mr. James Kato" || l["views"] != float64(18420) || l["likes"] != float64(2140) || l["comments"] != float64(186) || l["rating"] != 4.9 || l["board"] != "x² + 5x + 6" {
		t.Errorf("figures brought forward, and a view for each learner who watched since: %v", l)
	}
	var teacher string
	if err := v.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, v.teacher).Scan(&teacher); err != nil {
		t.Fatal(err)
	}
	c := lessonIn(t, body, cells)
	if c["uploader"] != teacher || c["views"] != float64(0) || c["likes"] != float64(0) || c["comments"] != float64(0) || c["rating"] != nil || c["board"] != "" {
		t.Errorf("a lesson with nothing brought forward: its class's teacher, no figures and no rating: %v", c)
	}
}

func TestATopicQuizIsTheSubjectsNewestPracticePaper(t *testing.T) {
	v := newVideoWorld(t)
	v.lesson(v.maths, "Introduction to Quadratics", "published", v.topic, 1, 842)
	subject := fmt.Sprintf("video-%d", v.learner)
	insert := func(year int, published bool) int64 {
		return v.scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes, published)
			VALUES ('test-board', $1, $2, '1', 'UCE', $3, 'Maths', 'Section A', 60, $4) RETURNING id`, subject, year, v.mathsName, published)
	}
	insert(2021, true)
	newest := insert(2023, true)
	insert(2024, false)
	t.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM practice_papers WHERE board = 'test-board' AND subject = $1`, subject)
	})

	_, body := v.get(v.learner)
	quizzes := body["quizzes"].([]any)
	if len(quizzes) != 1 {
		t.Fatalf("one quiz, for the subject with a published paper: %v", quizzes)
	}
	if q := quizzes[0].(map[string]any); q["subject"] != v.mathsName || q["paper"] != float64(newest) {
		t.Errorf("the newest published paper: %v", q)
	}
}
