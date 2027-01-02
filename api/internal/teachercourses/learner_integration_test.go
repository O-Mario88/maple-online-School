package teachercourses_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// clip is the start of an MP4 video, enough for Maple to know it as one.
var clip = append([]byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), make([]byte, 64)...)

const (
	learnerBase = "/api/v1/learner/teacher-courses/"
	exploreBase = "/api/v1/learner/catalogue/"
)

// studies puts a learner on their own in a class of a curriculum.
func (s world) studies(t *testing.T, learner int64, track, class string) {
	t.Helper()
	if _, err := s.Pool.Exec(t.Context(), `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, k.id, cl.id FROM curriculum_curriculumtrack k JOIN curriculum_educationlevel el ON el.track_id = k.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE k.code = $2 AND cl.name = $3`, learner, track, class); err != nil {
		t.Fatal(err)
	}
}

func (s world) learn(t *testing.T, who int64, method, path string, body any, want int) map[string]any {
	t.Helper()
	code, out := s.Call(who, method, learnerBase+path, body)
	if code != want {
		t.Fatalf("%s %s: want %d, got %d %v", method, path, want, code, out)
	}
	return out
}

// onExplore is the item that opens the course on a learner's Explore, or nil when it isn't there.
func (s world) onExplore(t *testing.T, learner, course int64) map[string]any {
	t.Helper()
	code, out := s.Call(learner, http.MethodGet, exploreBase, nil)
	if code != http.StatusOK {
		t.Fatalf("explore: %d %v", code, out)
	}
	for _, item := range list(t, out["results"]) {
		if item["teacher_course"] == float64(course) {
			return item
		}
	}
	return nil
}

// videoCourse is a course with a video lesson that has notes, chapters and a question, and a quiz after it.
func (s world) videoCourse(t *testing.T, settings map[string]any) (course, video, quiz int64) {
	t.Helper()
	c, l := s.firstLesson(t)
	setup := map[string]any{"title": "Fractions on video", "board": "Uganda Lower Secondary", "subject": "Mathematics", "description": "Fractions, step by step."}
	for k, v := range settings {
		setup[k] = v
	}
	made := s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("%d/", c), setup, http.StatusOK)
	module := id(t, list(t, made["modules"])[0])
	code, file := s.upload(t, s.teacher, c, "fractions.mp4", clip, map[string]string{"listed": "false"})
	if code != http.StatusCreated {
		t.Fatalf("the video: %d %v", code, file)
	}
	if code, out := s.upload(t, s.teacher, c, "Worksheet.pdf", worksheet, map[string]string{"lesson_id": fmt.Sprint(l)}); code != http.StatusCreated {
		t.Fatalf("the worksheet: %d %v", code, out)
	}
	s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("lessons/%d/", l), map[string]any{"title": "Halves and quarters", "notes": "A half is one of two equal parts.\n\nA quarter is one of four."}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), map[string]any{"blocks": []map[string]any{
		{"kind": "video", "title": "Halves", "seconds": 100, "file_id": id(t, file), "marks": []map[string]any{{"at": 0, "label": "Start", "kind": "intro"}}},
	}}, http.StatusOK)
	question := map[string]any{"questions": []map[string]any{{"question": "Which is a half?", "answer": "2/4", "options": []string{"1/3", "2/4"}}}}
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/questions/", l), question, http.StatusOK)
	q := id(t, s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("modules/%d/lessons/", module), map[string]any{"title": "Try it", "kind": "quiz"}, http.StatusCreated))
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/questions/", q), question, http.StatusOK)
	return c, l, q
}

// approve publishes the course and passes its quality check.
func (s world) approve(t *testing.T, course int64) {
	t.Helper()
	s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/publish/", course), nil, http.StatusOK)
	ref, _ := s.reviewCase(t, course)
	s.decide(t, ref, "resolve", "")
}

