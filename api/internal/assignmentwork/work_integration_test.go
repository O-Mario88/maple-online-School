package assignmentwork

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// room is a teacher, their class and a learner in it, with one piece of work set.
type room struct {
	*testkit.World
	teacher, learner, outsider, assessment int64
	path                                   string
}

func newRoom(t *testing.T, config string) room {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Garden School")
	rm := room{World: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school), outsider: w.Person("student", "", 0)}
	class := w.Class(school, rm.teacher)
	w.Enrol(class, rm.learner)
	rm.assessment = rm.id(`INSERT INTO assessments_assessment (title, type, source, instructions, max_score, is_published, created_by_id, created_at, due_at, builder_config)
		VALUES ('School garden', 'assignment', 'teacher', 'A garden has 40 m of fencing.', 20, true, $1, now(), now() + interval '1 day', $2) RETURNING id`, rm.teacher, config)
	rm.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, rm.assessment, class)
	rm.path = fmt.Sprintf("%s%d", pathAssignments, rm.assessment)
	return rm
}

func (r room) run(q string, args ...any) {
	r.T.Helper()
	if _, err := r.Pool.Exec(r.T.Context(), q, args...); err != nil {
		r.T.Fatal(err)
	}
}

func (r room) id(q string, args ...any) int64 {
	r.T.Helper()
	var id int64
	if err := r.Pool.QueryRow(r.T.Context(), q, args...).Scan(&id); err != nil {
		r.T.Fatal(err)
	}
	return id
}

func (r room) work() map[string]any {
	r.T.Helper()
	code, body := r.Call(r.learner, http.MethodGet, r.path+"/work/", nil)
	if code != http.StatusOK {
		r.T.Fatalf("open the work = %d %v", code, body)
	}
	return body
}

// send uploads a file the way the app does.
func (r room) send(user int64, kind, name, seconds string, data []byte) (int, string) {
	r.T.Helper()
	var b bytes.Buffer
	form := multipart.NewWriter(&b)
	_ = form.WriteField("kind", kind)
	_ = form.WriteField("duration_secs", seconds)
	part, err := form.CreateFormFile("file", name)
	if err != nil {
		r.T.Fatal(err)
	}
	_, _ = part.Write(data)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, r.path+"/uploads/", &b)
	req.Header.Set("Content-Type", form.FormDataContentType())
	return r.Raw(user, req)
}

