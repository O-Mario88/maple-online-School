package teachercourses_test

import (
	"fmt"
	"net/http"
	"testing"
)

// cover is the start of a PNG image, enough for Maple to know it as one.
var cover = append([]byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), make([]byte, 64)...)

func TestACourseKeepsItsPricingAccessCompletionAndCover(t *testing.T) {
	s := setup(t)
	c, _ := s.firstLesson(t)
	path := fmt.Sprintf("%d/", c)

	for _, bad := range []map[string]any{
		{"price_kind": "once", "price_ugx": 0},
		{"price_kind": "lease"},
		{"access": "forever"},
		{"enrol": "everyone"},
		{"video_done": 50},
		{"quiz_pass": 0},
		{"certificate": "gold"},
	} {
		s.call(t, s.teacher, http.MethodPatch, path, bad, http.StatusBadRequest)
	}
	got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"price_kind": "once", "price_ugx": 45000, "access": "term",
		"enrol": "my_classes", "video_done": 100, "quiz_pass": 70, "certificate": "final_quiz"}, http.StatusOK)
	if got["price_kind"] != "once" || got["price_ugx"] != 45000.0 || got["access"] != "term" || got["enrol"] != "my_classes" ||
		got["video_done"] != 100.0 || got["quiz_pass"] != 70.0 || got["certificate"] != "final_quiz" {
		t.Fatalf("pricing, access and completion: %v", got)
	}
	if got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"price_kind": "free"}, http.StatusOK); got["price_ugx"] != 0.0 {
		t.Fatalf("a free course has no price: %v", got)
	}

	_, pdf := s.upload(t, s.teacher, c, "worksheet.pdf", worksheet, nil)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": id(t, pdf)}, http.StatusBadRequest)
	_, png := s.upload(t, s.teacher, c, "cover.png", cover, map[string]string{"listed": "false"})
	got = s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": id(t, png)}, http.StatusOK)
	if got["cover_file_id"] != float64(id(t, png)) || got["cover_url"] == nil {
		t.Fatalf("the cover: %v", got)
	}
	if checks, _ := got["checks"].(map[string]any); checks["cover"] != true {
		t.Fatalf("the cover check: %v", got["checks"])
	}
	if got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": 0}, http.StatusOK); got["cover_file_id"] != nil || got["cover_url"] != nil {
		t.Fatalf("the cover is taken off: %v", got)
	}
}

func TestPublishingChecksTheCourseAndListsItInTheCatalogue(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	path := fmt.Sprintf("%d/", c)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "O-Level Mathematics", "board": "O-Level (Cambridge)",
		"subject": "Mathematics", "price_kind": "once", "price_ugx": 45000}, http.StatusOK)

	checks, _ := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)["checks"].(map[string]any)
	if checks["lessons"] != 1.0 || checks["without_content"] != 1.0 || checks["without_notes"] != 1.0 || checks["cover"] != false ||
		checks["priced"] != true || checks["ready"] != false {
		t.Fatalf("a new course's checks: %v", checks)
	}
	s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusConflict) // its lesson has no content yet

	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), map[string]any{"blocks": placeValueBlocks}, http.StatusOK)
	s.call(t, s.other, http.MethodPost, path+"publish/", nil, http.StatusNotFound)
	published := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if published["status"] != "published" || published["published_at"] == nil || published["item_id"] == nil {
		t.Fatalf("the published course: %v", published)
	}
	item := int64(published["item_id"].(float64))

	type listing struct {
		kind, title, board, subject string
		price                       int64
		teacher                     int64
		listed                      bool
	}
	read := func() listing {
		var l listing
		if err := s.Pool.QueryRow(t.Context(), `SELECT kind, title, board, subject, price_ugx, teacher_id, published FROM catalogue_items WHERE id = $1`, item).
			Scan(&l.kind, &l.title, &l.board, &l.subject, &l.price, &l.teacher, &l.listed); err != nil {
			t.Fatal(err)
		}
		return l
	}
	if got := read(); got != (listing{"course", "O-Level Mathematics", "O-Level (Cambridge)", "Mathematics", 45000, s.teacher, true}) {
		t.Fatalf("the catalogue item: %+v", got)
	}

	// Publishing again updates the same item; a course only for the teacher's classes isn't listed.
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "O-Level Mathematics: Complete", "enrol": "my_classes"}, http.StatusOK)
	again := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if again["item_id"] != float64(item) {
		t.Fatalf("the same item: %v", again)
	}
	if got := read(); got.title != "O-Level Mathematics: Complete" || got.listed {
		t.Fatalf("the updated item: %+v", got)
	}
	if mine := list(t, s.call(t, s.teacher, http.MethodGet, "", nil, http.StatusOK)["courses"]); mine[0]["status"] != "published" {
		t.Fatalf("the list shows it published: %v", mine)
	}
}
