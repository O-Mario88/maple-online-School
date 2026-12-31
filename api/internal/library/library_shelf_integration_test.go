package library

import (
	"context"
	"net/http"
	"testing"
)

const shelfURL = "/api/v1/library/shelf/"

func TestAnItemCarriesItsUsageAndWhetherTheReaderSavedIt(t *testing.T) {
	s := newShelf(t)
	ctx := context.Background()
	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Changing Earth", "content_type": "textbook", "external_url": "https://example.org/earth", "visibility_scope": "institution", "owner_institution": s.school}))
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO library_item_brought_forward (item_id, views, month_views, likes, comments, rating)
		VALUES ($1::uuid, 1200, 40, 80, 9, 4.7)`, id); err != nil {
		t.Fatal(err)
	}
	if code, res := s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": id, "completion": 10, "position": 1, "new_visit": true}); code != http.StatusOK {
		t.Fatalf("progress: %d %v", code, res)
	}

	_, item := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil)
	if item["views"] != float64(1201) || item["views_this_month"] != float64(41) || item["likes"] != float64(80) || item["comments"] != float64(9) || item["rating"] != 4.7 || item["saved"] != false {
		t.Fatalf("the item's figures, from before and recorded since: %v", item)
	}

	save := itemsURL + id + "/save/"
	if code, _ := s.w.Call(s.outsider, http.MethodPut, save, nil); code != http.StatusNotFound {
		t.Errorf("someone who can't see the book can't save it: %d", code)
	}
	for range 2 {
		if code, res := s.w.Call(s.student, http.MethodPut, save, nil); code != http.StatusOK || res["saved"] != true {
			t.Fatalf("add to My Books: %d %v", code, res)
		}
	}
	if _, item = s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil); item["saved"] != true {
		t.Errorf("the saved book says so: %v", item["saved"])
	}
	if _, item = s.w.Call(s.colleague, http.MethodGet, itemsURL+id+"/", nil); item["saved"] != false {
		t.Errorf("only for the one who saved it: %v", item["saved"])
	}
	if code, res := s.w.Call(s.student, http.MethodDelete, save, nil); code != http.StatusOK || res["saved"] != false {
		t.Fatalf("remove from My Books: %d %v", code, res)
	}
	if _, item = s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil); item["saved"] != false {
		t.Errorf("the removed book says so: %v", item["saved"])
	}
}

func TestALearnersShelfCountsTheirBooksMarksNotesAndFinishedReading(t *testing.T) {
	s := newShelf(t)
	ctx := context.Background()
	add := func(title string) string {
		return idOf(s.add(t, s.teacher, map[string]any{"title": title, "content_type": "textbook", "external_url": "https://example.org/" + title, "visibility_scope": "institution", "owner_institution": s.school, "subject": s.biology}))
	}
	reading, finished := add("cells"), add("tissues")
	class := s.w.Class(s.school, s.teacher)
	if _, err := s.w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $2 WHERE id = $1`, class, s.s1); err != nil {
		t.Fatal(err)
	}
	s.w.Enrol(class, s.student)
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO library_subject_brought_forward (subject_id, resources, position) VALUES ($1, 900, 2)
		ON CONFLICT (subject_id) DO UPDATE SET resources = 900, position = 2`, s.biology); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = s.w.Pool.Exec(context.Background(), `UPDATE library_subject_brought_forward SET resources = 0 WHERE subject_id = $1`, s.biology)
	})

	_, _ = s.w.Call(s.student, http.MethodPut, itemsURL+reading+"/save/", nil)
	_, _ = s.w.Call(s.student, http.MethodPut, itemsURL+reading+"/bookmarks/3/", nil)
	_, _ = s.w.Call(s.student, http.MethodPut, itemsURL+reading+"/bookmarks/8/", nil)
	_, _ = s.w.Call(s.student, http.MethodPost, itemsURL+reading+"/notes/", map[string]any{"page": 3, "body": "Cells make tissues."})
	_, _ = s.w.Call(s.student, http.MethodPost, itemsURL+reading+"/highlights/", map[string]any{"page": 3, "quote": "the cell", "color": "yellow", "rects": []any{[]any{0.1, 0.2, 0.5, 0.03}}})
	_, _ = s.w.Call(s.colleague, http.MethodPut, itemsURL+finished+"/save/", nil)
	_, _ = s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": reading, "completion": 40, "position": 3, "new_visit": true})
	_, _ = s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": finished, "completion": 0, "position": 9, "new_visit": true})
	_, _ = s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": finished, "completion": 100, "position": 9, "finished": true})

	code, shelf := s.w.Call(s.student, http.MethodGet, shelfURL, nil)
	if code != http.StatusOK || shelf["saved"] != float64(1) || shelf["bookmarks"] != float64(2) || shelf["notes"] != float64(2) || shelf["recently_viewed"] != float64(2) {
		t.Fatalf("the learner's own books, bookmarks, notes and highlights, and what they opened lately: %d %v", code, shelf)
	}
	if levels, _ := shelf["levels"].([]any); len(levels) != 1 || levels[0] != "S1" {
		t.Errorf("the class levels of the learner's classes: %v", shelf["levels"])
	}
	done, _ := shelf["finished"].([]any)
	if len(done) != 1 || done[0].(map[string]any)["item"] != finished || done[0].(map[string]any)["finished_at"] == nil {
		t.Errorf("the reading they finished: %v", shelf["finished"])
	}
	subjects, _ := shelf["subjects"].([]any)
	var biology map[string]any
	for _, x := range subjects {
		if m := x.(map[string]any); m["name"] == "Biology" {
			biology = m
		}
	}
	if biology == nil || biology["brought_forward"] != float64(900) || biology["position"] != float64(2) {
		t.Errorf("a subject's resources from before: %v", subjects)
	}
}
