package netfeed

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// classQuestion: the teacher asks their P5 class, which has three learners, with two key concepts.
func (x *world) classQuestion() (id int64, second, third int64) {
	second, third = x.Person("student", "", 0), x.Person("student", "", 0)
	x.Enrol(x.classP5, second)
	x.Enrol(x.classP5, third)
	code, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "class", "class": x.classP5, "subject": "Science",
		"title": "Why do plants need sunlight to grow?", "body": "Write a short explanation in 3–5 sentences.", "answers_visible": "teacher_only",
		"due_at": time.Now().Add(6 * time.Hour), "key_concepts": []string{"Photosynthesis", "Chlorophyll"}})
	if code != http.StatusCreated {
		x.t.Fatalf("the teacher asks their class: %d %v", code, q)
	}
	return testkit.ID(q), second, third
}

func (x *world) answerAs(learner, post int64, body string) int64 {
	code, a := x.Call(learner, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/answers/", post), map[string]any{"body": body})
	if code != http.StatusCreated {
		x.t.Fatalf("a learner answers: %d %v", code, a)
	}
	return testkit.ID(a)
}

func (x *world) review(user, post int64) (int, map[string]any) {
	return x.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/review/", post), nil)
}

func num(m map[string]any, key string) float64 {
	v, _ := m[key].(float64)
	return v
}

func TestTheTeachersReviewCountsTheClassAndTheConceptsAnswersMention(t *testing.T) {
	x := newWorld(t)
	q, second, _ := x.classQuestion()
	first := x.answerAs(x.learner, q, "Photosynthesis needs light.")
	x.answerAs(second, q, "The leaves use chlorophyll for photosynthesis.")
	if code, _ := x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/answers/%d/feedback/", first), map[string]any{"feedback": "Good start."}); code != http.StatusOK {
		t.Fatalf("feedback: %d", code)
	}

	code, r := x.review(x.teacher, q)
	if code != http.StatusOK {
		t.Fatalf("the asking teacher opens the review: %d %v", code, r)
	}
	p := r["progress"].(map[string]any)
	if num(p, "audience") != 3 || num(p, "answered") != 2 || num(p, "reviewed") != 1 || num(p, "needs_feedback") != 1 || num(p, "not_answered") != 1 {
		t.Errorf("progress counts the class's three learners: %v", p)
	}
	ins := r["insights"].([]any)
	if len(ins) != 2 || ins[0].(map[string]any)["concept"] != "Photosynthesis" || num(ins[0].(map[string]any), "count") != 2 || num(ins[1].(map[string]any), "count") != 1 {
		t.Errorf("each key concept counts the answers that mention it: %v", ins)
	}
	question := r["question"].(map[string]any)
	if question["status"] != "open" {
		t.Errorf("the question is open: %v", question)
	}
	if answers := r["answers"].([]any); len(answers) != 2 {
		t.Errorf("the review lists both answers: %v", answers)
	}

	if code, _ := x.review(x.learner, q); code != http.StatusForbidden {
		t.Errorf("a learner can't open the teacher's review: %d", code)
	}
	// Another teacher at the school can't see a class's question at all, so it isn't there for them.
	if code, _ := x.review(x.leader, q); code != http.StatusNotFound {
		t.Errorf("another teacher can't open it either: %d", code)
	}
}

