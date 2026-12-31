package learnerlesson

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// asked puts a question in the lesson's video.
func (v lessonWorld) asked(at int, kind, prompt, note string) int64 {
	v.w.T.Helper()
	return v.scalar(`INSERT INTO lesson_video_prompts (recording_id, at_seconds, kind, prompt, note, caption, written_by)
		VALUES ($1, $2, $3, $4, $5, 'Today we turn any quadratic into a perfect square.', $6) RETURNING id`, v.recording, at, kind, prompt, note, v.teacher)
}

func (v lessonWorld) reply(user, prompt int64, text string, skipped bool) (int, map[string]any) {
	return v.w.Call(user, http.MethodPut, fmt.Sprintf("/api/v1/learner/lesson/%d/prompts/%d/", v.lesson, prompt), map[string]any{"text": text, "skipped": skipped})
}

func (v lessonWorld) prompts() []map[string]any {
	v.w.T.Helper()
	code, body := v.page(v.learner, fmt.Sprintf("?id=%d", v.lesson))
	if code != http.StatusOK {
		v.w.T.Fatalf("GET = %d %v", code, body)
	}
	out := []map[string]any{}
	for _, p := range body["prompts"].([]any) {
		out = append(out, p.(map[string]any))
	}
	return out
}

func TestALearnerAnswersAVideosQuestionBeforeReadingTheTeachersNote(t *testing.T) {
	v := newLessonWorld(t)
	later := v.asked(300, "takeaway", "What will you remember?", "")
	first := v.asked(60, "predict", "What do we add to both sides?", "Half of b, squared.")

	got := v.prompts()
	if len(got) != 2 || got[0]["id"] != float64(first) || got[0]["at"] != float64(60) || got[0]["kind"] != "predict" || got[1]["id"] != float64(later) ||
		got[0]["caption"] != "Today we turn any quadratic into a perfect square." {
		t.Fatalf("the questions in the video's order: %v", got)
	}
	if got[0]["note"] != "" || got[0]["reply"] != nil {
		t.Errorf("the teacher's note waits for the learner's answer: %v", got[0])
	}

	code, body := v.reply(v.learner, first, "", true)
	if code != http.StatusOK || body["note"] != "" || body["reply"].(map[string]any)["skipped"] != true {
		t.Errorf("they may leave it, and the note stays shut: %d %v", code, body)
	}
	code, body = v.reply(v.learner, first, " The square of 5. ", false)
	if code != http.StatusOK || body["note"] != "Half of b, squared." || body["reply"].(map[string]any)["text"] != "The square of 5." {
		t.Errorf("one they left may still be answered: %d %v", code, body)
	}
	if code, _ = v.reply(v.learner, first, "The square of 5.", false); code != http.StatusOK {
		t.Errorf("the same answer sent again: %d", code)
	}
	if code, _ = v.reply(v.learner, first, "Half of b, squared.", false); code != http.StatusConflict {
		t.Errorf("a first answer stands: %d", code)
	}
	if code, _ = v.reply(v.learner, first, "", true); code != http.StatusConflict {
		t.Errorf("an answer can't be taken back: %d", code)
	}
	if got = v.prompts(); got[0]["reply"].(map[string]any)["text"] != "The square of 5." || got[0]["note"] == "" || got[1]["reply"] != nil {
		t.Errorf("the page keeps what they wrote: %v", got)
	}
}

func TestAVideosQuestionsAreOnlyForTheLessonsLearners(t *testing.T) {
	v := newLessonWorld(t)
	id := v.asked(60, "pause", "Work it out.", "25")
	stranger := v.w.Person("student", "student", v.w.School("Elsewhere"))
	if code, _ := v.reply(stranger, id, "25", false); code != http.StatusNotFound {
		t.Errorf("a learner outside the class: %d", code)
	}
	if code, _ := v.reply(v.teacher, id, "25", false); code != http.StatusForbidden {
		t.Errorf("a teacher answering: %d", code)
	}
	for name, text := range map[string]string{"nothing": "", "too much": strings.Repeat("é", 1001)} {
		if code, _ := v.reply(v.learner, id, text, false); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	if code, _ := v.reply(v.learner, id, "25", true); code != http.StatusBadRequest {
		t.Errorf("answered and left at once: %d", code)
	}

	// Taken off by the teacher, or in a recording the page no longer plays.
	v.exec(`UPDATE lesson_video_prompts SET retired_at = now() WHERE id = $1`, id)
	if code, _ := v.reply(v.learner, id, "25", false); code != http.StatusNotFound || len(v.prompts()) != 0 {
		t.Errorf("a question taken off: %d", code)
	}
	id = v.asked(70, "pause", "Work it out.", "25")
	v.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/again.mp4', 900, now() + interval '1 minute', $1)`, v.lesson)
	if code, _ := v.reply(v.learner, id, "25", false); code != http.StatusNotFound || len(v.prompts()) != 0 {
		t.Errorf("a question of an earlier recording: %d", code)
	}
}