func TestALearnerFindsOpensAndFinishesAPublishedCourse(t *testing.T) {
	s := setup(t)
	s.studies(t, s.learner, "UG_CBC", "S1")
	c, video, quiz := s.videoCourse(t, nil)
	course, lesson := fmt.Sprintf("%d/", c), fmt.Sprintf("lessons/%d/", video)

	// Nobody but its teacher opens it before Maple approves it.
	s.learn(t, s.learner, http.MethodGet, course, nil, http.StatusNotFound)
	s.learn(t, s.other, http.MethodGet, course, nil, http.StatusNotFound)
	if preview := s.learn(t, s.teacher, http.MethodGet, lesson, nil, http.StatusOK); preview["preview"] != true {
		t.Fatalf("the teacher's preview: %v", preview)
	}
	s.learn(t, s.teacher, http.MethodPut, lesson+"opened/", nil, http.StatusForbidden)
	s.approve(t, c)

	if item := s.onExplore(t, s.learner, c); item == nil || item["progress"] != 0.0 {
		t.Fatalf("the course on Explore: %v", item)
	}
	got := s.learn(t, s.learner, http.MethodGet, course, nil, http.StatusOK)
	module := list(t, got["modules"])[0]
	rows := list(t, module["lessons"])
	if got["title"] != "Fractions on video" || len(rows) != 2 || rows[0]["title"] != "Halves and quarters" || rows[0]["seconds"] != 100.0 || rows[0]["done"] != false || rows[1]["kind"] != "practice" {
		t.Fatalf("the course: %v", got)
	}
	files := list(t, module["resources"])
	if len(files) != 1 || files[0]["title"] != "Worksheet.pdf" {
		t.Fatalf("what there is to read: %v", files)
	}
	if code, body := s.fetch(t, files[0]["url"].(string)); code != http.StatusOK || body != string(worksheet) {
		t.Fatalf("the worksheet opens: %d", code)
	}

	page := s.learn(t, s.learner, http.MethodGet, lesson, nil, http.StatusOK)
	recording, _ := page["recording"].(map[string]any)
	if code, body := s.fetch(t, recording["url"].(string)); code != http.StatusOK || body != string(clip) {
		t.Fatalf("the video plays: %d", code)
	}
	part := httptest.NewRequest(http.MethodGet, recording["url"].(string), nil)
	part.Header.Set("Range", "bytes=4-7")
	if code, body := s.Raw(0, part); code != http.StatusPartialContent || body != "ftyp" {
		t.Fatalf("part of the video, as an iPhone asks for it: %d %q", code, body)
	}
	if notes, _ := page["notes"].([]any); len(notes) != 2 || len(list(t, page["chapters"])) != 1 || page["next"].(map[string]any)["id"] != float64(quiz) {
		t.Fatalf("the lesson: %v", page)
	}
	if in := page["in_course"].(map[string]any); in["title"] != "Fractions on video" || in["n"] != 1.0 || in["of"] != 2.0 || in["previous"] != nil || in["next"].(map[string]any)["id"] != float64(quiz) {
		t.Fatalf("its place in the course: %v", in)
	}
	check := list(t, page["checks"])[0]
	if _, told := check["answer"]; told || check["result"] != nil {
		t.Fatalf("a question never carries its answer: %v", check)
	}

	// Half of the video leaves the lesson started; four fifths finishes it, and going back doesn't undo that.
	s.learn(t, s.learner, http.MethodPut, lesson+"progress/", map[string]any{"seconds": -1}, http.StatusBadRequest)
	for _, step := range []struct {
		seconds int
		done    bool
	}{{50, false}, {80, true}, {10, true}} {
		s.learn(t, s.learner, http.MethodPut, lesson+"progress/", map[string]any{"seconds": step.seconds, "finished": false}, http.StatusNoContent)
		row := list(t, list(t, s.learn(t, s.learner, http.MethodGet, course, nil, http.StatusOK)["modules"])[0]["lessons"])[0]
		if row["done"] != step.done || row["started"] == step.done {
			t.Fatalf("after %d seconds: %v", step.seconds, row)
		}
	}
	if place := s.learn(t, s.learner, http.MethodGet, lesson, nil, http.StatusOK)["place"].(map[string]any); place["seconds"] != 10.0 {
		t.Fatalf("the place is where they left it: %v", place)
	}
	// A place another device reached earlier and sent late doesn't take its place.
	s.learn(t, s.learner, http.MethodPut, lesson+"progress/", map[string]any{"seconds": 60, "finished": false, "held_ms": 30_000}, http.StatusNoContent)
	if place := s.learn(t, s.learner, http.MethodGet, lesson, nil, http.StatusOK)["place"].(map[string]any); place["seconds"] != 10.0 {
		t.Fatalf("a late place replaced a newer one: %v", place)
	}
	s.learn(t, s.learner, http.MethodPut, lesson+"progress/", map[string]any{"seconds": 60, "finished": false, "held_ms": -1}, http.StatusBadRequest)
	if item := s.onExplore(t, s.learner, c); item["progress"] != 0.5 {
		t.Fatalf("half of the course: %v", item)
	}

	// The quiz is done only once it is passed; a wrong pick doesn't give the answer away.
	try := fmt.Sprintf("lessons/%d/", quiz)
	question := id(t, list(t, s.learn(t, s.learner, http.MethodGet, try, nil, http.StatusOK)["checks"])[0])
	s.learn(t, s.learner, http.MethodPost, lesson+"check/", map[string]any{"question": question, "choice": 1}, http.StatusNotFound)
	s.learn(t, s.learner, http.MethodPost, try+"check/", map[string]any{"question": question, "choice": 2}, http.StatusBadRequest)
	wrong := s.learn(t, s.learner, http.MethodPost, try+"check/", map[string]any{"question": question, "choice": 0}, http.StatusOK)
	if wrong["correct"] != false || strings.Contains(fmt.Sprint(wrong["note"]), "2/4") {
		t.Fatalf("a wrong pick: %v", wrong)
	}
	if item := s.onExplore(t, s.learner, c); item["progress"] != 0.5 {
		t.Fatalf("not passed yet: %v", item)
	}
	if right := s.learn(t, s.learner, http.MethodPost, try+"check/", map[string]any{"question": question, "choice": 1}, http.StatusOK); right["correct"] != true {
		t.Fatalf("the right pick: %v", right)
	}
	if item := s.onExplore(t, s.learner, c); item["progress"] != 1.0 {
		t.Fatalf("the whole course: %v", item)
	}
}

