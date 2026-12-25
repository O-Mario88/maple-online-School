package lessons

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// recorded is a published lesson with a recording of 600 seconds, whose transcript has a line at 0 and one at 100.
func (c classroom) recorded(t *testing.T) (lesson, recording int64) {
	t.Helper()
	lesson = c.lesson(t, "published")
	return lesson, c.recording(t, lesson, "Leaves are green.", "Now the light goes out.")
}

func (c classroom) recording(t *testing.T, lesson int64, first, second string) int64 {
	t.Helper()
	code, body := c.w.Call(c.teacher, http.MethodPost, recordingsURL, map[string]any{"lesson": lesson, "url": "https://example.com/v.mp4", "duration": 600})
	if code != http.StatusCreated {
		t.Fatalf("add a recording: %d %v", code, body)
	}
	id := testkit.ID(body)
	c.exec(t, `INSERT INTO lesson_transcript_lines (recording_id, starts_at_seconds, text) VALUES ($1, 0, $2), ($1, 100, $3)`, id, first, second)
	return id
}

func (c classroom) exec(t *testing.T, q string, args ...any) {
	t.Helper()
	if _, err := c.w.Pool.Exec(context.Background(), q, args...); err != nil {
		t.Fatalf("fixture: %v", err)
	}
}

func promptsURL(lesson int64) string { return lessonsURL + itoa(lesson) + "/video-prompts/" }

func ask(at int, kind, prompt, note string) map[string]any {
	return map[string]any{"at": at, "kind": kind, "prompt": prompt, "note": note}
}

// set puts questions in the lesson's video and gives back the answer's code and body.
func (c classroom) set(user, lesson, recording int64, prompts ...map[string]any) (int, map[string]any) {
	return c.w.Call(user, http.MethodPut, promptsURL(lesson), map[string]any{"recording": recording, "prompts": append([]map[string]any{}, prompts...)})
}

func promptsIn(body map[string]any, key string) []map[string]any {
	out := []map[string]any{}
	for _, p := range body[key].([]any) {
		out = append(out, p.(map[string]any))
	}
	return out
}

func TestATeacherPutsQuestionsInALessonsVideo(t *testing.T) {
	c := newClassroom(t)
	lesson, recording := c.recorded(t)

	code, body := c.set(c.teacher, lesson, recording,
		ask(590, "takeaway", " What will you remember? ", ""),
		ask(120, "predict", "What happens to the starch?", "It is used up."))
	if code != http.StatusOK {
		t.Fatalf("set the questions: %d %v", code, body)
	}
	got := promptsIn(body, "prompts")
	if len(got) != 2 || got[0]["kind"] != "predict" || got[1]["prompt"] != "What will you remember?" {
		t.Fatalf("the questions, in the video's order: %v", got)
	}
	if got[0]["caption"] != "Now the light goes out." || got[0]["moved"] != false {
		t.Errorf("a question carries what is said at its moment: %v", got[0])
	}
	if code, body = c.w.Call(c.head, http.MethodGet, promptsURL(lesson), nil); code != http.StatusOK || len(promptsIn(body, "prompts")) != 2 {
		t.Errorf("the school's head reads them: %d %v", code, body)
	}

	// The words said there are changed afterwards: the teacher is told, until they save the question again.
	c.exec(t, `UPDATE lesson_transcript_lines SET text = 'The lamp is switched off.' WHERE recording_id = $1 AND starts_at_seconds = 100`, recording)
	_, body = c.w.Call(c.teacher, http.MethodGet, promptsURL(lesson), nil)
	if promptsIn(body, "prompts")[0]["moved"] != true {
		t.Errorf("a changed transcript is flagged: %v", body)
	}
	again := promptsIn(body, "prompts")[0]
	code, body = c.set(c.teacher, lesson, recording, map[string]any{"id": again["id"], "at": 130, "kind": "predict", "prompt": "What happens to the starch now?", "note": ""})
	got = promptsIn(body, "prompts")
	if code != http.StatusOK || len(got) != 1 || got[0]["id"] != again["id"] || got[0]["at"] != float64(130) || got[0]["moved"] != false {
		t.Errorf("one is changed and the other taken off: %d %v", code, body)
	}
}

func TestOnlyThoseWhoRunTheLessonSetItsVideoQuestions(t *testing.T) {
	c := newClassroom(t)
	lesson, recording := c.recorded(t)
	for name, user := range map[string]int64{"learner": c.student, "parent": c.parent, "colleague": c.colleague, "another school's teacher": c.outsider} {
		if code, _ := c.set(user, lesson, recording, ask(1, "pause", "Stop", "")); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s set questions: %d", name, code)
		}
		if code, _ := c.w.Call(user, http.MethodGet, promptsURL(lesson), nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s read the teacher's questions: %d", name, code)
		}
	}
}

