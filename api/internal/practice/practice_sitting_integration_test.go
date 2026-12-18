package practice

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"testing"
)

// described gives a stored paper the curriculum, class, sections, teacher, video still and a walkthrough on
// question 2 that the exam simulator's design names it by.
func (p practiceWorld) described(id int64) {
	p.w.T.Helper()
	ctx := context.Background()
	if _, err := p.w.Pool.Exec(ctx, `UPDATE practice_papers SET curriculum = 'Uganda NCDC', class_level = 'S4',
		  sections = '[{"key": "A", "title": "Section A", "questions": 3, "marks": 1}, {"key": "B", "title": "Section B", "questions": 12, "marks": 4}]',
		  teacher_name = 'Ms. Nakato', video_asset = 'testpractice/triangle.png'
		WHERE id = $1`, id); err != nil {
		p.w.T.Fatal(err)
	}
	if _, err := p.w.Pool.Exec(ctx, `UPDATE practice_questions SET walkthrough = '{"seconds": 134, "caption": "So AC squared.", "board": true}'
		WHERE paper_id = $1 AND n = 2`, id); err != nil {
		p.w.T.Fatal(err)
	}
}

func strs(v any) []string {
	raw, _ := v.([]any)
	out := make([]string, 0, len(raw))
	for _, x := range raw {
		s, _ := x.(string)
		out = append(out, s)
	}
	return out
}

func TestAPaperIsNamedByItsCurriculumClassAndSectionsWithItsTeachersWalkthroughs(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)
	p.described(id)

	code, body := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	if code != http.StatusOK {
		t.Fatalf("paper: %d %v", code, body)
	}
	if got := strs(body["crumbs"]); !reflect.DeepEqual(got, []string{"Uganda NCDC", "UNEB UCE", "S4 Mathematics", "2023 Paper 1"}) {
		t.Errorf("crumbs: %v", got)
	}
	if got := strs(body["phone_crumbs"]); !reflect.DeepEqual(got, []string{"NCDC · UNEB UCE", "S4 Math 2023"}) {
		t.Errorf("phone crumbs: %v", got)
	}
	if body["heading"] != "UNEB UCE Mathematics · 2023 Paper 1" || body["phone_heading"] != "UCE Math · 2023 Paper 1" {
		t.Errorf("headings: %v / %v", body["heading"], body["phone_heading"])
	}
	sections, _ := body["sections"].([]any)
	if len(sections) != 2 {
		t.Fatalf("sections: %v", body["sections"])
	}
	b := sections[1].(map[string]any)
	if b["key"] != "B" || b["title"] != "Section B" || b["questions"] != float64(12) || b["marks"] != float64(4) {
		t.Errorf("section B: %v", b)
	}
	if body["teacher"] != "Ms. Nakato" || body["video_url"] == nil {
		t.Errorf("teacher and video: %v %v", body["teacher"], body["video_url"])
	}
	// The walkthroughs open with the solutions, once the questions are answered.
	for n := 1; n <= 2; n++ {
		p.w.Call(p.learner, http.MethodPost, fmt.Sprintf("%s%d/answers/", listURL, id), map[string]any{"n": n, "option": 2})
	}
	_, body = p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	questions := body["questions"].([]any)
	solution := func(i int) map[string]any { return questions[i].(map[string]any)["solution"].(map[string]any) }
	if w := solution(0)["walkthrough"]; w != nil {
		t.Errorf("question 1 has no walkthrough: %v", w)
	}
	w, _ := solution(1)["walkthrough"].(map[string]any)
	if w["seconds"] != float64(134) || w["caption"] != "So AC squared." || w["board"] != true {
		t.Errorf("question 2's walkthrough: %v", w)
	}
}

func TestAPaperWithoutACurriculumKeepsItsPastPapersNames(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)

	_, body := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	if got := strs(body["crumbs"]); !reflect.DeepEqual(got, []string{"Past Papers", "UCE Mathematics", "2023 Paper 1", "Section A"}) {
		t.Errorf("crumbs: %v", got)
	}
	if got := strs(body["phone_crumbs"]); !reflect.DeepEqual(got, []string{"Past Papers", "UCE Math 2023"}) {
		t.Errorf("phone crumbs: %v", got)
	}
	if body["heading"] != "UCE Mathematics - 2023 Paper 1" || body["phone_heading"] != "UCE Math - 2023 Paper 1" {
		t.Errorf("headings: %v / %v", body["heading"], body["phone_heading"])
	}
	sections, _ := body["sections"].([]any)
	if len(sections) != 1 {
		t.Fatalf("one section: %v", body["sections"])
	}
	a := sections[0].(map[string]any)
	if a["key"] != "Section A" || a["title"] != "Section A" || a["questions"] != float64(3) || a["marks"] != float64(1) {
		t.Errorf("the section: %v", a)
	}
	if body["teacher"] != nil || body["video_url"] != nil || body["resume"] != nil {
		t.Errorf("no teacher, video or sitting: %v %v %v", body["teacher"], body["video_url"], body["resume"])
	}
}

func TestALearnerPicksUpTheSittingTheyLeftWhereTheyLeftIt(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 3, true)
	other := p.student("other-student", p.w.School("Other School"))
	url := fmt.Sprintf("%s%d/", listURL, id)

	left := map[string]any{"answers": map[string]int{"1": 2}, "completed": false, "current": 2, "flagged": []int{1}, "seconds_left": 4000}
	if code, body := p.w.Call(p.learner, http.MethodPost, url+"attempts/", left); code != http.StatusCreated {
		t.Fatalf("leave part-way: %d %v", code, body)
	}
	_, body := p.w.Call(p.learner, http.MethodGet, url, nil)
	resume, _ := body["resume"].(map[string]any)
	if resume == nil || resume["current"] != float64(2) || resume["seconds_left"] != float64(4000) ||
		!reflect.DeepEqual(resume["answers"], map[string]any{"1": float64(2)}) || !reflect.DeepEqual(resume["flagged"], []any{float64(1)}) {
		t.Errorf("the sitting to pick up: %v", body["resume"])
	}
	if _, theirs := p.w.Call(other, http.MethodGet, url, nil); theirs["resume"] != nil {
		t.Errorf("another learner has no sitting here: %v", theirs["resume"])
	}

	for name, bad := range map[string]map[string]any{
		"a question past the paper": {"answers": map[string]int{"1": 2}, "completed": false, "current": 4},
		"a flag off the paper":      {"answers": map[string]int{"1": 2}, "completed": false, "flagged": []int{9}},
		"more time than allowed":    {"answers": map[string]int{"1": 2}, "completed": false, "seconds_left": 90*60 + 1},
		"time below nothing":        {"answers": map[string]int{"1": 2}, "completed": false, "seconds_left": -1},
	} {
		if code, _ := p.w.Call(p.learner, http.MethodPost, url+"attempts/", bad); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d", name, code)
		}
	}

	if code, _ := p.w.Call(p.learner, http.MethodPost, url+"attempts/", map[string]any{"answers": map[string]int{"1": 2, "2": 2}, "completed": true}); code != http.StatusCreated {
		t.Fatalf("submit: %d", code)
	}
	if _, after := p.w.Call(p.learner, http.MethodGet, url, nil); after["resume"] != nil {
		t.Errorf("a submitted paper starts afresh: %v", after["resume"])
	}
}
