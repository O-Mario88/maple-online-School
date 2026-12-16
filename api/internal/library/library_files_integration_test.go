package library

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// A small but real PDF header: Maple keeps PDFs only, judged by their contents.
var pdf = []byte("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n")

func (s shelf) putFile(user int64, id string, body []byte) (int, map[string]any) {
	req := httptest.NewRequest(http.MethodPut, itemsURL+id+"/file/", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/pdf")
	code, raw := s.w.Raw(user, req)
	return code, decode(raw)
}

func (s shelf) open(link string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	s.w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, link, nil))
	return rec
}

func link(m map[string]any) string { s, _ := m["file_url"].(string); return s }

func TestAnUploadedFileOpensOnlyByItsSignedLink(t *testing.T) {
	s := newShelf(t)
	// A teacher can add an item with no web address: its file follows.
	item := s.add(t, s.teacher, map[string]any{"title": "Our Environment", "content_type": "textbook", "visibility_scope": "institution", "owner_institution": s.school})
	id := idOf(item)
	if item["file_url"] != nil || item["external_url"] != "" {
		t.Fatalf("a new item has no file and no link yet: %v", item)
	}

	if code, _ := s.putFile(s.colleague, id, pdf); code != http.StatusForbidden {
		t.Errorf("only the person who added an item uploads its file: %d", code)
	}
	if code, _ := s.putFile(s.outsider, id, pdf); code != http.StatusNotFound {
		t.Errorf("someone who can't see the item: %d", code)
	}
	if code, _ := s.putFile(s.teacher, id, []byte("just some text, not a PDF")); code != http.StatusUnsupportedMediaType {
		t.Errorf("only PDFs are kept: %d", code)
	}
	if code, _ := s.putFile(s.teacher, id, bytes.Repeat([]byte("%"), maxFileBytes+1)); code != http.StatusRequestEntityTooLarge {
		t.Errorf("a file over the limit: %d", code)
	}
	code, res := s.putFile(s.teacher, id, pdf)
	if code != http.StatusOK || !strings.HasPrefix(link(res), itemsURL+id+"/file/?exp=") {
		t.Fatalf("upload: %d %v", code, res)
	}

	_, got := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil)
	url := link(got)
	if url == "" {
		t.Fatalf("a learner who can see the item gets a link to its file: %v", got)
	}
	rec := s.open(url)
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), pdf) {
		t.Fatalf("the signed link opens the file: %d", rec.Code)
	}
	for header, want := range map[string]string{"Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline",
		// The link is the key, so the app's reader can fetch it from any page, the phone apps' web view included.
		"Access-Control-Allow-Origin": "*"} {
		if !strings.Contains(rec.Header().Get(header), want) {
			t.Errorf("%s: want %q, got %q", header, want, rec.Header().Get(header))
		}
	}

	bare := itemsURL + id + "/file/"
	tampered := url[:len(url)-2] + "00"
	if strings.HasSuffix(url, "00") {
		tampered = url[:len(url)-2] + "11"
	}
	other := idOf(s.add(t, s.teacher, map[string]any{"title": "Another", "content_type": "notes", "visibility_scope": "institution", "owner_institution": s.school}))
	borrowed := strings.Replace(url, id, other, 1)
	expired := bare + "?" + FileSigner(testKey).Query(id, time.Now().Add(-time.Hour))
	for name, l := range map[string]string{"no signature": bare, "a changed signature": tampered, "another item's signature": borrowed, "an expired link": expired} {
		if rec := s.open(l); rec.Code != http.StatusForbidden {
			t.Errorf("%s: want 403, got %d", name, rec.Code)
		}
	}

	_, outside := s.w.Call(s.outsider, http.MethodGet, itemsURL+id+"/", nil)
	if link(outside) != "" {
		t.Errorf("someone who can't see the item gets no link: %v", outside)
	}
	_, page := s.w.Call(s.student, http.MethodGet, itemsURL, nil)
	results, _ := page["results"].([]any)
	listed := false
	for _, r := range results {
		if m := r.(map[string]any); m["id"] == id {
			listed = strings.HasPrefix(link(m), itemsURL+id+"/file/?exp=")
		}
	}
	if !listed {
		t.Errorf("the library list carries the signed link too")
	}
}

func TestContinueOffersOnlyItemsTheLearnerCanStillSee(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Cells", "content_type": "notes", "visibility_scope": "institution", "owner_institution": s.school}))
	if code, res := s.putFile(s.teacher, id, pdf); code != http.StatusOK {
		t.Fatalf("upload: %d %v", code, res)
	}
	if code, res := s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": id, "completion": 30, "new_visit": true}); code != http.StatusOK {
		t.Fatalf("progress: %d %v", code, res)
	}
	_, page := s.w.Call(s.student, http.MethodGet, continueURL, nil)
	results, _ := page["results"].([]any)
	if len(results) != 1 || !strings.HasPrefix(link(results[0].(map[string]any)), itemsURL+id+"/file/?exp=") {
		t.Fatalf("continue carries the item and its signed link: %v", page)
	}

	if code, res := s.w.Call(s.teacher, http.MethodPatch, itemsURL+id+"/", map[string]any{"visibility_scope": "private"}); code != http.StatusOK {
		t.Fatalf("make private: %d %v", code, res)
	}
	_, page = s.w.Call(s.student, http.MethodGet, continueURL, nil)
	if results, _ := page["results"].([]any); len(results) != 0 {
		t.Errorf("an item the learner can no longer see leaves continue: %v", page)
	}
}

func TestFilesFromTheOldServerAreNotOffered(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Old upload", "content_type": "notes", "visibility_scope": "institution", "owner_institution": s.school}))
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE resources_contentitem SET file = 'content/old.pdf' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	_, got := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil)
	if v, ok := got["file_url"]; !ok || v != nil {
		t.Errorf("a path on the retired file server is not a link: %v", got)
	}
}

// A teacher's Resource Library keeps worksheets, slides and videos as library items too (Teach › Library),
// but only PDFs open in Maple's reader, so an item whose file is anything else stays out of this library.
func TestAnItemWhoseFileIsNotAPDFStaysOutOfTheLibrary(t *testing.T) {
	s := newShelf(t)
	kept := idOf(s.add(t, s.teacher, map[string]any{"title": "Algebra Worksheet 1", "content_type": "worksheet"}))
	if code, _ := s.putFile(s.teacher, kept, pdf); code != http.StatusOK {
		t.Fatalf("upload: %d", code)
	}
	word := idOf(s.add(t, s.teacher, map[string]any{"title": "Algebra Worksheet 2", "content_type": "worksheet"}))
	if _, err := s.w.Pool.Exec(context.Background(), `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
		VALUES ($1, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, repeat('a', 64), $3, $2, 'Algebra Worksheet 2.docx')`, word, s.teacher, "test/"+word); err != nil {
		t.Fatal(err)
	}

	code, page := s.w.Call(s.teacher, http.MethodGet, itemsURL+"?mine=true", nil)
	ids := map[string]bool{}
	results, _ := page["results"].([]any)
	for _, r := range results {
		ids[idOf(r.(map[string]any))] = true
	}
	if code != http.StatusOK || !ids[kept] || ids[word] || page["count"] != float64(1) {
		t.Errorf("the library lists the PDF and not the Word file: %d %v", code, page)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, itemsURL+word+"/", nil); code != http.StatusNotFound {
		t.Errorf("the Word file doesn't open in the library: %d", code)
	}
}