func (r room) open(user int64, path string) *httptest.ResponseRecorder {
	r.T.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	pair, err := r.Tokens.IssuePair(user)
	if err != nil {
		r.T.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	rec := httptest.NewRecorder()
	r.Router.ServeHTTP(rec, req)
	return rec
}

func files(body map[string]any) map[string]map[string]any {
	out := map[string]map[string]any{}
	list, _ := body["files"].([]any)
	for _, f := range list {
		m := f.(map[string]any)
		out[m["key"].(string)] = m
	}
	return out
}

func TestWorkOpensOnlyForItsLearnersAndInventsNothing(t *testing.T) {
	r := newRoom(t, `{"format":"essay"}`)
	w := r.work()
	if w["title"] != "School garden" || w["status"] != "due" || w["editable"] != true || w["scenario"] != "A garden has 40 m of fencing." || w["kind"] != "Essay" {
		t.Errorf("work = %v", w)
	}
	if len(files(w)) != 0 || w["weight"] != "" || w["receipt_code"] != "" || w["competency"] != "" || w["due_at"] == nil {
		t.Errorf("a new piece of work claims something nobody set: %v", w)
	}
	for name, user := range map[string]int64{"another learner": r.outsider, "the teacher": r.teacher} {
		if code, _ := r.Call(user, http.MethodGet, r.path+"/work/", nil); code != http.StatusNotFound && code != http.StatusForbidden {
			t.Errorf("%s opened it: %d", name, code)
		}
	}
	if code, _ := r.Call(0, http.MethodGet, r.path+"/work/", nil); code != http.StatusUnauthorized {
		t.Errorf("signed out = %d", code)
	}
	// What the teacher changes shows the next time it is opened, and work they take back is gone.
	r.run(`UPDATE assessments_assessment SET title = 'The school garden', instructions = 'Use 60 m.' WHERE id = $1`, r.assessment)
	if w := r.work(); w["title"] != "The school garden" || w["scenario"] != "Use 60 m." {
		t.Errorf("after the teacher's change: %v", w["title"])
	}
}

func TestUnpublishedWorkIsNotFound(t *testing.T) {
	r := newRoom(t, `{}`)
	r.run(`UPDATE assessments_assessment SET is_published = false WHERE id = $1`, r.assessment)
	if code, _ := r.Call(r.learner, http.MethodGet, r.path+"/work/", nil); code != http.StatusNotFound {
		t.Errorf("unpublished work = %d", code)
	}
}

func TestADraftIsKeptAsTyped(t *testing.T) {
	r := newRoom(t, `{}`)
	draft := map[string]any{"solution": "# Garden\nLet $x$ be the length", "final_answer": "10 m", "code": "print(1)", "code_language": "Python 3", "checklist": map[string]bool{"work": true, "made-up": true}}
	if code, body := r.Call(r.learner, http.MethodPut, r.path+"/work/", draft); code != http.StatusOK || body["status"] != "draft" || body["saved_at"] == nil {
		t.Fatalf("save = %d %v", code, body)
	}
	w := r.work()
	if w["solution"] != draft["solution"] || w["final_answer"] != "10 m" || w["code"] != "print(1)" || w["status"] != "draft" || w["attempts_used"] != 0.0 {
		t.Errorf("kept = %v", w)
	}
	for _, c := range w["checklist"].([]any) {
		if item := c.(map[string]any); item["key"] == "made-up" || (item["key"] == "work" && item["done"] != true) {
			t.Errorf("checklist item = %v", item)
		}
	}
	// Nothing reaches the teacher until it is handed in.
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1`, r.assessment); n != 0 {
		t.Errorf("%d submissions from a draft", n)
	}
	// Clearing the page clears it.
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "", "final_answer": ""}); code != http.StatusOK {
		t.Fatalf("clear = %d", code)
	}
	if w := r.work(); w["solution"] != "" || w["final_answer"] != "" || w["code"] != "print(1)" {
		t.Errorf("after clearing: %v / %v", w["solution"], w["code"])
	}
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": strings.Repeat("a", maxSolution+1)}); code != http.StatusBadRequest {
		t.Errorf("too long = %d", code)
	}
}

func TestHandingInNeedsWorkAndTheVivaTheTeacherAskedFor(t *testing.T) {
	r := newRoom(t, `{"require_viva":true}`)
	code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "# Solution\n## 1. Model"})
	if code != http.StatusConflict || fmt.Sprint(body["missing"]) != "[work viva]" {
		t.Fatalf("headings alone = %d %v", code, body)
	}
	code, body = r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "The answer is 10 m."})
	if code != http.StatusConflict || fmt.Sprint(body["missing"]) != "[viva]" {
		t.Fatalf("no viva = %d %v", code, body)
	}
	if code, body := r.send(r.learner, "voice", "viva.webm", "42", []byte("\x1A\x45\xDF\xA3\x93\x42\x82\x88webm")); code != http.StatusCreated {
		t.Fatalf("viva = %d %s", code, body)
	}
	for _, c := range r.work()["checklist"].([]any) {
		if item := c.(map[string]any); item["key"] == "viva" && item["done"] != true {
			t.Error("a recorded viva isn't ticked")
		}
	}
	code, body = r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "The answer is 10 m."})
	if code != http.StatusCreated || body["status"] != "submitted" || body["attempts_used"] != 1.0 || body["receipt_code"] == "" || body["submitted_at"] == nil {
		t.Fatalf("hand in = %d %v", code, body)
	}
}

// Work set as a viva is answered by speaking: the recording is all of it.
func TestASpokenAssignmentNeedsOnlyItsRecording(t *testing.T) {
	r := newRoom(t, `{"format":"viva","require_viva":true}`)
	code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{})
	if code != http.StatusConflict || fmt.Sprint(body["missing"]) != "[viva]" {
		t.Fatalf("nothing recorded = %d %v", code, body)
	}
	steps := []string{}
	for _, c := range r.work()["checklist"].([]any) {
		steps = append(steps, c.(map[string]any)["key"].(string))
	}
	if viva := r.work()["viva"].(map[string]any); viva["alone"] != true || fmt.Sprint(steps) != "[read viva]" {
		t.Errorf("viva = %v, steps = %v, want no written solution asked for", viva, steps)
	}
	if code, body := r.send(r.learner, "voice", "viva.webm", "42", []byte("\x1A\x45\xDF\xA3\x93\x42\x82\x88webm")); code != http.StatusCreated {
		t.Fatalf("viva = %d %s", code, body)
	}
	if code, body = r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{}); code != http.StatusCreated || body["status"] != "submitted" {
		t.Fatalf("hand in = %d %v", code, body)
	}
}

func TestWhatIsHandedInReachesTheTeacherAsItWas(t *testing.T) {
	r := newRoom(t, `{"allow_resubmit":true}`)
	if code, body := r.send(r.learner, "scan", "page.jpg", "", jpegOf(t, picture(60, 90))); code != http.StatusCreated {
		t.Fatalf("scan = %d %s", code, body)
	}
	// The answer to the first was lost on the way, so the page is sent again: it is still one page.
	if code, body := r.send(r.learner, "scan", "page.jpg", "", jpegOf(t, picture(60, 90))); code != http.StatusCreated {
		t.Fatalf("send the page again = %d %s", code, body)
	}
	if n := len(files(r.work())); n != 1 {
		t.Fatalf("the same page sent twice is %d files", n)
	}
	if code, body := r.send(r.learner, "file", "data.csv", "", []byte("x,y\n1,2")); code != http.StatusCreated {
		t.Fatalf("file = %d %s", code, body)
	}
	sent := map[string]any{"solution": "Area is **100** m^{2}", "final_answer": "10 m"}
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", sent); code != http.StatusCreated {
		t.Fatalf("hand in = %d %v", code, body)
	}
	// Pressing Submit twice is one hand-in.
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", sent); code != http.StatusOK || body["attempts_used"] != 1.0 {
		t.Errorf("again, unchanged = %d %v", code, body)
	}
	if n := r.id(`SELECT count(*) FROM learner_work_drafts WHERE student_id = $1`, r.learner); n != 0 {
		t.Error("the draft is still there")
	}
	// The teacher who set the work is told it is in, once however often Submit is pressed (audit D-25).
	handedIn := func() int64 {
		return r.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'submission'
			AND title LIKE 'Handed in: %' AND link = '/teach/grading/' || $2::bigint`, r.teacher, r.assessment)
	}
	if n := handedIn(); n != 1 {
		t.Errorf("the teacher has %d hand-in notices, want 1", n)
	}
	sub := r.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2 AND status = 'submitted' AND answers_data->>'text' LIKE 'Area is 100 m²%'`, r.assessment, r.learner)

	w := r.work()
	have := files(w)
	if len(have) != 3 || have["solution"]["name"] != "Solution – School garden.docx" || have["scans"]["name"] != "Scanned pages (workings).pdf" || have["scans"]["pages"] != 1.0 {
		t.Fatalf("files = %v", have)
	}
	if added, ok := have["solution"]["added_at"]; !ok || added != nil {
		t.Errorf("the typed work says it was added at %v; want null", added)
	}
	for key, f := range have {
		if key == "solution" {
			continue
		}
		added, _ := f["added_at"].(string)
		if at, err := time.Parse(time.RFC3339, added); err != nil || time.Since(at) > time.Hour {
			t.Errorf("%s was added at %q; want just now", key, added)
		}
	}

	for key, want := range map[string]string{"solution": "wordprocessingml", "scans": "application/pdf"} {
		rec := r.open(r.learner, have[key]["path"].(string))
		if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Type"), want) || rec.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s = %d %v", key, rec.Code, rec.Header())
		}
	}

	// The learner changes the draft and takes the scan out; the teacher still sees what was handed in.
	var scan string
	for _, u := range w["uploads"].([]any) {
		if m := u.(map[string]any); m["kind"] == "scan" {
			scan = m["path"].(string)
		}
	}
	if code, _ := r.Call(r.learner, http.MethodDelete, scan, nil); code != http.StatusOK {
		t.Fatalf("take the scan out = %d", code)
	}
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "Something else"}); code != http.StatusOK {
		t.Fatalf("edit after handing in = %d", code)
	}
	if w := r.work(); w["status"] != "submitted" || files(w)["scans"] != nil {
		t.Errorf("after editing: %v", w["status"])
	}
	teacherFile := func(user int64, key string) *httptest.ResponseRecorder {
		return r.open(user, fmt.Sprintf("%s%d/files/%s", pathSubmissions, sub, key))
	}
	if rec := teacherFile(r.teacher, "scans"); rec.Code != http.StatusOK || !bytes.HasPrefix(rec.Body.Bytes(), []byte("%PDF")) {
		t.Errorf("the teacher's scans = %d", rec.Code)
	}
	if rec := teacherFile(r.teacher, "solution"); rec.Code != http.StatusOK {
		t.Errorf("the teacher's solution = %d", rec.Code)
	}
	for name, user := range map[string]int64{"another teacher": r.Person("teacher", "", 0), "another learner": r.outsider} {
		if rec := teacherFile(user, "scans"); rec.Code == http.StatusOK {
			t.Errorf("%s opened the learner's scans", name)
		}
	}

	// A second attempt, then no more.
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Something else"}); code != http.StatusCreated || body["attempts_used"] != 2.0 {
		t.Fatalf("second attempt = %d %v", code, body)
	}
	if n := handedIn(); n != 2 {
		t.Errorf("after a second attempt the teacher has %d hand-in notices, want 2", n)
	}
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1`, r.assessment); n != 1 {
		t.Errorf("%d papers for the teacher, want 1", n)
	}
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "A third"}); code != http.StatusConflict || body["code"] != "no_attempts" {
		t.Errorf("third attempt = %d %v", code, body)
	}
	if r.work()["editable"] != false {
		t.Error("work with no attempts left can still be edited")
	}
}

