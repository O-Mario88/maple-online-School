package teachercourses_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

var worksheet = []byte("%PDF-1.4\n% Place value worksheet\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n")

// upload sends a file to the course as a form, with its fields, and gives the status and answer.
func (s world) upload(t *testing.T, who, course int64, name string, data []byte, fields map[string]string) (int, map[string]any) {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	part, _ := mw.CreateFormFile("file", name)
	_, _ = part.Write(data)
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("%s%d/files/", base, course), &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, raw := s.Raw(who, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

// fetch opens a signed file link without signing in.
func (s world) fetch(t *testing.T, link string) (int, string) {
	t.Helper()
	return s.Raw(0, httptest.NewRequest(http.MethodGet, link, nil))
}

func TestATeacherUploadsCourseFilesLearnersCanDownload(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	other, _ := s.firstLesson(t)

	if code, _ := s.upload(t, s.teacher, c, "notes.txt", []byte("plain words"), nil); code != http.StatusUnsupportedMediaType {
		t.Fatalf("a text file: want 415, got %d", code)
	}
	if code, _ := s.upload(t, s.other, c, "Place Value Worksheet.pdf", worksheet, nil); code != http.StatusNotFound {
		t.Fatalf("another teacher's upload: want 404, got %d", code)
	}
	if code, _ := s.upload(t, s.teacher, c, "w.pdf", worksheet, map[string]string{"lesson_id": fmt.Sprint(9_000_000_000)}); code != http.StatusBadRequest {
		t.Fatalf("a lesson from elsewhere: want 400, got %d", code)
	}

	code, file := s.upload(t, s.teacher, c, "Place Value Worksheet.pdf", worksheet, map[string]string{"lesson_id": fmt.Sprint(l)})
	if code != http.StatusCreated || file["title"] != "Place Value Worksheet.pdf" || file["content_type"] != "application/pdf" ||
		file["size"] != float64(len(worksheet)) || file["lesson_id"] != float64(l) || file["listed"] != true {
		t.Fatalf("the upload: %d %v", code, file)
	}
	f := id(t, file)
	files := list(t, s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/files/", c), nil, http.StatusOK)["files"])
	if len(files) != 1 || id(t, files[0]) != f {
		t.Fatalf("the course's files: %v", files)
	}
	s.call(t, s.other, http.MethodGet, fmt.Sprintf("%d/files/", c), nil, http.StatusNotFound)

	link, _ := files[0]["url"].(string)
	if code, body := s.fetch(t, link); code != http.StatusOK || body != string(worksheet) {
		t.Fatalf("the download: %d", code)
	}
	if code, _ := s.fetch(t, strings.Replace(link, "sig=", "sig=x", 1)); code != http.StatusForbidden {
		t.Fatalf("a changed link: want 403, got %d", code)
	}

	// A PDF block shows the file; another course's file is refused.
	blocks := func(file int64) map[string]any {
		return map[string]any{"blocks": []map[string]any{{"kind": "pdf", "title": "Place Value Worksheet", "file_id": file}}}
	}
	_, theirs := s.upload(t, s.teacher, other, "other.pdf", worksheet, nil)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), blocks(id(t, theirs)), http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), blocks(f), http.StatusOK)

	// A video block shows a poster: one of the course's images.
	_, poster := s.upload(t, s.teacher, c, "frame.png", cover, map[string]string{"listed": "false"})
	video := func(p int64) map[string]any {
		return map[string]any{"blocks": []map[string]any{{"kind": "video", "title": "Place Value and Rounding", "seconds": 755, "poster_file_id": p}}}
	}
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), video(f), http.StatusBadRequest) // a PDF isn't a poster
	saved := s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), video(id(t, poster)), http.StatusOK)
	if b := list(t, saved["blocks"]); b[0]["poster_file_id"] != float64(id(t, poster)) {
		t.Fatalf("the video's poster: %v", b)
	}
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), blocks(f), http.StatusOK)

	// The duplicate keeps its own copy of the file after the original is deleted.
	dup := id(t, s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/duplicate/", c), nil, http.StatusCreated))
	s.call(t, s.other, http.MethodDelete, fmt.Sprintf("files/%d/", f), nil, http.StatusNotFound)
	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("files/%d/", f), nil, http.StatusNoContent)
	for _, left := range list(t, s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/files/", c), nil, http.StatusOK)["files"]) {
		if id(t, left) == f {
			t.Fatalf("the deleted file is gone: %v", left)
		}
	}
	lesson := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("lessons/%d/", l), nil, http.StatusOK)
	if b := list(t, lesson["blocks"]); b[0]["file_id"] != nil {
		t.Fatalf("the block no longer shows the deleted file: %v", b)
	}
	var copyLink string
	for _, f := range list(t, s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/files/", dup), nil, http.StatusOK)["files"]) {
		if f["content_type"] == "application/pdf" {
			copyLink, _ = f["url"].(string)
		}
	}
	if code, body := s.fetch(t, copyLink); code != http.StatusOK || body != string(worksheet) {
		t.Fatalf("the copy's download after the original was deleted: %d", code)
	}
}
