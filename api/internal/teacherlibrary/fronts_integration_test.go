package teacherlibrary

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/jpeg"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func picture(t *testing.T, width, height int) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, width, height)), nil); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func (rm room) front(user int64, id string, version int, data []byte) (int, map[string]any) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("version", fmt.Sprint(version))
	part, _ := mw.CreateFormFile("front", "front.jpg")
	_, _ = part.Write(data)
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPut, pathFiles+id+"/front/", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, raw := rm.w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func fileOf(t *testing.T, page map[string]any, id string) map[string]any {
	t.Helper()
	for _, f := range list(page, "files") {
		if f["id"] == id {
			return f
		}
	}
	t.Fatalf("no file %s on the page", id)
	return nil
}

func (rm room) get(url string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	rm.w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
	return rec
}

func TestAPDFShowsItsOwnFirstPageOnItsCard(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Ratio", "ratio.pdf", pdf("Ratio"))
	word := rm.file(t, "Word", "word.docx", docx(t))

	// Until it has a front, its own teacher's device is given the file to draw one from.
	before := fileOf(t, rm.page(t, rm.teacher, ""), id)
	from, _ := before["front_from"].(string)
	if before["thumb_url"] != nil || from == "" || num(before["version"]) != 1 {
		t.Fatalf("a new PDF waits for its front: %v", before)
	}
	if got := rm.get(from); got.Code != http.StatusOK || !strings.HasPrefix(got.Body.String(), "%PDF") {
		t.Errorf("the link to draw from: %d", got.Code)
	}
	if w := fileOf(t, rm.page(t, rm.teacher, ""), word); w["front_from"] != nil {
		t.Errorf("a Word file can't be drawn, so nothing is asked for: %v", w)
	}

	front := picture(t, 480, 680)
	if code, res := rm.front(rm.teacher, id, 1, front); code != http.StatusNoContent {
		t.Fatalf("keep its front: %d %v", code, res)
	}
	after := fileOf(t, rm.page(t, rm.teacher, ""), id)
	link, _ := after["thumb_url"].(string)
	if link == "" || after["front_from"] != nil {
		t.Fatalf("its front shows and isn't asked for again: %v", after)
	}
	got := rm.get(link)
	if got.Code != http.StatusOK || got.Header().Get("Content-Type") != "image/jpeg" || !bytes.Equal(got.Body.Bytes(), front) {
		t.Errorf("the front: %d %s", got.Code, got.Header().Get("Content-Type"))
	}
	// It is private: the address alone, or a signature for another file, opens nothing.
	if got := rm.get(strings.Split(link, "?")[0]); got.Code != http.StatusForbidden {
		t.Errorf("without its signature: %d", got.Code)
	}
	if got := rm.get(strings.Replace(link, id, word, 1)); got.Code != http.StatusForbidden {
		t.Errorf("another file's signature: %d", got.Code)
	}

	// A colleague it is shared with sees the same front.
	if code, _ := rm.w.Call(rm.teacher, http.MethodPut, pathFiles+id+"/shares/", map[string]any{"user_ids": []int64{rm.colleague}}); code >= 300 {
		t.Fatalf("share: %d", code)
	}
	if theirs := fileOf(t, rm.page(t, rm.colleague, "?section=shared"), id); theirs["thumb_url"] == nil || theirs["front_from"] != nil {
		t.Errorf("a colleague's card: %v", theirs)
	}
}

func TestACorrectedFileIsDrawnAgain(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Ratio", "ratio.pdf", pdf("Ratio"))
	if code, _ := rm.front(rm.teacher, id, 1, picture(t, 480, 680)); code != http.StatusNoContent {
		t.Fatalf("keep its front: %d", code)
	}
	if code, res := rm.newVersion(rm.teacher, id, map[string]string{"what_changed": "Question 2"}, "ratio.pdf", pdf("Ratio, corrected")); code != http.StatusCreated {
		t.Fatalf("new version: %d %v", code, res)
	}
	now := fileOf(t, rm.page(t, rm.teacher, ""), id)
	if now["thumb_url"] != nil || now["front_from"] == nil || num(now["version"]) != 2 {
		t.Errorf("the old first page no longer stands for the file: %v", now)
	}
	if code, _ := rm.front(rm.teacher, id, 1, picture(t, 480, 680)); code != http.StatusConflict {
		t.Errorf("a front drawn from the file it replaced: %d", code)
	}
	if code, _ := rm.front(rm.teacher, id, 2, picture(t, 480, 680)); code != http.StatusNoContent {
		t.Errorf("a front of the corrected file: %d", code)
	}
}

func TestOnlyAFilesOwnTeacherGivesItAFront(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Ratio", "ratio.pdf", pdf("Ratio"))
	word := rm.file(t, "Word", "word.docx", docx(t))
	if code, _ := rm.w.Call(rm.teacher, http.MethodPut, pathFiles+id+"/shares/", map[string]any{"user_ids": []int64{rm.colleague}}); code >= 300 {
		t.Fatalf("share: %d", code)
	}
	if theirs := fileOf(t, rm.page(t, rm.colleague, "?section=shared"), id); theirs["front_from"] != nil {
		t.Errorf("a colleague isn't asked to draw it: %v", theirs)
	}
	good := picture(t, 480, 680)
	for name, try := range map[string]struct {
		user int64
		id   string
		data []byte
		want int
	}{
		"a colleague":                 {rm.colleague, id, good, http.StatusNotFound},
		"another school's teacher":    {rm.outsider, id, good, http.StatusNotFound},
		"a learner":                   {rm.student, id, good, http.StatusForbidden},
		"nobody signed in":            {0, id, good, http.StatusUnauthorized},
		"a file that can't be drawn":  {rm.teacher, word, good, http.StatusConflict},
		"something not a picture":     {rm.teacher, id, pdf("x"), http.StatusUnsupportedMediaType},
		"a picture that won't open":   {rm.teacher, id, good[:60], http.StatusBadRequest},
		"a picture of more than 2000": {rm.teacher, id, picture(t, 2001, 10), http.StatusBadRequest},
		"nothing at all":              {rm.teacher, id, nil, http.StatusBadRequest},
	} {
		if code, res := rm.front(try.user, try.id, 1, try.data); code != try.want {
			t.Errorf("%s: %d, want %d %v", name, code, try.want, res)
		}
	}
	if f := fileOf(t, rm.page(t, rm.teacher, ""), id); f["thumb_url"] != nil {
		t.Errorf("none of those is its front: %v", f)
	}
}

func TestEveryCardSaysItsSubjectAndClass(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Ratio", "ratio.pdf", pdf("Ratio"))
	if _, err := rm.w.Pool.Exec(t.Context(), `INSERT INTO teacher_library_item_details (item_id, subject, level) VALUES ($1::uuid, 'Mathematics', 'Senior 4')`, id); err != nil {
		t.Fatal(err)
	}
	if f := fileOf(t, rm.page(t, rm.teacher, ""), id); f["subject"] != "Mathematics" || f["level"] != "Senior 4" {
		t.Errorf("the card: %v", f)
	}
}