func TestMarkedAndLateWorkCannotBeHandedIn(t *testing.T) {
	r := newRoom(t, `{"allow_late":false,"allow_resubmit":true}`)
	r.run(`UPDATE assessments_assessment SET due_at = now() - interval '1 hour' WHERE id = $1`, r.assessment)
	if w := r.work(); w["closed"] != true {
		t.Error("work past its time isn't closed")
	}
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Late"}); code != http.StatusConflict || body["code"] != "closed" {
		t.Errorf("late = %d %v", code, body)
	}
	r.run(`UPDATE assessments_assessment SET due_at = NULL WHERE id = $1`, r.assessment)
	if code, _ := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "On time"}); code != http.StatusCreated {
		t.Fatalf("hand in = %d", code)
	}
	r.run(`UPDATE assessments_submission SET status = 'graded' WHERE assessment_id = $1`, r.assessment)
	if w := r.work(); w["status"] != "graded" || w["editable"] != false {
		t.Errorf("marked work = %v", w["status"])
	}
	for name, call := range map[string]func() (int, map[string]any){
		"hand in": func() (int, map[string]any) {
			return r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Better"})
		},
		"save": func() (int, map[string]any) {
			return r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "Better"})
		},
	} {
		if code, body := call(); code != http.StatusConflict || body["code"] != "marked" {
			t.Errorf("%s marked work = %d %v", name, code, body)
		}
	}
	if code, _ := r.send(r.learner, "file", "a.txt", "", []byte("hello")); code != http.StatusConflict {
		t.Errorf("a file on marked work = %d", code)
	}
}

