package library

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Study collections (Edwin's library audit, section 7): a reader groups the books they can see under names of their
// own, such as "UCE revision". Only the owner sees, renames or changes a collection.

const collectionsURL = "/api/v1/library/collections/"

func TestAReaderMakesRenamesFillsAndDeletesTheirOwnCollection(t *testing.T) {
	s := newShelf(t)
	book := func(title string) string {
		return idOf(s.add(t, s.teacher, map[string]any{"title": title, "content_type": "textbook", "external_url": "https://example.org/" + title, "visibility_scope": "institution", "owner_institution": s.school}))
	}
	cells, tissues := book("cells"), book("tissues")

	code, made := s.w.Call(s.student, http.MethodPost, collectionsURL, map[string]any{"name": "  UCE revision  "})
	if code != http.StatusCreated || made["name"] != "UCE revision" {
		t.Fatalf("make a collection: %d %v", code, made)
	}
	one := fmt.Sprintf("%s%v/", collectionsURL, made["id"])
	if code, res := s.w.Call(s.student, http.MethodPost, collectionsURL, map[string]any{"name": "uce Revision"}); code != http.StatusConflict {
		t.Errorf("a second collection with the same name: %d %v", code, res)
	}
	for _, name := range []string{"", "   ", strings.Repeat("x", 61)} {
		if code, _ := s.w.Call(s.student, http.MethodPost, collectionsURL, map[string]any{"name": name}); code != http.StatusBadRequest {
			t.Errorf("name %q: %d", name, code)
		}
	}

	for range 2 {
		if code, res := s.w.Call(s.student, http.MethodPut, one+"items/"+cells+"/", nil); code != http.StatusOK {
			t.Fatalf("add a book: %d %v", code, res)
		}
	}
	_, _ = s.w.Call(s.student, http.MethodPut, one+"items/"+tissues+"/", nil)
	if code, _ := s.w.Call(s.student, http.MethodPut, one+"items/00000000-0000-0000-0000-000000000000/", nil); code != http.StatusNotFound {
		t.Errorf("a book the reader can't see: %d", code)
	}
	if code, _ := s.w.Call(s.colleague, http.MethodPut, one+"items/"+cells+"/", nil); code != http.StatusNotFound {
		t.Errorf("someone else's collection can't be filled: %d", code)
	}

	code, list := s.w.Call(s.student, http.MethodGet, collectionsURL, nil)
	results, _ := list["results"].([]any)
	if code != http.StatusOK || len(results) != 1 {
		t.Fatalf("the reader's collections: %d %v", code, list)
	}
	first := results[0].(map[string]any)
	items, _ := first["items"].([]any)
	if first["name"] != "UCE revision" || len(items) != 2 || items[0] != tissues || items[1] != cells {
		t.Errorf("the collection lists its books, latest first, once each: %v", first)
	}
	if _, other := s.w.Call(s.colleague, http.MethodGet, collectionsURL, nil); other["count"] != float64(0) {
		t.Errorf("another reader sees none of them: %v", other)
	}

	if code, res := s.w.Call(s.student, http.MethodPatch, one, map[string]any{"name": "Mock exams"}); code != http.StatusOK || res["name"] != "Mock exams" {
		t.Errorf("rename: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.colleague, http.MethodPatch, one, map[string]any{"name": "Mine now"}); code != http.StatusNotFound {
		t.Errorf("someone else can't rename it: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodDelete, one+"items/"+cells+"/", nil); code != http.StatusOK {
		t.Errorf("take a book out: %d", code)
	}
	if _, list = s.w.Call(s.student, http.MethodGet, collectionsURL, nil); len(list["results"].([]any)[0].(map[string]any)["items"].([]any)) != 1 {
		t.Errorf("one book left: %v", list)
	}
	if code, _ := s.w.Call(s.colleague, http.MethodDelete, one, nil); code != http.StatusNotFound {
		t.Errorf("someone else can't delete it: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodDelete, one, nil); code != http.StatusNoContent {
		t.Errorf("delete: %d", code)
	}
	if _, list = s.w.Call(s.student, http.MethodGet, collectionsURL, nil); list["count"] != float64(0) {
		t.Errorf("the deleted collection is gone: %v", list)
	}
}

func TestAReaderHasAtMostThirtyCollections(t *testing.T) {
	s := newShelf(t)
	for i := range maxCollections {
		if code, res := s.w.Call(s.student, http.MethodPost, collectionsURL, map[string]any{"name": fmt.Sprintf("List %d", i)}); code != http.StatusCreated {
			t.Fatalf("collection %d: %d %v", i, code, res)
		}
	}
	if code, res := s.w.Call(s.student, http.MethodPost, collectionsURL, map[string]any{"name": "One more"}); code != http.StatusConflict || res["code"] != "too_many" {
		t.Errorf("past the limit: %d %v", code, res)
	}
}
