package subjects

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A learner puts files with a box of the activity page (Edwin's design of 24 December 2026: "Each task should have its
// own answer area and evidence attachment option."): a photographed page of their notebook or a document.

// notebookPage is a photograph as a phone sends it, with the place it was taken written into it.
func notebookPage(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 40, 60))
	for i := range img.Pix {
		img.Pix[i] = 230
	}
	img.Set(5, 5, color.RGBA{R: 20, G: 20, B: 120, A: 255})
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	place := []byte("Exif\x00\x00GPS-KAMPALA")
	segment := append([]byte{0xFF, 0xE1, 0, byte(len(place) + 2)}, place...)
	return append(append(append([]byte{}, b.Bytes()[:2]...), segment...), b.Bytes()[2:]...)
}

// workRoom is a published activity with a second part, and the learner's own address for it.
type workRoom struct {
	activityWorld
	id int64
}

func newWorkRoom(t *testing.T, guidance map[string]any) workRoom {
	t.Helper()
	aw := newActivityWorld(t)
	body := aw.water(true)
	rubric := body["rubric"].(map[string]any)
	rubric["criteria"] = append(rubric["criteria"].([]any), map[string]any{"name": "Changed condition", "competency_id": nil, "evidence": "The second answer",
		"descriptors": map[string]string{"further_practice": "Leaves it", "developing": "Recalculates", "demonstrating": "Explains"}, "max_marks": 2, "second_part": true})
	body["second_part"] = map[string]any{"prompt": "Two more families arrive. What changes?", "teacher_notes": "", "detail": nil}
	if guidance != nil {
		body["guidance"] = guidance
	}
	code, made := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("write the activity = %d %v", code, made)
	}
	return workRoom{activityWorld: aw, id: num(made["id"])}
}

func (r workRoom) at(rest string) string {
	return fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/%s", r.class, r.id, rest)
}

func (r workRoom) as(user int64, method, rest string, body any) (int, map[string]any) {
	return r.w.Call(user, method, r.at(rest), body)
}

