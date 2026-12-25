package library

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// pdfOf is a PDF whose page tree has this many pages.
func pdfOf(pages int) []byte {
	return fmt.Appendf(nil, "%%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count %d >> endobj\n%%%%EOF\n", pages)
}

func TestPagesAreCountedFromTheFile(t *testing.T) {
	tests := []struct {
		name string
		file []byte
		want int
	}{
		{"a page tree", pdfOf(214), 214},
		{"branches under the root", []byte("1 0 obj <</Type/Pages/Count 12/Kids[2 0 R 3 0 R]>> endobj 2 0 obj <</Count 5/Type /Pages/Parent 1 0 R>> endobj"), 12},
		{"an outline's count is no page count", []byte("1 0 obj <</Type/Outlines/Count 90>> endobj 2 0 obj <</Type/Pages/Count 3>> endobj"), 3},
		{"nothing to go by", pdf, 0},
		{"not a PDF", bytes.Repeat([]byte(" obj stream"), 50), 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := pdfPages(tt.file); got != tt.want {
				t.Errorf("pages = %d, want %d", got, tt.want)
			}
		})
	}
}

// A book Maple holds is read from the time the server saw spent on its pages, whatever the reader's app says (audit of
// 24 December 2026, F-28).
func TestABookIsReadFromTheTimeSpentOnItsPages(t *testing.T) {
	s := newShelf(t)
	const pages = 20
	item := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Environment", "content_type": "textbook", "visibility_scope": "institution", "owner_institution": s.school}))
	if code, res := s.putFile(s.teacher, item, pdfOf(pages)); code != http.StatusOK {
		t.Fatalf("upload: %d %v", code, res)
	}
	save := func(body map[string]any) (int, map[string]any) {
		body["item"] = item
		return s.w.Call(s.student, http.MethodPost, progressURL, body)
	}
	// stay lets time pass on the page the learner is on.
	stay := func(seconds int) {
		t.Helper()
		if _, err := s.w.Pool.Exec(context.Background(), `UPDATE resources_contentengagement
			SET last_accessed = now() - make_interval(secs => $3) WHERE student_id = $1 AND content_item_id = $2::uuid`, s.student, item, seconds); err != nil {
			t.Fatal(err)
		}
	}
	finish := func() (int, map[string]any) {
		return save(map[string]any{"completion": 100, "position": pages, "finished": true})
	}

	if code, res := finish(); code != http.StatusConflict || res["code"] != "not_read_yet" {
		t.Fatalf("finishing a book never opened = %d %v", code, res)
	}
	if code, res := save(map[string]any{"completion": 100, "position": pages, "new_visit": true}); code != http.StatusOK || res["is_completed"] != false || res["completion_percentage"] != "0.00" {
		t.Fatalf("opening the last page = %d %v", code, res)
	}
	if code, res := finish(); code != http.StatusConflict || !strings.Contains(fmt.Sprint(res["detail"]), "0 of 20 pages") {
		t.Errorf("finishing from the last page = %d %v", code, res)
	}

	// Pages turned quickly don't count; a page left open all night counts a minute.
	save(map[string]any{"completion": 5, "position": 1, "new_visit": true})
	stay(2)
	if _, res := save(map[string]any{"completion": 10, "position": 2}); res["pages_read"] != float64(0) {
		t.Errorf("a page glanced at = %v", res)
	}
	stay(8 * 3600)
	_, res := save(map[string]any{"completion": 15, "position": 3})
	if res["pages_read"] != float64(1) || res["pages"] != float64(pages) || res["completion_percentage"] != "5.00" || res["active_time_seconds"].(float64) > 70 {
		t.Errorf("a page left open all night = %v", res)
	}

	// Reading on: the book is finished when nearly all of it has been read, with nothing to press.
	for page := 3; page < pages; page++ {
		stay(15)
		_, res = save(map[string]any{"completion": 0, "position": page + 1})
	}
	if res["is_completed"] != false || res["pages_read"] != float64(18) {
		t.Fatalf("18 of 20 pages read = %v", res)
	}
	if code, body := finish(); code != http.StatusConflict {
		t.Errorf("finishing at 18 of 20 pages = %d %v", code, body)
	}
	stay(15)
	if code, res := save(map[string]any{"completion": 0, "position": pages}); code != http.StatusOK || res["is_completed"] != true || res["completion_basis"] != "pages" || res["pages_read"] != float64(19) {
		t.Errorf("19 of 20 pages read = %d %v", code, res)
	}
	_, res = s.w.Call(s.student, http.MethodGet, itemsURL+item+"/progress/", nil)
	if res["pages_read"] != float64(19) || res["completion_basis"] != "pages" {
		t.Errorf("the learner's progress = %v", res)
	}

	// A new edition is read afresh; having finished the earlier one stands.
	if code, body := s.putFile(s.teacher, item, pdfOf(30)); code != http.StatusOK {
		t.Fatalf("replace the file: %d %v", code, body)
	}
	_, res = s.w.Call(s.student, http.MethodGet, itemsURL+item+"/progress/", nil)
	if res["is_completed"] != true || res["pages_read"] != float64(0) {
		t.Errorf("a new edition = %v", res)
	}
}
