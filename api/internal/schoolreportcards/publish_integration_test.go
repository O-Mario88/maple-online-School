package schoolreportcards_test

import (
	"fmt"
	"net/http"
	"regexp"
	"testing"
)

// mark saves one learner's mark in a subject as the school's head.
func (s world) mark(t *testing.T, subject, student int64, mark float64) {
	t.Helper()
	s.call(t, s.head, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": subject,
		"marks": []map[string]any{{"student": student, "mark": mark}}}, http.StatusOK)
}

func (s world) signOff(t *testing.T, who int64, step string, want int) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodPost, "signoffs/", map[string]any{"term": s.term, "class": s.class, "step": step}, want)
}

func (s world) moderate(t *testing.T, who, subject, student int64, mark float64, want int) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodPost, "moderations/", map[string]any{"term": s.term, "class": s.class, "subject": subject,
		"student": student, "mark": mark, "reason": "Re-marked paper 2"}, want)
}

func TestTheTermIsModeratedAndSignedOffInOrder(t *testing.T) {
	s := setup(t)
	s.mark(t, s.maths, s.amy, 92)
	s.mark(t, s.maths, s.ben, 48)
	s.mark(t, s.eng, s.amy, 84)

	s.signOff(t, s.head, "class_teacher", http.StatusConflict) // moderation comes first
	s.signOff(t, s.head, "moderation", http.StatusConflict)    // Ben's English is still to come
	s.mark(t, s.eng, s.ben, 70)
	s.signOff(t, s.head, "moderation", http.StatusConflict) // Ben's 48 needs review

	s.moderate(t, s.mathsTeacher, s.maths, s.ben, 52, http.StatusForbidden) // moderators are the school's academic leaders
	s.moderate(t, s.head, s.maths, s.ben, 52, http.StatusOK)
	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths), nil, http.StatusOK)
	if ben := learnerRow(t, page, s.ben); ben["mark"] != 52.0 || ben["status"] != "submitted" || ben["moderated"] != true {
		t.Fatalf("Ben's moderated mark: %v", ben)
	}

	s.signOff(t, s.mathsTeacher, "moderation", http.StatusForbidden)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.head, "moderation", http.StatusConflict) // once
	s.signOff(t, s.mathsTeacher, "class_teacher", http.StatusForbidden)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.classTeacher, "head_teacher", http.StatusForbidden)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)

	page = s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)
	steps := list(t, page["signoffs"])
	if len(steps) != 3 || steps[0]["step"] != "moderation" || steps[2]["step"] != "head_teacher" || steps[2]["by"] == "" {
		t.Fatalf("the sign-offs: %v", steps)
	}
	if len(list(t, page["activity"])) == 0 {
		t.Fatalf("the class's activity: %v", page["activity"])
	}
}

func TestPublishingSignsTheCardsAndTellsTheParents(t *testing.T) {
	s := setup(t)
	parent := s.Person("parent", "parent", s.school)
	s.LinkParent(parent, s.amy, "approved")
	s.mark(t, s.maths, s.amy, 92)
	s.mark(t, s.eng, s.amy, 84)
	s.mark(t, s.maths, s.ben, 60)
	s.mark(t, s.eng, s.ben, 70)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusConflict) // not signed off
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)

	s.call(t, s.classTeacher, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusForbidden)
	out := s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	if out["published"] != 2.0 {
		t.Fatalf("publish: %v", out)
	}

	var score float64
	var grade, verification, signature string
	var position, size int
	if err := s.Pool.QueryRow(t.Context(), `SELECT overall_score::float8, overall_grade_letter, position, class_size, verification_id, signature
		FROM grading_reportcard WHERE student_id = $1 AND term_id = $2 AND is_published`, s.amy, s.term).
		Scan(&score, &grade, &position, &size, &verification, &signature); err != nil {
		t.Fatal(err)
	}
	if score != 88 || grade != "A" || position != 1 || size != 2 || signature == "" {
		t.Fatalf("Amy's card: %v %s %d/%d %q", score, grade, position, size, signature)
	}
	if !regexp.MustCompile(`^MLP-\d{4}-T3-` + regexp.QuoteMeta(s.admAmy) + `-[A-Z2-9]{5}$`).MatchString(verification) {
		t.Fatalf("the verification ID: %s", verification)
	}
	if n := s.Notes(parent, "report_card"); n != 1 {
		t.Fatalf("Amy's parent is told once: %d", n)
	}
	// Every learner is told, with a parent on Maple or without.
	if amy, ben := s.Notes(s.amy, "report_card"), s.Notes(s.ben, "report_card"); amy != 1 || ben != 1 {
		t.Fatalf("each learner is told once: %d, %d", amy, ben)
	}

	// A published term is locked.
	s.call(t, s.head, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"marks": []map[string]any{{"student": s.amy, "mark": 50}}}, http.StatusConflict)
	s.moderate(t, s.head, s.maths, s.ben, 65, http.StatusConflict)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusConflict)
	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)
	if page["counts"].(map[string]any)["published"] != 2.0 {
		t.Fatalf("counts: %v", page["counts"])
	}
}