func (r workRoom) attach(user int64, place, name string, data []byte) (int, map[string]any) {
	r.w.T.Helper()
	var b bytes.Buffer
	form := multipart.NewWriter(&b)
	_ = form.WriteField("place", place)
	part, err := form.CreateFormFile("file", name)
	if err != nil {
		r.w.T.Fatal(err)
	}
	_, _ = part.Write(data)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, r.at("attempt/files/"), &b)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := r.w.Raw(user, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func (r workRoom) openFile(user int64, path string) (int, string) {
	return r.w.Raw(user, httptest.NewRequest(http.MethodGet, path, nil))
}

// steps is step-by-step work with these answers.
func (r workRoom) steps(t *testing.T, answers ...string) {
	t.Helper()
	code, body := r.as(r.learner, http.MethodPut, "attempt/", map[string]any{"work": map[string]any{"step": "solve",
		"understand": map[string]any{"task": "Share the water fairly."}, "plan": map[string]any{"why": "Fractions show the shares."},
		"solve": map[string]any{"answers": answers}, "reflect": map[string]any{"sense": "Yes."}}})
	if code != http.StatusOK {
		t.Fatalf("save the work = %d %v", code, body)
	}
}

func filesOf(v any) []map[string]any {
	m, _ := v.(map[string]any)
	return list(m["files"])
}

func TestALearnerPutsPagesOfTheirNotebookWithTheirWorkAndTheTeacherReadsThem(t *testing.T) {
	r := newWorkRoom(t, nil)
	page := notebookPage(t)

	// The first file starts the work, as the first save does.
	code, photo := r.attach(r.learner, "task:2", "../../IMG 1.jpg", page)
	if code != http.StatusCreated || photo["place"] != "task:2" || photo["name"] != "IMG 1.jpg" || photo["content_type"] != "image/jpeg" || num(photo["size_bytes"]) == 0 {
		t.Fatalf("attach a photograph = %d %v", code, photo)
	}
	code, notes := r.attach(r.learner, "information", "prices.pdf", []byte("%PDF-1.7 prices"))
	if code != http.StatusCreated || notes["content_type"] != "application/pdf" {
		t.Fatalf("attach a document = %d %v", code, notes)
	}
	_, view := r.as(r.learner, http.MethodGet, "", nil)
	if got := filesOf(view["attempt"]); len(got) != 2 || got[0]["place"] != "task:2" || got[1]["name"] != "prices.pdf" {
		t.Fatalf("the work's files = %v", got)
	}
	if rev := num(view["attempt"].(map[string]any)["revision"]); rev != 0 {
		t.Errorf("attaching moved the written work on to revision %d", rev)
	}

	// The photograph opens for its learner without the place it was taken, and for nobody else.
	path := fmt.Sprint(photo["path"])
	if code, raw := r.openFile(r.learner, path); code != http.StatusOK || !strings.HasPrefix(raw, "\xFF\xD8") || strings.Contains(raw, "GPS-KAMPALA") {
		t.Errorf("open the photograph = %d, %d bytes", code, len(raw))
	}
	mate := r.classmate(t)
	if code, _ := r.openFile(mate, path); code != http.StatusNotFound {
		t.Errorf("a classmate opens the photograph = %d", code)
	}
	attempt := num(view["attempt"].(map[string]any)["id"])
	staffPath := func(file map[string]any) string {
		return fmt.Sprintf("/api/v1/activities/attempts/%d/files/%d/", attempt, num(file["id"]))
	}
	if code, _ := r.openFile(r.teacher2, staffPath(photo)); code != http.StatusNotFound {
		t.Errorf("the teacher opens a draft's photograph = %d", code)
	}

	// A task shown on an attached page is answered; one with neither words nor a page is not.
	r.steps(t, "75 litres each", "", "")
	if code, body := r.as(r.learner, http.MethodPost, "attempt/submit/", nil); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "task 3") {
		t.Fatalf("hand in with task 3 empty = %d %v", code, body)
	}
	r.steps(t, "75 litres each", "", "Share by family size")
	if code, body := r.as(r.learner, http.MethodPost, "attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, body)
	}
	if code, body := r.attach(r.learner, "task:1", "late.jpg", page); code != http.StatusBadRequest {
		t.Errorf("attach to handed-in work = %d %v", code, body)
	}
	if code, body := r.as(r.learner, http.MethodDelete, fmt.Sprintf("attempt/files/%d/", num(photo["id"])), nil); code != http.StatusBadRequest {
		t.Errorf("take a file out of handed-in work = %d %v", code, body)
	}

	// The teacher marking the work reads what was handed in with it; nobody outside the school does.
	code, marking := r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	got := list(marking["files"])
	if code != http.StatusOK || len(got) != 2 || fmt.Sprint(got[0]["path"]) != staffPath(photo) {
		t.Fatalf("the teacher's read of the files = %d %v", code, got)
	}
	if code, raw := r.openFile(r.teacher2, staffPath(photo)); code != http.StatusOK || !strings.HasPrefix(raw, "\xFF\xD8") {
		t.Errorf("the teacher opens the photograph = %d", code)
	}
	for who, user := range map[string]int64{"a teacher of another school": r.outsider, "the learner": r.learner, "a classmate": mate} {
		if code, _ := r.openFile(user, staffPath(photo)); code == http.StatusOK {
			t.Errorf("%s opened the teacher's copy", who)
		}
	}

	// Files of the second part go in with the second part.
	code, more := r.attach(r.learner, "part2:1", "again.jpg", page)
	if code != http.StatusCreated {
		t.Fatalf("attach to the second part = %d %v", code, more)
	}
	if _, marking = r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); len(list(marking["files"])) != 2 {
		t.Errorf("the teacher reads a second part still being written: %v", marking["files"])
	}
	if code, body := r.as(r.learner, http.MethodPut, "attempt/second-part/", map[string]any{"response": "Each share gets smaller."}); code != http.StatusOK {
		t.Fatalf("answer the second part = %d %v", code, body)
	}
	if code, body := r.as(r.learner, http.MethodPost, "attempt/second-part/submit/", nil); code != http.StatusOK {
		t.Fatalf("hand in the second part = %d %v", code, body)
	}
	if _, marking = r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); len(list(marking["files"])) != 3 {
		t.Errorf("the teacher's read with the second part in = %v", marking["files"])
	}
	if code, _ := r.attach(r.learner, "part2:1", "late.jpg", page); code != http.StatusBadRequest {
		t.Errorf("attach to a handed-in second part = %d", code)
	}
}

// Work returned for improvement keeps every hand-in as it was, files included.
func TestAFileTakenOutOfReturnedWorkStaysWithTheHandInItWasIn(t *testing.T) {
	r := newWorkRoom(t, nil)
	r.steps(t, "one", "two", "three")
	_, first := r.attach(r.learner, "task:1", "first.jpg", notebookPage(t))
	_, draft := r.attach(r.learner, "task:1", "blurred.jpg", notebookPage(t))
	remove := func(file map[string]any) int {
		code, _ := r.as(r.learner, http.MethodDelete, fmt.Sprintf("attempt/files/%d/", num(file["id"])), nil)
		return code
	}
	if code := remove(draft); code != http.StatusOK {
		t.Fatalf("take a draft's file out = %d", code)
	}
	if n := r.scalar(`SELECT count(*) FROM activity_attempt_files WHERE id = $1`, num(draft["id"])); n != 0 {
		t.Error("a file taken out of a draft is still kept")
	}
	_, view := r.as(r.learner, http.MethodPost, "attempt/submit/", nil)
	attempt := num(view["attempt"].(map[string]any)["id"])
	_, marking := r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	results := []any{}
	for _, c := range list(marking["activity"].(map[string]any)["rubric"].(map[string]any)["criteria"]) {
		results = append(results, map[string]any{"criterion_id": num(c["id"]), "level": "developing", "comment": ""})
	}
	if code, body := r.staff(r.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "returned", "feedback": "Photograph the whole page.", "criteria": results}); code >= 300 {
		t.Fatalf("return the work = %d %v", code, body)
	}

	if code := remove(first); code != http.StatusOK {
		t.Fatalf("take the file out of returned work = %d", code)
	}
	_, view = r.as(r.learner, http.MethodGet, "", nil)
	if got := filesOf(view["attempt"]); len(got) != 0 {
		t.Errorf("the improved work still lists %v", got)
	}
	if got := list(list(view["attempt"].(map[string]any)["handed_in"])[0]["files"]); len(got) != 1 || got[0]["name"] != "first.jpg" {
		t.Errorf("the first hand-in's files = %v", got)
	}
	_, better := r.attach(r.learner, "task:1", "whole page.jpg", notebookPage(t))
	_, marking = r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if got := list(marking["files"]); len(got) != 1 || got[0]["name"] != "first.jpg" {
		t.Errorf("while the learner improves it the teacher reads %v", got)
	}
	r.as(r.learner, http.MethodPost, "attempt/submit/", nil)
	_, marking = r.staff(r.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if got := list(marking["files"]); len(got) != 1 || num(got[0]["id"]) != num(better["id"]) {
		t.Errorf("handed in again the teacher reads %v", got)
	}
}

