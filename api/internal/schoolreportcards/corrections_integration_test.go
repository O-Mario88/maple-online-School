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
	// Before it is published the head sees what it would do, and nothing has changed.
	try := s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"student": s.amy, "mark": 92, "preview": true}, http.StatusOK)
	if try["edition"] != 2.0 || try["position_was"] != 2.0 || try["position"] != 1.0 || try["verification"] != "" {
		t.Errorf("the preview: %v", try)
	}
	if got := fmt.Sprint(s.card(t, s.head, s.amy, http.StatusOK)); got != fmt.Sprint(first) {
		t.Errorf("a preview changes nothing:\n%s", got)
	}
	out := correct(s.head, 92, "Page two was not added up.", http.StatusOK)
	if out["edition"] != 2.0 || out["position_was"] != 2.0 || out["position"] != 1.0 || !strings.Contains(fmt.Sprint(out["places_changed"]), fmt.Sprint(s.ben)) {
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

// A learner whose promotion waits on a mark nobody entered could never get it: a year is decided only once its terms are
// closed. So the missing mark still comes in, for them alone, and no mark already there changes.
func TestAMissingMarkStillComesInForALearnerWhosePromotionWaitsOnIt(t *testing.T) {
	s := setup(t)
	s.mark(t, s.maths, s.amy, 62)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := s.Pool.Exec(t.Context(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	year := scalar[int64](t, s.World, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date)
		SELECT $1, '2026', start_date, end_date FROM scheduling_academicterm WHERE id = $2 RETURNING id`, s.school, s.term)
	exec(`UPDATE scheduling_academicterm SET academic_year_id = $2, closed_at = now() WHERE id = $1`, s.term, year)
	late := func(subject, student int64, mark float64, want int) {
		t.Helper()
		s.call(t, s.head, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": subject,
			"marks": []map[string]any{{"student": student, "mark": mark}}}, want)
	}
	late(s.eng, s.amy, 70, http.StatusConflict) // nothing waits on it yet
	review := scalar[int64](t, s.World, `INSERT INTO promotion_reviews (school_id, class_id, year_id, status) VALUES ($1, $2, $3, 'agreed') RETURNING id`, s.school, s.class, year)
	exec(`INSERT INTO promotion_decisions (review_id, learner_id, suggested, evidence, recommended, decided)
		VALUES ($1, $2, 'insufficient', '{}', 'insufficient', 'insufficient'), ($1, $3, 'promote', '{}', 'promote', 'promote')`, review, s.amy, s.ben)
	late(s.maths, s.amy, 90, http.StatusConflict)
	late(s.eng, s.ben, 70, http.StatusConflict)
	late(s.eng, s.amy, 70, http.StatusOK)
	late(s.eng, s.amy, 75, http.StatusConflict)
	if got := scalar[float64](t, s.World, `SELECT total_score::float8 FROM grading_subjectgrade WHERE student_id = $1 AND term_id = $2 AND subject_id = $3`, s.amy, s.term, s.eng); got != 70 {
		t.Errorf("the mark that came in: %v", got)
	}
}

// A year's report cards stay listed under the class they were given in once its learners have moved up, and one of them
// is still corrected; a learner who joined the class since isn't among them.
func TestLastYearsCardsStayWithTheirClassOnceItsLearnersMoveUp(t *testing.T) {
	s := setup(t)
	s.allMarked(t)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	path := fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths)
	names := func() string {
		t.Helper()
		page := s.call(t, s.head, http.MethodGet, path, nil, http.StatusOK)
		out := fmt.Sprint(page["counts"].(map[string]any)["published"])
		for _, l := range page["learners"].([]any) {
			out += fmt.Sprintf(" %v:%v", l.(map[string]any)["id"], l.(map[string]any)["mark"])
		}
		return out
	}
	was := names()
	s.moveUp(t)
	s.Enrol(s.class, s.Person("student", "student", s.school))
	if got := names(); got != was {
		t.Errorf("the class's cards:\n%s\nwere\n%s", got, was)
	}
	out := s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"student": s.amy, "mark": 41, "reason": "Page two was counted twice."}, http.StatusOK)
	if out["edition"] != 2.0 {
		t.Errorf("a card of last year is corrected: %v", out)
	}
}

// The class's approved cards can still go out after its learners have moved up; someone who left during the term, with
// one mark, gets none.
func TestApprovedCardsGoOutAfterTheClassMovesUp(t *testing.T) {
	s := setup(t)
	left := s.Person("student", "student", s.school)
	s.Enrol(s.class, left)
	s.mark(t, s.maths, left, 50)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_classenrollment SET status = 'suspended' WHERE student_id = $1`, left); err != nil {
		t.Fatal(err)
	}
	s.allMarked(t)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.moveUp(t)
	out := s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	if out["published"] != 2.0 {
		t.Errorf("Amy's and Ben's cards: %v", out)
	}
	if n := scalar[int](t, s.World, `SELECT count(*) FROM grading_reportcard WHERE student_id = $1`, left); n != 0 {
		t.Error("a card for a learner who left during the term")
	}
}

// moveUp closes the term and moves Amy and Ben out of the class for the next year.
func (s world) moveUp(t *testing.T) {
	t.Helper()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := s.Pool.Exec(t.Context(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE scheduling_academicterm SET closed_at = now() WHERE id = $1`, s.term)
	year := scalar[int64](t, s.World, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date)
		VALUES ($1, 'Moved up', current_date - 300, current_date) RETURNING id`, s.school)
	for _, learner := range []int64{s.amy, s.ben} {
		exec(`INSERT INTO learner_year_moves (school_id, learner_id, year_id, outcome, from_class_id, year_closed, decided_by)
			VALUES ($1, $2, $3, 'leave', $4, now(), $5)`, s.school, learner, year, s.class, s.head)
		exec(`UPDATE classes_classenrollment SET status = 'suspended' WHERE student_id = $1`, learner)
	}
}

// A card is corrected on the scale it was issued on, though the school has since put another in use: its other grades
// don't move because one mark was wrong.
func TestACorrectedCardKeepsTheScaleItWasIssuedOn(t *testing.T) {
	s := setup(t)
	s.allMarked(t)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	scale := func(name, label string) {
		t.Helper()
		if _, err := s.Pool.Exec(t.Context(), `UPDATE school_grading_scales SET is_active = false WHERE institution_id = $1`, s.school); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Pool.Exec(t.Context(), `WITH made AS (
			  INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
			  SELECT $1, cl.level_id, $3, 'letters', 50, true FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $2 RETURNING id)
			INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score, descriptor) SELECT id, 0, $4, 0, 100, 'All' FROM made`,
			s.school, s.class, name, label); err != nil {
			t.Fatal(err)
		}
	}
	grades := func(learner int64) string {
		t.Helper()
		c := s.card(t, s.head, learner, http.StatusOK)
		out := fmt.Sprint(c["scale"], " ", c["grade"])
		for _, x := range c["subjects"].([]any) {
			out += fmt.Sprint(" ", x.(map[string]any)["grade"])
		}
		return out
	}
	correct := func(learner int64, mark float64) {
		t.Helper()
		s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
			"student": learner, "mark": mark, "reason": "Page two was counted twice."}, http.StatusOK)
	}
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	scale("First", "Z1")
	correct(s.amy, 93)
	if got := grades(s.amy); !strings.HasPrefix(got, "Maple's primary scale") || strings.Contains(got, "Z1") {
		t.Errorf("issued on Maple's scale: %s", got)
	}
	// The same for a card issued on a scale of the school's own that it has since put aside.
	if _, err := s.Pool.Exec(t.Context(), `UPDATE grading_reportcard SET passport = jsonb_set(passport::jsonb, '{scale}', '"First, the school''s own"')::text WHERE student_id = $1`, s.ben); err != nil {
		t.Fatal(err)
	}
	scale("Second", "Z2")
	correct(s.ben, 94)
	if got := grades(s.ben); got != "First, the school's own Z1 Z1 Z1" {
		t.Errorf("issued on the school's first scale: %s", got)
	}
}