func TestACardPublishedBeforeStaysAsItWasAndTheRestArePublished(t *testing.T) {
	s := setup(t)
	if _, err := s.Pool.Exec(t.Context(), `INSERT INTO grading_reportcard (institution_id, student_id, term_id, overall_score,
		class_teacher_remarks, is_published, published_at, generated_at) VALUES ($1, $2, $3, 75, 'Published by hand.', true, now(), now())`,
		s.school, s.amy, s.term); err != nil {
		t.Fatal(err)
	}
	s.mark(t, s.maths, s.ben, 60)
	s.mark(t, s.eng, s.ben, 70)
	if _, err := s.Pool.Exec(t.Context(), `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, subject_id,
		formative_score, summative_score, total_score, finalized_at) SELECT $1, $2, $3, unnest($4::bigint[]), 0, 80, 80, now()`,
		s.amy, s.class, s.term, []int64{s.maths, s.eng}); err != nil {
		t.Fatal(err)
	}
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)

	if out := s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK); out["published"] != 1.0 {
		t.Fatalf("only Ben's card is new: %v", out)
	}
	if score := scalar[float64](t, s.World, `SELECT overall_score::float8 FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, s.amy, s.term); score != 75 {
		t.Fatalf("Amy's card stays as published: %v", score)
	}
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["published"] != true || c["verification"] != "" || c["comment"] != "Published by hand." {
		t.Fatalf("Amy's card shows as published, without a passport: %v", c)
	}
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusConflict)

	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths), nil, http.StatusOK)
	counts, _ := page["counts"].(map[string]any)
	if counts["published"] != 2.0 || counts["signed"] != 1.0 {
		t.Fatalf("both cards are published, only Ben's is signed: %v", counts)
	}
	if amy := learnerRow(t, page, s.amy); amy["published"] != true {
		t.Fatalf("Amy's row says her card is published: %v", amy)
	}
}

func TestALearnerWithACardPublishedBeforeDoesNotHoldUpModeration(t *testing.T) {
	s := setup(t)
	if _, err := s.Pool.Exec(t.Context(), `INSERT INTO grading_reportcard (institution_id, student_id, term_id, overall_score,
		is_published, published_at, generated_at) VALUES ($1, $2, $3, 75, true, now(), now())`, s.school, s.amy, s.term); err != nil {
		t.Fatal(err)
	}
	s.mark(t, s.maths, s.ben, 60)
	s.mark(t, s.eng, s.ben, 70)
	s.signOff(t, s.head, "moderation", http.StatusOK) // Amy's marks are locked with her card; only Ben's are needed
}

// Audit D-23 (Edwin, 22 Dec): the class teacher's approval and the head teacher's are two different people, so one
// account can't confirm a class's cards on its own.
func TestTheTwoApprovalsAreByDifferentPeople(t *testing.T) {
	s := setup(t)
	s.mark(t, s.maths, s.amy, 92)
	s.mark(t, s.maths, s.ben, 60)
	s.mark(t, s.eng, s.amy, 84)
	s.mark(t, s.eng, s.ben, 70)
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.head, "class_teacher", http.StatusOK) // a leader may confirm the class's marks
	got := s.call(t, s.head, http.MethodPost, "signoffs/", map[string]any{"term": s.term, "class": s.class, "step": "head_teacher"}, http.StatusConflict)
	if got["code"] != "same_approver" {
		t.Errorf("the head approving twice: %v, want same_approver", got)
	}
	deputy := s.Person("teacher", "deputy", s.school)
	s.signOff(t, deputy, "head_teacher", http.StatusOK)
}