func TestUploadsAreCheckedAndPrivate(t *testing.T) {
	r := newRoom(t, `{}`)
	for _, tc := range []struct {
		kind, name string
		data       []byte
		want       int
	}{
		{"file", "page.html", []byte("<html><script>1</script>"), http.StatusUnsupportedMediaType},
		{"scan", "page.jpg", []byte("not a picture"), http.StatusUnsupportedMediaType},
		{"voice", "viva.webm", []byte("words"), http.StatusUnsupportedMediaType},
		{"film", "a.txt", []byte("a"), http.StatusBadRequest},
		{"file", "a.txt", nil, http.StatusBadRequest},
		{"file", "../../etc/no\"tes.txt", []byte("a"), http.StatusCreated},
	} {
		if code, body := r.send(r.learner, tc.kind, tc.name, "5", tc.data); code != tc.want {
			t.Errorf("%s %s = %d %s, want %d", tc.kind, tc.name, code, body, tc.want)
		}
	}
	if code, _ := r.send(r.outsider, "file", "a.txt", "", []byte("a")); code != http.StatusNotFound {
		t.Errorf("another learner's upload = %d", code)
	}
	up := r.work()["uploads"].([]any)[0].(map[string]any)
	if name := up["filename"].(string); strings.ContainsAny(name, "/\"") {
		t.Errorf("kept the name %q", name)
	}
	rec := r.open(r.learner, up["path"].(string))
	if rec.Code != http.StatusOK || rec.Body.String() != "a" || !strings.HasPrefix(rec.Header().Get("Content-Disposition"), "attachment") {
		t.Errorf("open = %d %v", rec.Code, rec.Header())
	}
	if rec := r.open(r.outsider, up["path"].(string)); rec.Code != http.StatusNotFound {
		t.Errorf("another learner opened it: %d", rec.Code)
	}
	if code, _ := r.Call(r.outsider, http.MethodDelete, up["path"].(string), nil); code != http.StatusNotFound {
		t.Errorf("another learner removed it: %d", code)
	}
	// A new viva takes the last one's place.
	for range 2 {
		if code, body := r.send(r.learner, "voice", "viva.webm", "20", []byte("\x1A\x45\xDF\xA3\x93\x42\x82\x88webm")); code != http.StatusCreated {
			t.Fatalf("viva = %d %s", code, body)
		}
	}
	voices := 0
	for _, u := range r.work()["uploads"].([]any) {
		if u.(map[string]any)["kind"] == "voice" {
			voices++
		}
	}
	if voices != 1 {
		t.Errorf("%d vivas, want 1", voices)
	}
}