func TestAPublishedCourseIsOnlyForTheLearnersItIsOpenTo(t *testing.T) {
	s := setup(t)
	s.studies(t, s.learner, "UG_CBC", "S1")
	kenyan := s.Person("student", "", 0)
	s.studies(t, kenyan, "KE_KICD_CBE", "Grade 7")
	school := s.School("Course school")
	pupil := s.Person("student", "student", school)
	s.studies(t, pupil, "UG_CBC", "S1")
	s.Enrol(s.Class(school, s.teacher), pupil)

	open, _, _ := s.videoCourse(t, nil)
	s.approve(t, open)
	s.learn(t, kenyan, http.MethodGet, fmt.Sprintf("%d/", open), nil, http.StatusNotFound)
	if item := s.onExplore(t, kenyan, open); item != nil {
		t.Errorf("another curriculum's learner finds it: %v", item)
	}

	mine, lesson, _ := s.videoCourse(t, map[string]any{"enrol": "my_classes"})
	s.approve(t, mine)
	s.learn(t, s.learner, http.MethodGet, fmt.Sprintf("%d/", mine), nil, http.StatusNotFound)
	s.learn(t, s.learner, http.MethodPut, fmt.Sprintf("lessons/%d/opened/", lesson), nil, http.StatusNotFound)
	if item := s.onExplore(t, s.learner, mine); item != nil {
		t.Errorf("a learner outside the classes finds it: %v", item)
	}
	s.learn(t, pupil, http.MethodGet, fmt.Sprintf("%d/", mine), nil, http.StatusOK)
	if s.onExplore(t, pupil, mine) == nil {
		t.Error("a learner in the teacher's class doesn't find it on Explore")
	}

	invited, _, _ := s.videoCourse(t, map[string]any{"enrol": "invite"})
	s.approve(t, invited)
	s.learn(t, s.learner, http.MethodGet, fmt.Sprintf("%d/", invited), nil, http.StatusForbidden)

	priced, _, _ := s.videoCourse(t, map[string]any{"price_kind": "once", "price_ugx": 45000})
	s.approve(t, priced)
	if out := s.learn(t, s.learner, http.MethodGet, fmt.Sprintf("%d/", priced), nil, http.StatusPaymentRequired); !strings.Contains(fmt.Sprint(out), "45,000") {
		t.Errorf("a priced course says what it costs: %v", out)
	}
}

