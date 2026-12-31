package library

import (
	"net/http"
	"strings"
	"testing"
)

const (
	notesURL      = "/api/v1/library/notes/"
	highlightsURL = "/api/v1/library/highlights/"
)

func results(page map[string]any) []map[string]any {
	raw, _ := page["results"].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, r := range raw {
		m, _ := r.(map[string]any)
		out = append(out, m)
	}
	return out
}

func TestALearnersNotesOnABookAreTheirOwn(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Changing Earth", "content_type": "textbook", "external_url": "https://example.org/earth", "visibility_scope": "institution", "owner_institution": s.school}))
	notes := itemsURL + id + "/notes/"

	if code, _ := s.w.Call(s.outsider, http.MethodPost, notes, map[string]any{"page": 4, "body": "Plates move"}); code != http.StatusNotFound {
		t.Errorf("someone who can't see the book: %d", code)
	}
	for name, body := range map[string]map[string]any{
		"no words":       {"page": 4, "body": "   "},
		"no page":        {"body": "Plates move"},
		"page 0":         {"page": 0, "body": "Plates move"},
		"too many words": {"page": 4, "body": strings.Repeat("a", maxNoteChars+1)},
	} {
		if code, _ := s.w.Call(s.student, http.MethodPost, notes, body); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}

	code, first := s.w.Call(s.student, http.MethodPost, notes, map[string]any{"page": 4, "body": "  Tectonic plates move a few centimetres a year.  "})
	if code != http.StatusCreated || first["page"] != float64(4) || first["body"] != "Tectonic plates move a few centimetres a year." || first["created_at"] == nil {
		t.Fatalf("add a note: %d %v", code, first)
	}
	_, _ = s.w.Call(s.student, http.MethodPost, notes, map[string]any{"page": 2, "body": "Earth has layers."})
	_, _ = s.w.Call(s.colleague, http.MethodPost, notes, map[string]any{"page": 4, "body": "A teacher's own note"})

	_, page := s.w.Call(s.student, http.MethodGet, notes, nil)
	got := results(page)
	if len(got) != 2 || got[0]["page"] != float64(2) || got[1]["page"] != float64(4) {
		t.Fatalf("a learner sees only their own notes, by page: %v", page)
	}

	noteURL := notesURL + idOf(first) + "/"
	if code, _ := s.w.Call(s.colleague, http.MethodPatch, noteURL, map[string]any{"body": "Mine now"}); code != http.StatusNotFound {
		t.Errorf("someone else can't change a note: %d", code)
	}
	if code, _ := s.w.Call(s.colleague, http.MethodDelete, noteURL, nil); code != http.StatusNotFound {
		t.Errorf("someone else can't delete a note: %d", code)
	}
	code, edited := s.w.Call(s.student, http.MethodPatch, noteURL, map[string]any{"body": "Plates move about 2.5 cm a year."})
	if code != http.StatusOK || edited["body"] != "Plates move about 2.5 cm a year." || edited["page"] != float64(4) {
		t.Fatalf("edit a note: %d %v", code, edited)
	}
	if code, _ := s.w.Call(s.student, http.MethodDelete, noteURL, nil); code != http.StatusNoContent {
		t.Fatalf("delete a note: %d", code)
	}
	if _, page = s.w.Call(s.student, http.MethodGet, notes, nil); len(results(page)) != 1 {
		t.Errorf("the deleted note is gone: %v", page)
	}
}

