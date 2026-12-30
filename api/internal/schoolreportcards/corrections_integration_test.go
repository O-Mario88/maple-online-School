package schoolreportcards_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The audit's F02: a published card turns out to be wrong. The head corrects the mark with a reason, a new edition is
// signed, and the one it replaces is kept and says so when somebody checks it.
func TestAPublishedCardIsCorrectedByANewEdition(t *testing.T) {
	s := setup(t)
	parent := s.Person("parent", "", 0)
	s.LinkParent(parent, s.amy, "approved")
	for _, m := range [][3]any{{s.maths, s.amy, 62.0}, {s.eng, s.amy, 84.0}, {s.maths, s.ben, 80.0}, {s.eng, s.ben, 70.0}} {
		s.mark(t, m[0].(int64), m[1].(int64), m[2].(float64))
	}
	correct := func(who int64, mark any, reason string, want int) map[string]any {
		t.Helper()
		return s.call(t, who, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
			"student": s.amy, "mark": mark, "reason": reason}, want)
	}
	correct(s.head, 92, "Page two was not added up.", http.StatusConflict) // nothing is published yet: moderate it instead

	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	first := s.card(t, s.head, s.amy, http.StatusOK)
	bens := fmt.Sprint(s.card(t, s.head, s.ben, http.StatusOK))
	if first["position"] != 2.0 || first["edition"] != 1.0 {
		t.Fatalf("the first card = %v", first)
	}

	correct(s.mathsTeacher, 92, "Page two was not added up.", http.StatusForbidden)
	correct(s.outsider, 92, "Page two was not added up.", http.StatusForbidden)
	correct(s.head, 92, "  ", http.StatusBadRequest)
	correct(s.head, 101, "Page two was not added up.", http.StatusBadRequest)
	correct(s.head, nil, "Page two was not added up.", http.StatusBadRequest)
	out := correct(s.head, 92, "Page two was not added up.", http.StatusOK)
	if out["edition"] != 2.0 || !strings.Contains(fmt.Sprint(out["places_changed"]), fmt.Sprint(s.ben)) {
		t.Errorf("the head is told the edition and whose place would now differ: %v", out)
	}
	correct(s.head, 92, "Page two was not added up.", http.StatusConflict) // sent twice: one new edition

	now := s.card(t, s.head, s.amy, http.StatusOK)
	if now["average"] != 88.0 || now["position"] != 1.0 || now["edition"] != 2.0 || now["verification"] == first["verification"] {
		t.Errorf("the corrected card = %v", now)
	}
	if got := fmt.Sprint(s.card(t, s.head, s.ben, http.StatusOK)); got != bens {
		t.Errorf("Ben's card stays as it was issued:\n%s\n%s", got, bens)
	}
	check := func(id any) map[string]any {
		t.Helper()
		code, body := s.Call(0, http.MethodGet, fmt.Sprintf("/api/v1/verify/report-cards/%v/", id), nil)
		if code != http.StatusOK || body["valid"] != true {
			t.Fatalf("check %v = %d %v", id, code, body)
		}
		return body
	}
	old := check(first["verification"])
	if old["average"] != 73.0 || old["replaced"] == nil || strings.Contains(fmt.Sprint(old), fmt.Sprint(now["verification"])) || strings.Contains(fmt.Sprint(old), "Page two") {
		t.Errorf("the old card is Maple's, as it was, and replaced; the reason and the new ID stay with the school: %v", old)
	}
	if fresh := check(now["verification"]); fresh["average"] != 88.0 || fresh["edition"] != 2.0 || fresh["replaced"] != nil {
		t.Errorf("the new card = %v", fresh)
	}
	if n := scalar[int](t, s.World, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'report_card'`, parent); n != 2 {
		t.Errorf("the parent has %d notices, want one for each edition", n)
	}
	// The mark was always 92: the history doesn't read as Amy improving from 62, though it still holds what was first given.
	if got := scalar[string](t, s.World, `SELECT string_agg(h.total_score::int::text || CASE WHEN h.corrected_at IS NULL THEN '' ELSE ' corrected' END, ', ' ORDER BY h.id)
		FROM grading_subjectgrade_history h JOIN grading_subjectgrade g ON g.id = h.subjectgrade_id WHERE g.student_id = $1 AND g.subject_id = $2`, s.amy, s.maths); got != "62 corrected, 92" {
		t.Errorf("Amy's marks over time = %s", got)
	}
	if !scalar[bool](t, s.World, `SELECT count(DISTINCT h.recorded_at) = 1 FROM grading_subjectgrade_history h
		JOIN grading_subjectgrade g ON g.id = h.subjectgrade_id WHERE g.student_id = $1 AND g.subject_id = $2`, s.amy, s.maths) {
		t.Error("the right mark counts from the day the wrong one was given")
	}
	kept := scalar[string](t, s.World, `SELECT e.edition || ' ' || e.reason || ' ' || (e.replaced_by = $2)::text FROM school_report_card_editions e
		JOIN grading_reportcard r ON r.id = e.card_id WHERE r.student_id = $1`, s.amy, s.head)
	if kept != "1 Page two was not added up. true" {
		t.Errorf("kept with the old edition: %s", kept)
	}
}

// Audit A70: a closed term's marks stay as they are; a published card is still corrected, with a reason.
func TestAClosedTermsMarksStayAndAPublishedCardIsStillCorrected(t *testing.T) {
	s := setup(t)
	s.allMarked(t)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE scheduling_academicterm SET closed_at = now() WHERE id = $1`, s.term); err != nil {
		t.Fatal(err)
	}
	refused := s.call(t, s.mathsTeacher, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"marks": []map[string]any{{"student": s.amy, "mark": 41}}}, http.StatusConflict)
	if refused["code"] != "term_closed" {
		t.Errorf("a teacher's mark: %v", refused)
	}
	s.moderate(t, s.head, s.maths, s.amy, 41, http.StatusConflict)
	// What was approved can still go out, since that changes no mark.
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"student": s.amy, "mark": 41, "reason": "Page two was counted twice."}, http.StatusOK)
}