func TestAVideosQuestionsAreRefusedWhenTheyDontFitIt(t *testing.T) {
	c := newClassroom(t)
	lesson, recording := c.recorded(t)
	seven := []map[string]any{}
	for i := range 7 {
		seven = append(seven, ask(i, "pause", "Think", ""))
	}
	for name, prompts := range map[string][]map[string]any{
		"after the end":                    {ask(601, "pause", "Think", "")},
		"before the start":                 {ask(-1, "pause", "Think", "")},
		"no words":                         {ask(1, "pause", "  ", "")},
		"an unknown kind":                  {ask(1, "quiz", "Think", "")},
		"a comparison with nothing beside": {ask(1, "compare", "Your answer?", "")},
		"two at one moment":                {ask(1, "pause", "Think", ""), ask(1, "predict", "Next?", "")},
		"too long":                         {ask(1, "pause", strings.Repeat("é", 301), "")},
		"too many":                         seven,
	} {
		if code, body := c.set(c.teacher, lesson, recording, prompts...); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, body)
		}
	}
	unrecorded := c.lesson(t, "published")
	if code, body := c.set(c.teacher, unrecorded, 1, ask(1, "pause", "Think", "")); code != http.StatusConflict || body["code"] != "no_recording" {
		t.Errorf("a lesson with no recording: %d %v", code, body)
	}
	if code, body := c.w.Call(c.teacher, http.MethodGet, promptsURL(unrecorded), nil); code != http.StatusOK || body["recording"] != nil {
		t.Errorf("read before it is recorded: %d %v", code, body)
	}
}

func TestQuestionsBelongToTheRecordingTheyWerePlacedIn(t *testing.T) {
	c := newClassroom(t)
	lesson, first := c.recorded(t)
	if code, body := c.set(c.teacher, lesson, first, ask(120, "predict", "What happens next?", "It fades.")); code != http.StatusOK {
		t.Fatalf("set: %d %v", code, body)
	}
	second := c.recording(t, lesson, "Welcome.", "Look at this leaf.")
	_, body := c.w.Call(c.teacher, http.MethodGet, promptsURL(lesson), nil)
	if body["recording"] != float64(second) || len(promptsIn(body, "prompts")) != 0 {
		t.Errorf("a new recording starts with no questions: %v", body)
	}
	if earlier := promptsIn(body, "earlier"); len(earlier) != 1 || earlier[0]["prompt"] != "What happens next?" {
		t.Errorf("the earlier recording's are offered to be placed again: %v", earlier)
	}
	if code, body := c.set(c.teacher, lesson, first, ask(5, "pause", "Think", "")); code != http.StatusConflict || body["code"] != "newer_recording" {
		t.Errorf("a page left open on the old recording: %d %v", code, body)
	}
}

func TestAnAnsweredQuestionKeepsItsWordsAndItsAnswers(t *testing.T) {
	c := newClassroom(t)
	lesson, recording := c.recorded(t)
	_, body := c.set(c.teacher, lesson, recording, ask(120, "predict", "What happens next?", "It fades."))
	id := int64(promptsIn(body, "prompts")[0]["id"].(float64))
	c.exec(t, `INSERT INTO lesson_video_replies (prompt_id, user_id, reply) VALUES ($1, $2, 'It turns brown.')`, id, c.student)
	c.exec(t, `INSERT INTO lesson_video_replies (prompt_id, user_id, skipped) VALUES ($1, $2, true)`, id, c.classmate)

	_, body = c.w.Call(c.teacher, http.MethodGet, promptsURL(lesson), nil)
	p := promptsIn(body, "prompts")[0]
	if replies := promptsIn(p, "replies"); len(replies) != 1 || replies[0]["reply"] != "It turns brown." || replies[0]["learner"] != float64(c.student) || p["left"] != float64(1) {
		t.Errorf("the teacher reads the answers and how many left it: %v", p)
	}
	change := func(at int, prompt, note string) (int, map[string]any) {
		return c.set(c.teacher, lesson, recording, map[string]any{"id": id, "at": at, "kind": "predict", "prompt": prompt, "note": note})
	}
	if code, body := change(120, "What colour is it?", "It fades."); code != http.StatusConflict || body["code"] != "answered" {
		t.Errorf("new words under old answers: %d %v", code, body)
	}
	if code, body := change(121, "What happens next?", "It fades."); code != http.StatusConflict {
		t.Errorf("a new moment under old answers: %d %v", code, body)
	}
	if code, body := change(120, "What happens next?", "It fades as the starch goes."); code != http.StatusOK {
		t.Errorf("the note may be put right: %d %v", code, body)
	}
	if code, body := c.set(c.teacher, lesson, recording); code != http.StatusOK || len(promptsIn(body, "prompts")) != 0 {
		t.Errorf("it may be taken off: %d %v", code, body)
	}
	var kept int
	if err := c.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM lesson_video_replies WHERE prompt_id = $1`, id).Scan(&kept); err != nil || kept != 2 {
		t.Errorf("what learners wrote is kept: %d %v", kept, err)
	}
	if code, _ := change(120, "What happens next?", "It fades."); code != http.StatusBadRequest {
		t.Errorf("one taken off can't be changed: %d", code)
	}
	if code, _ := c.w.Call(c.teacher, http.MethodDelete, recordingsURL+itoa(recording)+"/", nil); code != http.StatusConflict {
		t.Errorf("a recording whose questions were answered isn't deleted: %d", code)
	}
	if code, _ := c.w.Call(c.teacher, http.MethodDelete, lessonsURL+itoa(lesson)+"/", nil); code != http.StatusConflict {
		t.Errorf("nor is its lesson: %d", code)
	}
}