// Learners keep a published course, in the words Maple approved, while its teacher's new ones are checked; one sent back
// for a fix stays open to them too (acceptance audit A54).
func TestLearnersKeepTheApprovedWordsWhileNewOnesAreChecked(t *testing.T) {
	s := setup(t)
	s.studies(t, s.learner, "UG_CBC", "S1")
	c, _, _ := s.videoCourse(t, nil)
	s.approve(t, c)
	path, course := fmt.Sprintf("%d/", c), fmt.Sprintf("%d/", c)
	title := func(who int64) any { return s.learn(t, who, http.MethodGet, course, nil, http.StatusOK)["title"] }

	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "Buy my book"}, http.StatusOK)
	if got := title(s.learner); got != "Fractions on video" {
		t.Errorf("saved and not checked: the learner reads %v", got)
	}
	if got := title(s.teacher); got != "Buy my book" {
		t.Errorf("the teacher previews %v", got)
	}
	s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if got := title(s.learner); got != "Fractions on video" {
		t.Errorf("while it is checked: %v", got)
	}
	if s.onExplore(t, s.learner, c) == nil {
		t.Error("the course left Explore while its new title was checked")
	}
	ref, _ := s.reviewCase(t, c)
	s.decide(t, ref, "fix", "Say what the course teaches.")
	if back := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK); back["status"] != "published" || back["review_note"] != "Say what the course teaches." {
		t.Errorf("sent back for a fix: %v %v", back["status"], back["review_note"])
	}
	if got := title(s.learner); got != "Fractions on video" {
		t.Errorf("after the fix was asked for: %v", got)
	}
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "Fractions and decimals"}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	ref, _ = s.reviewCase(t, c)
	s.decide(t, ref, "resolve", "")
	if got := title(s.learner); got != "Fractions and decimals" {
		t.Errorf("once approved: %v", got)
	}
}

// A course's lessons are what a learner's plan opens: the server holds them back, and never from their teacher (audit A62).
func TestACourseLessonNeedsAPlanOnceTheFreeOnesAreUsed(t *testing.T) {
	s := setup(t)
	s.studies(t, s.learner, "UG_CBC", "S1")
	c, video, quiz := s.videoCourse(t, nil)
	s.approve(t, c)
	for _, q := range []string{
		`UPDATE accounts_user SET date_joined = now() - interval '3 months' WHERE id = $1`,
		`INSERT INTO access_free_opens (user_id, month, kind, item) SELECT $1, date_trunc('month', now() AT TIME ZONE 'Africa/Kampala')::date, 'lesson', 'other-' || n FROM generate_series(1, 5) n`,
	} {
		if _, err := s.Pool.Exec(t.Context(), q, s.learner); err != nil {
			t.Fatal(err)
		}
	}
	lesson := fmt.Sprintf("lessons/%d/", video)
	if out := s.learn(t, s.learner, http.MethodGet, lesson, nil, http.StatusPaymentRequired); out["code"] != "plan_needed" {
		t.Errorf("the refusal: %v", out)
	}
	s.learn(t, s.learner, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK)
	s.learn(t, s.learner, http.MethodGet, fmt.Sprintf("lessons/%d/", quiz), nil, http.StatusOK)
	s.learn(t, s.teacher, http.MethodGet, lesson, nil, http.StatusOK)
}