func TestTheLearnerSeesTheRubricTheirTeacherWrote(t *testing.T) {
	r := newRoom(t, `{"format":"homework"}`)
	if w := r.work(); w["assessment_label"] != "RACE rubric" || len(w["rubric"].([]any)) != 0 {
		t.Errorf("work with no rubric of its own: %v %v", w["assessment_label"], w["rubric"])
	}
	r.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels)
		VALUES ($1, 1, 'Method', 'Shows the steps.', 60, 4), ($1, 2, 'Answer', '', 40, 4)`, r.assessment)
	w := r.work()
	lines, _ := w["rubric"].([]any)
	if w["assessment_label"] != "Assignment rubric" || len(lines) != 2 {
		t.Fatalf("the rubric = %v %v", w["assessment_label"], lines)
	}
	if l := lines[0].(map[string]any); l["name"] != "Method" || l["description"] != "Shows the steps." || l["max_marks"] != 12.0 {
		t.Errorf("first criterion = %v", l)
	}
}

// A photographed answer is six pages at most; the seventh is refused with what to do instead.
func TestASeventhPageIsRefused(t *testing.T) {
	r := newRoom(t, `{}`)
	for n := range 6 {
		if code, body := r.send(r.learner, "scan", fmt.Sprintf("page-%d.png", n+1), "", page(t, uint8(n+1))); code != http.StatusCreated {
			t.Fatalf("page %d = %d %s", n+1, code, body)
		}
	}
	code, body := r.send(r.learner, "scan", "page-7.png", "", page(t, 99))
	if code != http.StatusConflict || !strings.Contains(body, "up to 6 pages") {
		t.Errorf("a seventh page = %d %s, want 409 naming the limit", code, body)
	}
}

// page is a small photograph; each shade is a different one.
func page(t *testing.T, shade uint8) []byte {
	t.Helper()
	img := image.NewGray(image.Rect(0, 0, 40, 40))
	for i := range img.Pix {
		img.Pix[i] = shade * 2
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// The viva is as long as the teacher's form says: 60 seconds.
func TestAVivaIsSixtySecondsLong(t *testing.T) {
	viva := newRoom(t, `{"require_viva": true}`).work()["viva"].(map[string]any)
	if viva["max_seconds"] != float64(60) || viva["required"] != true {
		t.Errorf("the viva = %v, want a required one of 60 seconds", viva)
	}
}
