package reports

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// handIn gives the learner a piece of the teacher's own work, handed in this term, set for the class.
func handIn(t *testing.T, w *testkit.World, teacher, class, learner int64) {
	t.Helper()
	ctx := context.Background()
	var work int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, builder_config)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Do it.', true, 'Sharing bread', '{}') RETURNING id`, teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessment_classes WHERE assessment_id = $1`, `DELETE FROM assessments_assessment WHERE id = $1`} {
			if _, err := w.Pool.Exec(context.Background(), q, work); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	for _, q := range []string{
		fmt.Sprintf(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES (%d, %d)`, work, class),
		fmt.Sprintf(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', now(), '{}', %d, %d)`, work, learner),
	} {
		if _, err := w.Pool.Exec(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
}

func remarksOf(t *testing.T, w *testkit.World, card int64) (class, head string) {
	t.Helper()
	if err := w.Pool.QueryRow(t.Context(), `SELECT COALESCE(class_teacher_remarks, ''), COALESCE(headteacher_remarks, '') FROM grading_reportcard WHERE id = $1`, card).Scan(&class, &head); err != nil {
		t.Fatal(err)
	}
	return class, head
}

func draftCard(t *testing.T, w *testkit.World, s termSetup) (int64, string) {
	t.Helper()
	enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "17", "summative_score": "68"})
	if code, gen := w.Call(s.teacher, http.MethodPost, generateURL, map[string]any{"class": s.class, "term": s.term}); code != http.StatusOK {
		t.Fatalf("generate: %d %v", code, gen)
	}
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, s.student, s.term).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id, fmt.Sprintf("%s%d/", reportsURL, id)
}

// Acceptance audit A03: any teacher of the school could write the class teacher's remark on any learner's card.
func TestOnlyTheClassTeacherOrALeaderWritesTheClassTeachersRemark(t *testing.T) {
	w, s := newWorld(t)
	card, url := draftCard(t, w, s)
	colleague := w.Person("teacher", "class_teacher", s.school)
	librarian := w.Person("teacher", "librarian", s.school)
	handIn(t, w, colleague, s.class, s.student) // supporting the learner in a subject doesn't make them the class teacher
	exec(t, w, `INSERT INTO scheduling_timetableslot (day_of_week, start_time, end_time, is_active, is_draft, assigned_class_id, institution_id, teacher_id, term_id)
		VALUES (1, '08:00', '09:00', true, false, $1, $2, $3, $4)`, s.class, s.school, colleague, s.term)

	// The librarian doesn't teach the learner, so there is no card for them to write on.
	for who, want := range map[int64]int{colleague: http.StatusForbidden, librarian: http.StatusNotFound} {
		if code, body := w.Call(who, http.MethodPatch, url, map[string]any{"class_teacher_remarks": "Not mine to write."}); code != want {
			t.Errorf("person %d writing the class teacher's remark: want %d, got %d %v", who, want, code, body)
		}
	}
	if class, _ := remarksOf(t, w, card); class != "" {
		t.Fatalf("a refused remark is not kept: %q", class)
	}
	for who, want := range map[int64]bool{s.teacher: true, s.head: true, colleague: false} {
		_, body := w.Call(who, http.MethodGet, url, nil)
		may, _ := body["may_write"].(map[string]any)
		if may["class_teacher"] != want || may["head_teacher"] != (who == s.head) {
			t.Errorf("person %d is told what they may write: %v", who, body["may_write"])
		}
	}
	if code, body := w.Call(s.teacher, http.MethodPatch, url, map[string]any{"class_teacher_remarks": "A good term."}); code != http.StatusOK {
		t.Fatalf("the class teacher: %d %v", code, body)
	}
	if class, _ := remarksOf(t, w, card); class != "A good term." {
		t.Fatalf("the class teacher's remark: %q", class)
	}
}