func TestALearnerBookmarksPagesOfABook(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Changing Earth", "content_type": "textbook", "external_url": "https://example.org/earth", "visibility_scope": "institution", "owner_institution": s.school}))
	marks := itemsURL + id + "/bookmarks/"

	if code, _ := s.w.Call(s.outsider, http.MethodPut, marks+"4/", nil); code != http.StatusNotFound {
		t.Errorf("someone who can't see the book: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodPut, marks+"0/", nil); code != http.StatusBadRequest {
		t.Errorf("page 0: %d", code)
	}
	for _, p := range []string{"9", "4", "4"} {
		if code, res := s.w.Call(s.student, http.MethodPut, marks+p+"/", nil); code != http.StatusOK || res["created_at"] == nil {
			t.Fatalf("bookmark page %s: %d %v", p, code, res)
		}
	}
	_, _ = s.w.Call(s.colleague, http.MethodPut, marks+"7/", nil)

	_, page := s.w.Call(s.student, http.MethodGet, marks, nil)
	got := results(page)
	if len(got) != 2 || got[0]["page"] != float64(4) || got[1]["page"] != float64(9) {
		t.Fatalf("a learner's own bookmarks, once each, by page: %v", page)
	}
	if code, _ := s.w.Call(s.student, http.MethodDelete, marks+"4/", nil); code != http.StatusNoContent {
		t.Fatalf("remove a bookmark: %d", code)
	}
	if _, page = s.w.Call(s.student, http.MethodGet, marks, nil); len(results(page)) != 1 {
		t.Errorf("the removed bookmark is gone: %v", page)
	}
}

func TestALearnerHighlightsTextInABook(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Changing Earth", "content_type": "textbook", "external_url": "https://example.org/earth", "visibility_scope": "institution", "owner_institution": s.school}))
	marks := itemsURL + id + "/highlights/"
	box := []any{[]any{0.1, 0.2, 0.5, 0.03}}

	if code, _ := s.w.Call(s.outsider, http.MethodPost, marks, map[string]any{"page": 4, "quote": "Plates move", "color": "yellow", "rects": box}); code != http.StatusNotFound {
		t.Errorf("someone who can't see the book: %d", code)
	}
	for name, body := range map[string]map[string]any{
		"no words":                   {"page": 4, "quote": "  ", "color": "yellow", "rects": box},
		"no page":                    {"quote": "Plates move", "color": "yellow", "rects": box},
		"a colour Maple doesn't use": {"page": 4, "quote": "Plates move", "color": "purple", "rects": box},
		"no boxes":                   {"page": 4, "quote": "Plates move", "color": "yellow", "rects": []any{}},
		"off the page":               {"page": 4, "quote": "Plates move", "color": "yellow", "rects": []any{[]any{0.9, 0.2, 0.5, 0.03}}},
		"a box of three":             {"page": 4, "quote": "Plates move", "color": "yellow", "rects": []any{[]any{0.1, 0.2, 0.5}}},
		"too many words":             {"page": 4, "quote": strings.Repeat("a", maxQuoteChars+1), "color": "yellow", "rects": box},
	} {
		if code, _ := s.w.Call(s.student, http.MethodPost, marks, body); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}

	code, first := s.w.Call(s.student, http.MethodPost, marks, map[string]any{"page": 4, "quote": "  Tectonic plates move.  ", "color": "green", "rects": []any{[]any{0.1, 0.2, 0.5, 0.03}, []any{0.1, 0.24, 0.2, 0.03}}})
	if code != http.StatusCreated || first["page"] != float64(4) || first["quote"] != "Tectonic plates move." || first["color"] != "green" || first["created_at"] == nil {
		t.Fatalf("highlight: %d %v", code, first)
	}
	if rects, _ := first["rects"].([]any); len(rects) != 2 {
		t.Fatalf("the highlight keeps where it is on the page: %v", first)
	}
	_, _ = s.w.Call(s.student, http.MethodPost, marks, map[string]any{"page": 2, "quote": "Earth has layers.", "color": "yellow", "rects": box})
	_, _ = s.w.Call(s.colleague, http.MethodPost, marks, map[string]any{"page": 4, "quote": "A teacher's own", "color": "blue", "rects": box})

	_, page := s.w.Call(s.student, http.MethodGet, marks, nil)
	got := results(page)
	if len(got) != 2 || got[0]["page"] != float64(2) || got[1]["page"] != float64(4) {
		t.Fatalf("a learner sees only their own highlights, by page: %v", page)
	}

	one := highlightsURL + idOf(first) + "/"
	if code, _ := s.w.Call(s.colleague, http.MethodDelete, one, nil); code != http.StatusNotFound {
		t.Errorf("someone else can't remove a highlight: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodDelete, one, nil); code != http.StatusNoContent {
		t.Fatalf("remove a highlight: %d", code)
	}
	if _, page = s.w.Call(s.student, http.MethodGet, marks, nil); len(results(page)) != 1 {
		t.Errorf("the removed highlight is gone: %v", page)
	}
}

func TestANoteChangedOnAnotherDeviceIsNotOverwritten(t *testing.T) {
	s := newShelf(t)
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Changing Earth", "content_type": "textbook", "external_url": "https://example.org/earth", "visibility_scope": "institution", "owner_institution": s.school}))
	_, note := s.w.Call(s.student, http.MethodPost, itemsURL+id+"/notes/", map[string]any{"page": 4, "body": "Plates move."})
	url := notesURL + idOf(note) + "/"

	if code, got := s.w.Call(s.student, http.MethodPatch, url, map[string]any{"body": "Laptop", "was": "Plates move."}); code != http.StatusOK {
		t.Fatalf("the first device: %d %v", code, got)
	}
	code, got := s.w.Call(s.student, http.MethodPatch, url, map[string]any{"body": "Phone", "was": "Plates move."})
	if code != http.StatusConflict || got["code"] != "changed" || got["current"] != "Laptop" {
		t.Fatalf("the second device is told what the note says now: %d %v", code, got)
	}
	if code, got := s.w.Call(s.colleague, http.MethodPatch, url, map[string]any{"body": "Mine", "was": "Plates move."}); code != http.StatusNotFound || got["current"] != nil {
		t.Errorf("someone else learns nothing about the note: %d %v", code, got)
	}
	if code, got := s.w.Call(s.student, http.MethodPatch, url, map[string]any{"body": "Phone", "was": "Laptop"}); code != http.StatusOK || got["body"] != "Phone" {
		t.Errorf("saved once the learner has seen the other: %d %v", code, got)
	}
}