func TestRemindingNudgesOnlyTheLearnersWhoHaventAnsweredOnceAnHour(t *testing.T) {
	x := newWorld(t)
	q, _, third := x.classQuestion()
	x.answerAs(x.learner, q, "Photosynthesis needs light.")
	path := fmt.Sprintf("/api/v1/network/posts/%d/remind/", q)

	code, r := x.Call(x.teacher, http.MethodPost, path, nil)
	if code != http.StatusOK || num(r, "reminded") != 2 {
		t.Fatalf("the teacher reminds the two who haven't answered: %d %v", code, r)
	}
	notes := func(user int64) int64 {
		return scalar(t, x.World, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'network_reminder'`, user)
	}
	if notes(third) != 1 || notes(x.learner) != 0 {
		t.Errorf("only learners without an answer are reminded: %d %d", notes(third), notes(x.learner))
	}
	if code, again := x.Call(x.teacher, http.MethodPost, path, nil); code != http.StatusTooManyRequests {
		t.Errorf("a second reminder within the hour is refused: %d %v", code, again)
	}
	if code, _ := x.Call(x.learner, http.MethodPost, path, nil); code != http.StatusForbidden {
		t.Errorf("a learner can't send reminders: %d", code)
	}
}

func TestHelpfulIsItsOwnMarkAndAClosedQuestionTakesNoMoreAnswers(t *testing.T) {
	x := newWorld(t)
	q, second, _ := x.classQuestion()
	a := x.answerAs(x.learner, q, "Photosynthesis needs light.")
	x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/answers/%d/feedback/", a), map[string]any{"feedback": "Name the gas too."})
	if code, _ := x.Call(x.teacher, http.MethodPut, fmt.Sprintf("/api/v1/network/answers/%d/helpful/", a), map[string]any{"helpful": true}); code != http.StatusOK {
		t.Fatalf("mark helpful: %d", code)
	}
	var feedback string
	var helpful bool
	if err := x.Pool.QueryRow(context.Background(), `SELECT feedback, helpful FROM net_answers WHERE id = $1`, a).Scan(&feedback, &helpful); err != nil {
		t.Fatal(err)
	}
	if feedback != "Name the gas too." || !helpful {
		t.Errorf("marking helpful keeps the feedback: %q %v", feedback, helpful)
	}

	edit := fmt.Sprintf("/api/v1/network/posts/%d/question/", q)
	code, r := x.Call(x.teacher, http.MethodPatch, edit, map[string]any{"title": "Why do plants need light?", "status": "closed", "key_concepts": []string{"Light energy"}})
	if code != http.StatusOK {
		t.Fatalf("the teacher edits and closes the question: %d %v", code, r)
	}
	_, rv := x.review(x.teacher, q)
	question := rv["question"].(map[string]any)
	if question["title"] != "Why do plants need light?" || question["status"] != "closed" || len(rv["insights"].([]any)) != 1 {
		t.Errorf("the review shows the edit: %v %v", question, rv["insights"])
	}
	if code, _ := x.Call(second, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/answers/", q), map[string]any{"body": "Too late."}); code != http.StatusConflict {
		t.Errorf("a closed question takes no more answers: %d", code)
	}
	if code, _ := x.Call(x.leader, http.MethodPatch, edit, map[string]any{"status": "open"}); code != http.StatusNotFound {
		t.Errorf("only the asking teacher edits it: %d", code)
	}
}

func TestAFeedbackDraftWaitsForTheTeacherAndGoesWhenTheFeedbackIsSent(t *testing.T) {
	x := newWorld(t)
	q, _, _ := x.classQuestion()
	a := x.answerAs(x.learner, q, "Photosynthesis needs light.")
	draft := fmt.Sprintf("/api/v1/network/answers/%d/draft/", a)
	if code, _ := x.Call(x.teacher, http.MethodPut, draft, map[string]any{"draft": "Good explanation. What role does chlorophyll play?"}); code != http.StatusOK {
		t.Fatalf("the teacher's draft is saved: %d", code)
	}
	if code, _ := x.Call(x.learner, http.MethodPut, draft, map[string]any{"draft": "Mine"}); code != http.StatusForbidden {
		t.Errorf("only the asking teacher drafts feedback: %d", code)
	}
	draftOf := func() string {
		_, rv := x.review(x.teacher, q)
		return rv["answers"].([]any)[0].(map[string]any)["feedback_draft"].(string)
	}
	if got := draftOf(); got != "Good explanation. What role does chlorophyll play?" {
		t.Errorf("the review brings the draft back: %q", got)
	}
	x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/answers/%d/feedback/", a), map[string]any{"feedback": "Good explanation."})
	if got := draftOf(); got != "" {
		t.Errorf("sending the feedback clears the draft: %q", got)
	}
}

func TestAQuestionToAllOfMapleCountsTheTeachersOwnLearnersAtThatLevel(t *testing.T) {
	x := newWorld(t)
	code, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science",
		"title": "Why do plants need sunlight to grow?", "body": "Explain in 3–5 sentences.", "answers_visible": "teacher_only"})
	if code != http.StatusCreated {
		t.Fatalf("the teacher asks all of Maple's P5: %d %v", code, q)
	}
	id := testkit.ID(q)
	x.answerAs(x.far, id, "Light gives the plant energy.")
	_, r := x.review(x.teacher, id)
	p := r["progress"].(map[string]any)
	// Their own P5 learner hasn't answered; the far learner, who isn't theirs, has.
	if num(p, "audience") != 2 || num(p, "answered") != 1 || num(p, "not_answered") != 1 {
		t.Errorf("progress counts the teacher's own P5 learners and whoever answered: %v", p)
	}
	if code, out := x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/remind/", id), nil); code != http.StatusOK || num(out, "reminded") != 1 {
		t.Errorf("only their own learner who hasn't answered is reminded: %d %v", code, out)
	}
}

// upload stores a file of the given type as the person's own, as the media upload would.
func upload(t *testing.T, x *world, owner int64, contentType string) string {
	t.Helper()
	var media string
	err := x.Pool.QueryRow(context.Background(), `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, 1, 'x', 'test/' || gen_random_uuid()) RETURNING id::text`, owner, contentType).Scan(&media)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM net_feedback_files WHERE media_id = $1::uuid`, media)
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id = $1::uuid`, media)
	})
	return media
}

func TestFeedbackCarriesAVoiceNoteAndFilesOnlyTheLearnerAndTeacherSee(t *testing.T) {
	x := newWorld(t)
	q, _, _ := x.classQuestion()
	a := x.answerAs(x.learner, q, "Photosynthesis needs light.")
	voice := upload(t, x, x.teacher, "audio/mp4")
	sheet := upload(t, x, x.teacher, "application/pdf")
	url := fmt.Sprintf("/api/v1/network/answers/%d/feedback/", a)
	send := func(attachments ...map[string]any) int {
		code, _ := x.Call(x.teacher, http.MethodPost, url, map[string]any{"feedback": "", "attachments": attachments})
		return code
	}
	if code := send(map[string]any{"media": voice, "kind": "voice", "duration_ms": 12000},
		map[string]any{"media": sheet, "kind": "file", "name": "Photosynthesis notes.pdf"}); code != http.StatusOK {
		t.Fatalf("a voice note and a PDF go with the feedback: %d", code)
	}
	_, rv := x.review(x.teacher, q)
	got := rv["answers"].([]any)[0].(map[string]any)
	files := got["feedback_files"].([]any)
	if len(files) != 2 {
		t.Fatalf("the review lists both: %v", got)
	}
	first := files[0].(map[string]any)
	if first["kind"] != "voice" || num(first, "duration_ms") != 12000 || first["url"] == "" {
		t.Errorf("the voice note comes first, with its length and a link: %v", first)
	}
	if files[1].(map[string]any)["name"] != "Photosynthesis notes.pdf" {
		t.Errorf("the file keeps its name: %v", files[1])
	}
	if num(rv["progress"].(map[string]any), "reviewed") != 1 {
		t.Errorf("a voice note alone counts as feedback: %v", rv["progress"])
	}
	_, mine := x.Call(x.learner, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/answers/", q), nil)
	if own := mine["results"].([]any)[0].(map[string]any); len(own["feedback_files"].([]any)) != 2 {
		t.Errorf("the learner hears and opens their own feedback: %v", own)
	}

	theirs := upload(t, x, x.learner, "audio/mp4")
	if code := send(map[string]any{"media": theirs, "kind": "voice"}); code != http.StatusBadRequest {
		t.Errorf("only the teacher's own uploads go with their feedback: %d", code)
	}
	if code := send(map[string]any{"media": sheet, "kind": "voice"}); code != http.StatusBadRequest {
		t.Errorf("a voice note has to be audio: %d", code)
	}
	if code := send(map[string]any{"media": voice, "kind": "file", "name": "x"}); code != http.StatusBadRequest {
		t.Errorf("a file has to be a PDF or a picture: %d", code)
	}
	if code := send(map[string]any{"media": sheet, "kind": "file", "name": "Notes.pdf"}); code != http.StatusOK {
		t.Fatalf("sending again replaces the attachments: %d", code)
	}
	_, rv = x.review(x.teacher, q)
	if files := rv["answers"].([]any)[0].(map[string]any)["feedback_files"].([]any); len(files) != 1 {
		t.Errorf("the feedback keeps only what was sent last: %v", files)
	}
}

// noticesOf counts a person's notices of one kind and title that open their learning space.
func (x *world) noticesOf(user int64, kind, title string) int64 {
	var n int64
	if err := x.Pool.QueryRow(context.Background(), `SELECT count(*) FROM inbox_notifications
		WHERE user_id = $1 AND kind = $2 AND title = $3 AND link = '/network/learning'`, user, kind, title).Scan(&n); err != nil {
		x.t.Fatal(err)
	}
	return n
}

// Audit D-27: the class is told of a new question, and a learner of the feedback on their answer.
func TestTheClassIsToldOfAQuestionAndALearnerOfFeedback(t *testing.T) {
	x := newWorld(t)
	q, second, third := x.classQuestion()
	asked := "New question: Why do plants need sunlight to grow?"
	for name, id := range map[string]int64{"the learner": x.learner, "the second learner": second, "the third learner": third} {
		if n := x.noticesOf(id, "network_question", asked); n != 1 {
			t.Errorf("%s has %d notices of the question, want 1", name, n)
		}
	}
	if n := x.noticesOf(x.teacher, "network_question", asked); n != 0 {
		t.Errorf("the asking teacher was told of their own question: %d", n)
	}

	a := x.answerAs(x.learner, q, "Plants make food with light.")
	if code, _ := x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/answers/%d/feedback/", a), map[string]any{"feedback": "Name the gas too."}); code != http.StatusOK {
		t.Fatalf("feedback: %d", code)
	}
	fed := "Feedback on your answer: Why do plants need sunlight to grow?"
	if n := x.noticesOf(x.learner, "network_feedback", fed); n != 1 {
		t.Errorf("the learner has %d notices of the feedback, want 1", n)
	}
	if n := x.noticesOf(second, "network_feedback", fed); n != 0 {
		t.Errorf("another learner was told of someone else's feedback: %d", n)
	}
}

// Audit D-28: feedback with no words, voice note or file says nothing, so it is refused and the answer still waits.
func TestEmptyFeedbackIsRefused(t *testing.T) {
	x := newWorld(t)
	q, _, _ := x.classQuestion()
	a := x.answerAs(x.learner, q, "Plants make food with light.")
	url := fmt.Sprintf("/api/v1/network/answers/%d/feedback/", a)
	for _, body := range []map[string]any{{"feedback": ""}, {"feedback": "   ", "helpful": true}} {
		if code, out := x.Call(x.teacher, http.MethodPost, url, body); code != http.StatusBadRequest {
			t.Errorf("feedback %v = %d %v, want 400", body, code, out)
		}
	}
	_, r := x.review(x.teacher, q)
	if p := r["progress"].(map[string]any); num(p, "reviewed") != 0 || num(p, "needs_feedback") != 1 {
		t.Errorf("the answer still needs feedback: %v", p)
	}
}
