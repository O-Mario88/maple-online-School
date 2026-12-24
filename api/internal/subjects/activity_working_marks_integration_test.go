package subjects

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// handsIn has learner hand in the activity with this answer, and answers with their attempt.
func (fw followUpWorld) handsIn(t *testing.T, learner, activity int64, response string) int64 {
	t.Helper()
	draft := map[string]any{"plan": "Count first.", "response": response, "evidence": map[string]any{
		"data_calculations":    map[string]string{"text": "600 ÷ 40 = 15"},
		"recommended_solution": map[string]string{"text": "Share by size."}}}
	path := fmt.Sprintf("activities/%d/attempt/", activity)
	if code, body := fw.as(learner, http.MethodPut, path, draft); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	code, view := fw.as(learner, http.MethodPost, path+"submit/", nil)
	if code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, view)
	}
	return num(view["attempt"].(map[string]any)["id"])
}

// On the working of handed-in work a teacher highlights a line, ticks or crosses it, and comments on it (Edwin's
// design of 24 December 2026: "Preserve the original submission underneath all annotations"). The marks are kept
// apart from the learner's work, which never changes, and belong to the hand-in they were made on.
func TestATeacherMarksALineOfWorkingWithoutChangingTheLearnersWords(t *testing.T) {
	fw := newFollowUpWorld(t)
	answer := "Shares by size.\n600 ÷ 40 = 15\n\n  15 × 6 = 80  "
	attempt := fw.handsIn(t, fw.learner, fw.source, answer)
	work := fmt.Sprintf("attempts/%d/", attempt)
	lines := func(view map[string]any) []map[string]any { return list(view["working"]) }
	read := func() map[string]any {
		t.Helper()
		code, view := fw.staff(fw.teacher2, http.MethodGet, work, nil)
		if code != http.StatusOK {
			t.Fatalf("the teacher's read = %d %v", code, view)
		}
		return view
	}

	// The working is the answer line by line, blank lines left out, each unmarked.
	got := lines(read())
	if len(got) != 3 || got[0]["text"] != "Shares by size." || got[2]["text"] != "15 × 6 = 80" || got[1]["part"] != "response" || num(got[2]["line"]) != 2 {
		t.Fatalf("the working's lines = %v", got)
	}
	for _, l := range got {
		if l["highlighted"] != false || l["mark"] != nil || len(list(l["comments"])) != 0 || l["task"] != nil {
			t.Errorf("an unmarked line = %v", l)
		}
	}

	mark := func(user int64, body map[string]any) (int, map[string]any) {
		return fw.staff(user, http.MethodPut, work+"working/", body)
	}
	comment := func(user int64, body map[string]any) (int, map[string]any) {
		return fw.staff(user, http.MethodPost, work+"working/comments/", body)
	}
	code, view := mark(fw.teacher2, map[string]any{"part": "response", "line": 2, "highlighted": true, "mark": "cross"})
	if code != http.StatusOK {
		t.Fatalf("mark a line = %d %v", code, view)
	}
	if l := lines(view)[2]; l["highlighted"] != true || l["mark"] != "cross" {
		t.Errorf("the marked line = %v", l)
	}
	if l := lines(view)[1]; l["highlighted"] != false || l["mark"] != nil {
		t.Errorf("a line beside the marked one = %v", l)
	}
	code, view = comment(fw.teacher2, map[string]any{"part": "response", "line": 2, "text": "  Fifteen sixes are ninety. "})
	if code != http.StatusCreated {
		t.Fatalf("comment on a line = %d %v", code, view)
	}
	var teacher string
	if err := fw.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, fw.teacher2).Scan(&teacher); err != nil {
		t.Fatal(err)
	}
	notes := list(lines(view)[2]["comments"])
	if len(notes) != 1 || notes[0]["text"] != "Fifteen sixes are ninety." || notes[0]["author_name"] != teacher || notes[0]["written_at"] == nil {
		t.Errorf("the line's comments = %v", notes)
	}

	// A mark is changed or cleared; the comment stays.
	code, view = mark(fw.teacher2, map[string]any{"part": "response", "line": 2, "highlighted": false, "mark": nil})
	if l := lines(view)[2]; code != http.StatusOK || l["highlighted"] != false || l["mark"] != nil || len(list(l["comments"])) != 1 {
		t.Errorf("a cleared mark = %d %v", code, l)
	}
	code, view = mark(fw.teacher2, map[string]any{"part": "response", "line": 0, "highlighted": false, "mark": "tick"})
	if l := lines(view)[0]; code != http.StatusOK || l["mark"] != "tick" {
		t.Errorf("a tick = %d %v", code, l)
	}

	// What is refused.
	for name, body := range map[string]map[string]any{
		"a line the working does not have": {"part": "response", "line": 3, "highlighted": true, "mark": nil},
		"a part the work does not have":    {"part": "solve.0", "line": 0, "highlighted": true, "mark": nil},
		"a part by another name":           {"part": "plan", "line": 0, "highlighted": true, "mark": nil},
		"a mark that is neither":           {"part": "response", "line": 0, "highlighted": false, "mark": "star"},
	} {
		if code, out := mark(fw.teacher2, body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	for name, text := range map[string]string{"an empty comment": "   ", "a comment too long": strings.Repeat("a", 501)} {
		if code, out := comment(fw.teacher2, map[string]any{"part": "response", "line": 0, "text": text}); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	if code, out := mark(fw.outsider, map[string]any{"part": "response", "line": 0, "highlighted": true, "mark": nil}); code != http.StatusNotFound {
		t.Errorf("another school's teacher marking a line = %d %v", code, out)
	}
	if code, out := comment(fw.learner, map[string]any{"part": "response", "line": 0, "text": "Mine."}); code != http.StatusNotFound {
		t.Errorf("the learner commenting on their own working = %d %v", code, out)
	}

	// The learner's words are as they were handed in, and the learner is sent none of the teacher's marks.
	view = read()
	if view["response"] != answer && view["response"] != strings.TrimSpace(answer) {
		t.Errorf("the learner's answer after marking = %q", view["response"])
	}
	if kept := list(view["handed_in"]); len(kept) != 1 || kept[0]["response"] != view["response"] {
		t.Errorf("the kept hand-in after marking = %v", kept)
	}
	_, own := fw.as(fw.learner, http.MethodGet, fmt.Sprintf("activities/%d/", fw.source), nil)
	if mine, _ := own["attempt"].(map[string]any); mine == nil || mine["working"] != nil {
		t.Errorf("the learner is sent the teacher's marks: %v", mine["working"])
	}

	// A draft has no working to mark.
	other := fw.classmate(t)
	if code, body := fw.as(other, http.MethodPut, fmt.Sprintf("activities/%d/attempt/", fw.source), map[string]any{"response": "Not yet."}); code != http.StatusOK {
		t.Fatalf("a draft = %d %v", code, body)
	}
	var draft int64
	if err := fw.w.Pool.QueryRow(context.Background(), `SELECT id FROM activity_attempts WHERE learner_id = $1 AND activity_id = $2`, other, fw.source).Scan(&draft); err != nil {
		t.Fatal(err)
	}
	if code, out := fw.staff(fw.teacher2, http.MethodPut, fmt.Sprintf("attempts/%d/working/", draft), map[string]any{"part": "response", "line": 0, "highlighted": true, "mark": nil}); code != http.StatusBadRequest {
		t.Errorf("marking a draft = %d %v", code, out)
	}

	// Marks belong to the hand-in they were made on: work handed in again starts unmarked, and the first hand-in's
	// marks are still stored.
	returned := map[string]any{"outcome": "returned", "feedback": "Check the last line.", "criteria": []map[string]any{
		{"criterion_id": fw.criteria[0], "level": "developing"}, {"criterion_id": fw.criteria[1], "level": "developing"}}}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, work+"assessment/", returned); code != http.StatusCreated {
		t.Fatalf("return = %d %v", code, body)
	}
	fw.handsIn(t, fw.learner, fw.source, "Shares by size.\n15 × 6 = 90")
	got = lines(read())
	if len(got) != 2 || got[1]["text"] != "15 × 6 = 90" {
		t.Fatalf("the working after the second hand-in = %v", got)
	}
	for _, l := range got {
		if l["highlighted"] != false || l["mark"] != nil || len(list(l["comments"])) != 0 {
			t.Errorf("a line of the second hand-in carries the first's marks: %v", l)
		}
	}
	if n := fw.scalar(`SELECT count(*) FROM activity_work_marks WHERE attempt_id = $1 AND submission = 1`, attempt); n != 2 {
		t.Errorf("the first hand-in's marks kept = %d, want 2", n)
	}
	if n := fw.scalar(`SELECT count(*) FROM activity_work_comments WHERE attempt_id = $1 AND submission = 1`, attempt); n != 1 {
		t.Errorf("the first hand-in's comments kept = %d, want 1", n)
	}
}

// A correction says what kind of error it corrects, and each assessment on record says the marks it gave, so the
// work's history reads "16 of 20, corrected to 18 of 20" without a screen adding anything up from memory.
func TestACorrectionNamesItsKindAndEachAssessmentItsMarks(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	results := func(marks int) []map[string]any {
		return []map[string]any{{"criterion_id": fw.criteria[0], "level": "developing", "marks": marks}, {"criterion_id": fw.criteria[1], "level": "developing", "marks": 4}}
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "assessed", "feedback": "Read.", "criteria": results(8)}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	correct := func(kind any) (int, map[string]any) {
		body := map[string]any{"reason": "A valid method was overlooked.", "feedback": "Read again.", "criteria": results(10)}
		if kind != nil {
			body["kind"] = kind
		}
		return fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", attempt), body)
	}
	if code, body := correct("because"); code != http.StatusBadRequest {
		t.Errorf("a kind of correction nobody offers = %d %v", code, body)
	}
	code, view := correct("valid_alternative")
	if code != http.StatusCreated {
		t.Fatalf("correct = %d %v", code, view)
	}
	record := list(view["assessments"])
	if len(record) != 2 {
		t.Fatalf("the record = %v", record)
	}
	if first := record[0]; first["correction_kind"] != "" || num(first["score"]) != 12 || num(first["max"]) != 15 || first["superseded"] != true {
		t.Errorf("the first assessment on record = %v", first)
	}
	if second := record[1]; second["correction_kind"] != "valid_alternative" || num(second["score"]) != 14 || num(second["max"]) != 15 {
		t.Errorf("the correction on record = %v", second)
	}
	// A correction sent without a kind is still recorded, as one of no named kind.
	code, view = correct(nil)
	if record = list(view["assessments"]); code != http.StatusCreated || len(record) != 3 || record[2]["correction_kind"] != "" {
		t.Errorf("a correction without a kind = %d %v", code, record)
	}
}