func TestAPublishedCardsRemarksStayAsTheFamilyHasThem(t *testing.T) {
	w, s := newWorld(t)
	card, url := draftCard(t, w, s)
	w.Call(s.head, http.MethodPatch, url, map[string]any{"class_teacher_remarks": "A good term.", "headteacher_remarks": "Well done."})
	for _, step := range signOffSteps {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4)`, s.class, s.term, step, s.head); err != nil {
			t.Fatal(err)
		}
	}
	if code, body := w.Call(s.head, http.MethodPatch, url, map[string]any{"is_published": true}); code != http.StatusOK {
		t.Fatalf("publish: %d %v", code, body)
	}
	for name, c := range map[string]struct {
		who    int64
		change map[string]any
	}{
		"the class teacher": {s.teacher, map[string]any{"class_teacher_remarks": "Changed."}},
		"the head":          {s.head, map[string]any{"headteacher_remarks": "Changed."}},
		"the promotion":     {s.head, map[string]any{"promotion_status": "Repeats"}},
		"taking it back":    {s.head, map[string]any{"is_published": false}},
	} {
		if code, body := w.Call(c.who, http.MethodPatch, url, c.change); code != http.StatusConflict || body["code"] != "report_published" {
			t.Errorf("%s after publication: want 409, got %d %v", name, code, body)
		}
	}
	if class, head := remarksOf(t, w, card); class != "A good term." || head != "Well done." {
		t.Fatalf("the published card changed: %q %q", class, head)
	}
	if _, body := w.Call(s.teacher, http.MethodGet, url, nil); body["may_write"].(map[string]any)["class_teacher"] != false {
		t.Errorf("nobody is offered a published card's remarks: %v", body["may_write"])
	}
}

func TestASubjectRemarkNeedsWorkTheTeacherSetOrMarkedThisTerm(t *testing.T) {
	w, s := newWorld(t)
	remark := func(student int64, words any) map[string]any {
		e := map[string]any{"student": student, "formative_score": "17", "summative_score": "68"}
		if words != nil {
			e["teacher_remarks"] = words
		}
		return e
	}
	kept := func() string {
		t.Helper()
		var words string
		if err := w.Pool.QueryRow(t.Context(), `SELECT COALESCE(teacher_remarks, '') FROM grading_subjectgrade WHERE student_id = $1 AND assigned_class_id = $2`, s.student, s.class).Scan(&words); err != nil {
			t.Fatal(err)
		}
		return words
	}
	if code, body := enterMarks(w, s.teacher, s, remark(s.student, "Steady work")); code != http.StatusForbidden || body["code"] != "not_supported" {
		t.Fatalf("a remark on a learner with no work from this teacher: %d %v", code, body)
	}
	if code, body := enterMarks(w, s.teacher, s, remark(s.student, nil)); code != http.StatusOK {
		t.Fatalf("the mark alone: %d %v", code, body)
	}
	handIn(t, w, s.teacher, s.class, s.student)
	if code, body := enterMarks(w, s.teacher, s, remark(s.student, "Steady work")); code != http.StatusOK {
		t.Fatalf("a remark after their assignment: %d %v", code, body)
	}
	if code, body := enterMarks(w, s.teacher, s, remark(s.student, "Steady work"), remark(s.classmate, "Quiet")); code != http.StatusForbidden {
		t.Fatalf("a classmate who did none of it: %d %v", code, body)
	}
	// Saving marks without a remark leaves the one that is there.
	if code, _ := enterMarks(w, s.teacher, s, remark(s.student, nil)); code != http.StatusOK || kept() != "Steady work" {
		t.Fatalf("a mark saved alone keeps the remark: %d %q", code, kept())
	}
}

// The acceptance audit's A04, for a mark entered class by class: changing it takes the term's approvals back.
func TestAClassMarkChangedAfterApprovalIsApprovedAgain(t *testing.T) {
	w, s := newWorld(t)
	_, url := draftCard(t, w, s)
	entry := func(summative string) map[string]any {
		return map[string]any{"student": s.student, "formative_score": "17", "summative_score": summative}
	}
	enterMarks(w, s.teacher, s, entry("60"))
	for _, step := range signOffSteps {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4)`, s.class, s.term, step, s.head); err != nil {
			t.Fatal(err)
		}
	}
	if code, body := enterMarks(w, s.teacher, s, entry("60")); code != http.StatusOK || body["reopened"] != false {
		t.Fatalf("the same mark sent again: %d %v", code, body)
	}
	if _, body := w.Call(s.head, http.MethodGet, url, nil); body["subjects"].([]any)[0].(map[string]any)["out_of_100"] != false {
		t.Errorf("a mark entered as 17 of 20 and 60 of 80 keeps its two parts: %v", body["subjects"])
	}
	if code, body := enterMarks(w, s.teacher, s, entry("41")); code != http.StatusOK || body["reopened"] != true {
		t.Fatalf("a changed mark: %d %v", code, body)
	}
	if code, body := w.Call(s.head, http.MethodPatch, url, map[string]any{"is_published": true}); code != http.StatusConflict || body["code"] != "not_signed_off" {
		t.Errorf("a mark nobody approved is not published: %d %v", code, body)
	}
}