func TestOnlyFilesMapleCanKeepGoOnlyWhereTheTeacherAllowsThem(t *testing.T) {
	step := func(photos bool) map[string]any {
		return map[string]any{"prompts": []string{}, "required": false, "photos": photos}
	}
	r := newWorkRoom(t, map[string]any{"mode": "guided", "detail": map[string]any{
		"steps":      map[string]any{"understand": step(false), "plan": step(false), "solve": step(true), "reflect": step(false)},
		"strategies": []string{"table"}, "checks": []string{}, "task_prompts": []string{}}})
	page := notebookPage(t)
	for name, tc := range map[string]struct {
		place, file string
		data        []byte
		want        int
	}{
		"a program":                          {"task:1", "work.pdf", []byte("MZ\x90\x00"), http.StatusUnsupportedMediaType},
		"a web page":                         {"task:1", "work.html", []byte("<html><script>alert(1)</script>"), http.StatusUnsupportedMediaType},
		"a recording":                        {"task:1", "voice.mp3", []byte("ID3\x03\x00\x00"), http.StatusUnsupportedMediaType},
		"an empty file":                      {"task:1", "empty.pdf", nil, http.StatusBadRequest},
		"a task there isn't":                 {"task:4", "page.jpg", page, http.StatusBadRequest},
		"a box there isn't":                  {"plan", "page.jpg", page, http.StatusBadRequest},
		"a step without notebook photos":     {"information", "page.jpg", page, http.StatusBadRequest},
		"the second part before it is shown": {"part2:1", "page.jpg", page, http.StatusNotFound},
	} {
		if code, body := r.attach(r.learner, tc.place, tc.file, tc.data); code != tc.want {
			t.Errorf("%s = %d %v, want %d", name, code, body, tc.want)
		}
	}
	for i := range 6 {
		if code, body := r.attach(r.learner, "task:1", fmt.Sprintf("page %d.jpg", i+1), page); code != http.StatusCreated {
			t.Fatalf("page %d = %d %v", i+1, code, body)
		}
	}
	if code, _ := r.attach(r.learner, "task:1", "page 7.jpg", page); code != http.StatusConflict {
		t.Errorf("a seventh page in one box = %d", code)
	}
}

// Audit check X01: "interrupt a file upload ... reconnect". A cut-off upload keeps nothing, and a file sent again
// because its answer was lost on the way is still one file.
func TestAFileCutOffOrSentAgainIsKeptOnce(t *testing.T) {
	r := newWorkRoom(t, nil)
	page := notebookPage(t)
	files := func() int {
		return len(filesOf(func() any { _, v := r.as(r.learner, http.MethodGet, "", nil); return v["attempt"] }()))
	}

	var b bytes.Buffer
	form := multipart.NewWriter(&b)
	_ = form.WriteField("place", "task:2")
	part, _ := form.CreateFormFile("file", "page.jpg")
	_, _ = part.Write(page)
	half := httptest.NewRequest(http.MethodPost, r.at("attempt/files/"), bytes.NewReader(b.Bytes()[:b.Len()-len(page)/2]))
	half.Header.Set("Content-Type", form.FormDataContentType())
	if code, body := r.w.Raw(r.learner, half); code != http.StatusBadRequest {
		t.Errorf("half a file = %d %s", code, body)
	}
	if n := files(); n != 0 {
		t.Errorf("half a file left %d files", n)
	}

	_, first := r.attach(r.learner, "task:2", "page.jpg", page)
	code, again := r.attach(r.learner, "task:2", "page.jpg", page)
	if code != http.StatusCreated || again["id"] != first["id"] || files() != 1 {
		t.Errorf("the same page sent again = %d %v beside %v, %d files", code, again["id"], first["id"], files())
	}
	// The same page may show the work of two tasks, and may be put back after it was taken out.
	if _, other := r.attach(r.learner, "task:1", "page.jpg", page); other["id"] == first["id"] || files() != 2 {
		t.Errorf("the page with another task = %v, %d files", other["id"], files())
	}
}
