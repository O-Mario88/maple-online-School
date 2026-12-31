package teachercourses_test

import (
	"fmt"
	"net/http"
	"testing"
)

// firstLesson starts a course and gives its id and its first lesson's.
func (s world) firstLesson(t *testing.T) (course, lesson int64) {
	t.Helper()
	c := s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": "O-Level Mathematics"}, http.StatusCreated)
	return id(t, c), id(t, list(t, list(t, c["modules"])[0]["lessons"])[0])
}

var placeValueBlocks = []map[string]any{
	{"kind": "video", "title": "Place Value and Rounding", "seconds": 755, "marks": []map[string]any{
		{"at": 165, "label": "Understanding place value", "kind": "concept"},
		{"at": 0, "label": "Introduction", "kind": "intro"},
	}},
	{"kind": "text", "title": "Key Concepts and Examples"},
	{"kind": "quiz", "title": "Check Your Understanding"},
	{"kind": "link", "title": "Place value chart", "url": "https://example.org/chart"},
}

func TestALessonKeepsItsSettingsNotesBlocksAndQuestions(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	path := fmt.Sprintf("lessons/%d/", l)

	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"type": "podcast"}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"minutes": 601}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "Video: Place Value and Rounding", "type": "video", "minutes": 12,
		"done_rule": "watch_all", "downloads": false, "comments": true, "in_nav": true, "notes": "Place value tells us what each digit is worth."}, http.StatusOK)

	s.call(t, s.teacher, http.MethodPut, path+"blocks/", map[string]any{"blocks": []map[string]any{{"kind": "hologram", "title": "x"}}}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPut, path+"blocks/", map[string]any{"blocks": []map[string]any{
		{"kind": "video", "title": "Too long", "seconds": 60, "marks": []map[string]any{{"at": 61, "label": "After the end", "kind": "summary"}}},
	}}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPut, path+"blocks/", map[string]any{"blocks": placeValueBlocks}, http.StatusOK)

	s.call(t, s.teacher, http.MethodPut, path+"questions/", map[string]any{"questions": []map[string]any{{"question": "What is 7 worth?", "answer": " "}}}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPut, path+"questions/", map[string]any{"questions": []map[string]any{
		{"question": "What is the value of 7 in 347,892?", "answer": "7,000"},
		{"question": "Round 347,892 to the nearest thousand.", "answer": "348,000"},
	}}, http.StatusOK)

	got := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)
	if got["title"] != "Video: Place Value and Rounding" || got["type"] != "video" || got["minutes"] != 12.0 || got["done_rule"] != "watch_all" ||
		got["downloads"] != false || got["notes"] != "Place value tells us what each digit is worth." {
		t.Fatalf("the lesson's settings: %v", got)
	}
	blocks := list(t, got["blocks"])
	if len(blocks) != 4 || blocks[0]["kind"] != "video" || blocks[0]["seconds"] != 755.0 || blocks[3]["url"] != "https://example.org/chart" {
		t.Fatalf("the blocks in order: %v", blocks)
	}
	if marks := list(t, blocks[0]["marks"]); len(marks) != 2 || marks[0]["label"] != "Introduction" || marks[1]["at"] != 165.0 {
		t.Fatalf("the video's timestamps in time order: %v", marks)
	}
	if qs := list(t, got["questions"]); len(qs) != 2 || qs[1]["answer"] != "348,000" {
		t.Fatalf("the questions: %v", qs)
	}
	// The course counts each lesson's questions, as Quizzes & Assessments shows them.
	course := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK)
	if ref := list(t, list(t, course["modules"])[0]["lessons"])[0]; ref["questions"] != 2.0 {
		t.Fatalf("the lesson's question count: %v", ref)
	}
	// Studio's review previews the course's first video and its first question.
	if pv, _ := course["preview"].(map[string]any); pv["seconds"] != 755.0 || pv["poster_url"] != nil {
		t.Fatalf("the course's preview: %v", course["preview"])
	}
	if q, _ := course["sample_question"].(map[string]any); q["question"] != "What is the value of 7 in 347,892?" || q["answer"] != "7,000" || len(list(t, q["options"])) != 0 {
		t.Fatalf("the course's sample question: %v", course["sample_question"])
	}

	// Saving the blocks again replaces them.
	s.call(t, s.teacher, http.MethodPut, path+"blocks/", map[string]any{"blocks": placeValueBlocks[1:2]}, http.StatusOK)
	if blocks := list(t, s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)["blocks"]); len(blocks) != 1 {
		t.Fatalf("the blocks were replaced: %v", blocks)
	}

	// A save that leaves its list out is a mistake, not an empty lesson: nothing is taken away.
	for _, list := range []string{path + "blocks/", path + "questions/", fmt.Sprintf("%d/objectives/", c)} {
		s.call(t, s.teacher, http.MethodPut, list, map[string]any{}, http.StatusBadRequest)
	}
	if kept := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK); len(list(t, kept["blocks"])) != 1 || len(list(t, kept["questions"])) != 2 {
		t.Fatalf("the lesson keeps what it had: %v", kept)
	}
	s.call(t, s.teacher, http.MethodPut, path+"blocks/", map[string]any{"blocks": []any{}}, http.StatusOK) // taking them all out is a choice

	s.call(t, s.other, http.MethodGet, path, nil, http.StatusNotFound)
	s.call(t, s.other, http.MethodPut, path+"blocks/", map[string]any{"blocks": placeValueBlocks}, http.StatusNotFound)
	s.call(t, s.other, http.MethodPut, path+"questions/", map[string]any{"questions": []map[string]any{}}, http.StatusNotFound)
}

func TestACourseKeepsItsObjectivesAndADuplicateCopiesTheContent(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	path := fmt.Sprintf("%d/objectives/", c)
	s.call(t, s.teacher, http.MethodPut, path, map[string]any{"objectives": []string{"Read and write whole numbers up to millions", ""}}, http.StatusBadRequest)
	s.call(t, s.teacher, http.MethodPut, path, map[string]any{"objectives": []string{
		"Read and write whole numbers up to millions", "Round numbers to the nearest 10, 100 and 1,000"}}, http.StatusOK)
	s.call(t, s.other, http.MethodPut, path, map[string]any{"objectives": []string{"Mine"}}, http.StatusNotFound)

	course := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK)
	if fmt.Sprint(course["objectives"]) != "[Read and write whole numbers up to millions Round numbers to the nearest 10, 100 and 1,000]" {
		t.Fatalf("the objectives: %v", course["objectives"])
	}

	s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("lessons/%d/", l), map[string]any{"notes": "Notes to copy."}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), map[string]any{"blocks": placeValueBlocks}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/questions/", l), map[string]any{"questions": []map[string]any{{"question": "Q", "answer": "A"}}}, http.StatusOK)

	dup := s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/duplicate/", c), nil, http.StatusCreated)
	if fmt.Sprint(dup["objectives"]) != fmt.Sprint(course["objectives"]) {
		t.Fatalf("the copy's objectives: %v", dup["objectives"])
	}
	copied := id(t, list(t, list(t, dup["modules"])[0]["lessons"])[0])
	lesson := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("lessons/%d/", copied), nil, http.StatusOK)
	blocks := list(t, lesson["blocks"])
	if lesson["notes"] != "Notes to copy." || len(blocks) != 4 || len(list(t, blocks[0]["marks"])) != 2 || len(list(t, lesson["questions"])) != 1 {
		t.Fatalf("the copied lesson: %v", lesson)
	}
}