// Audit A70: once the school closes a term, its marks and the remarks on its cards stay as they are.
func TestAClosedTermTakesNoMarkOrRemark(t *testing.T) {
	w, s := newWorld(t)
	card, url := draftCard(t, w, s)
	exec(t, w, `UPDATE scheduling_academicterm SET closed_at = now() WHERE id = $1`, s.term)
	if code, body := w.Call(s.teacher, http.MethodPatch, url, map[string]any{"class_teacher_remarks": "Too late."}); code != http.StatusConflict || body["code"] != "term_closed" {
		t.Errorf("a remark: %d %v", code, body)
	}
	if class, _ := remarksOf(t, w, card); class != "" {
		t.Errorf("the remark was kept: %q", class)
	}
	if code, body := enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "10", "summative_score": "20"}); code != http.StatusConflict || body["code"] != "term_closed" {
		t.Errorf("a mark: %d %v", code, body)
	}
}

// A card carries every subject, so the approvals of one subject's class don't publish it where the learner has a stream
// (acceptance retest, 31 Dec 2026).
func TestOneSubjectsApprovalsDontPublishALearnersWholeCard(t *testing.T) {
	w, s := newWorld(t)
	t.Cleanup(func() {
		for _, q := range []string{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`} {
			if _, err := w.Pool.Exec(context.Background(), q, s.school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	_, url := draftCard(t, w, s)
	enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "17", "summative_score": "60"})
	exec(t, w, `WITH offered AS (INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, '', $2, 2) ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id)
		UPDATE classes_class SET institution_subject_id = offered.id FROM offered WHERE classes_class.id = $1`, s.class, s.school)
	stream := w.Class(s.school, s.teacher)
	exec(t, w, `UPDATE classes_class SET is_stream = true, class_level_id = (SELECT class_level_id FROM classes_class WHERE id = $2) WHERE id = $1`, stream, s.class)
	w.Enrol(stream, s.student)
	sign := func(class int64) {
		for _, step := range signOffSteps {
			exec(t, w, `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4)`, class, s.term, step, s.head)
		}
	}
	sign(s.class)
	if code, body := w.Call(s.head, http.MethodPatch, url, map[string]any{"is_published": true}); code != http.StatusConflict || body["code"] != "not_signed_off" {
		t.Fatalf("published on one subject's approvals: %d %v", code, body)
	}
	sign(stream)
	if code, body := w.Call(s.head, http.MethodPatch, url, map[string]any{"is_published": true}); code != http.StatusOK {
		t.Errorf("published on the stream's approvals: %d %v", code, body)
	}
}
