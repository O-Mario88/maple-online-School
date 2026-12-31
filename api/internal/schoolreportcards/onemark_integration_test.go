package schoolreportcards_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
	"github.com/O-Mario88/maple-online-School/api/internal/yearend"
)

// marksClass is a Mathematics class of the school with Amy and Ben in it, its teacher's term marks page served beside
// Report Cards.
func marksClass(t *testing.T) (world, int64) {
	t.Helper()
	s := setup(t)
	reports.NewHandler(reports.NewPostgresStore(s.Pool).WithWork(yearend.TermWork), s.Ids, s.Auth.RequireUser).Mount(s.Router.(chi.Router))
	class := s.Class(s.school, s.mathsTeacher)
	s.Enrol(class, s.amy)
	s.Enrol(class, s.ben)
	own := scalar[int64](t, s.World, `INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) VALUES ($1, $2, true) RETURNING id`, s.school, s.maths)
	level := s.ClassLevelNamed("S1")
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_class SET institution_subject_id = $2, class_level_id = $3 WHERE id = $1`, class, own, level); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, `DELETE FROM institutions_institutionsubject WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, own); err != nil {
				t.Error(err)
			}
		}
	})
	return s, class
}

// line is a learner's line on the marks sheet.
func (s world) line(t *testing.T, class, learner int64) map[string]any {
	t.Helper()
	code, sheet := s.Call(s.mathsTeacher, http.MethodGet, fmt.Sprintf("/api/v1/grading/sheet/?class=%d", class), nil)
	if code != http.StatusOK {
		t.Fatalf("sheet = %d %v", code, sheet)
	}
	for _, raw := range sheet["learners"].([]any) {
		if l := raw.(map[string]any); int64(l["student"].(float64)) == learner {
			return l
		}
	}
	t.Fatalf("learner %d is not on the sheet", learner)
	return nil
}

// Classwork and the exam make the mark Report Cards shows, and a learner has one mark in a subject however it is entered.
func TestAMarkInTwoPartsIsTheSubjectsOneMark(t *testing.T) {
	s, class := marksClass(t)
	parts := func(learner int64, classwork, exam string) {
		t.Helper()
		if code, body := s.Call(s.mathsTeacher, http.MethodPost, "/api/v1/grading/subjects/", map[string]any{"class": class, "term": s.term,
			"entries": []any{map[string]any{"student": learner, "formative_score": classwork, "summative_score": exam}}}); code != http.StatusOK {
			t.Fatalf("save in parts = %d %v", code, body)
		}
	}
	whole := func(learner int64, mark float64) {
		t.Helper()
		if code, body := s.Call(s.mathsTeacher, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/report-cards/marks/", s.school), map[string]any{
			"term": s.term, "class": class, "subject": s.maths, "marks": []any{map[string]any{"student": learner, "mark": mark}}}); code != http.StatusOK {
			t.Fatalf("save whole = %d %v", code, body)
		}
	}
	stands := func(learner int64, want string) {
		t.Helper()
		if got := scalar[string](t, s.World, `SELECT string_agg(formative_score || '+' || summative_score || '=' || total_score || CASE WHEN in_parts THEN ' parts' ELSE '' END, ', ' ORDER BY id)
			FROM grading_subjectgrade WHERE student_id = $1 AND assigned_class_id = $2 AND term_id = $3`, learner, class, s.term); got != want {
			t.Errorf("the learner's marks = %q, want %q", got, want)
		}
	}

	parts(s.amy, "15", "80")
	stands(s.amy, "15.00+80.00=95.00 parts")
	_, page := s.Call(s.mathsTeacher, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/report-cards/?term=%d&class=%d&subject=%d", s.school, s.term, class, s.maths), nil)
	var onCards any
	for _, raw := range page["learners"].([]any) {
		if l := raw.(map[string]any); int64(l["id"].(float64)) == s.amy {
			onCards = l["mark"]
		}
	}
	if onCards != float64(95) {
		t.Errorf("Report Cards shows %v, want 95", onCards)
	}

	whole(s.amy, 95) // the same mark, confirmed in Report Cards, keeps its parts
	stands(s.amy, "15.00+80.00=95.00 parts")
	whole(s.amy, 88.3)
	stands(s.amy, "0.00+88.30=88.30")
	if l := s.line(t, class, s.amy); l["whole"] != 88.3 || l["classwork"] != nil || l["exam"] != nil {
		t.Errorf("a whole mark on the sheet = %v", l)
	}
	parts(s.amy, "18", "70")
	stands(s.amy, "18.00+70.00=88.00 parts")
	if l := s.line(t, class, s.amy); l["whole"] != nil || l["classwork"] != float64(18) || l["exam"] != float64(70) {
		t.Errorf("a mark in parts on the sheet = %v", l)
	}

	// A mark kept beside the subject's before the two were one: alone it becomes the subject's, else the subject's stands.
	old := func(learner int64) {
		t.Helper()
		if _, err := s.Pool.Exec(t.Context(), `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, finalized_at)
			VALUES ($1, $2, $3, 10, 50, 60, now())`, learner, class, s.term); err != nil {
			t.Fatal(err)
		}
	}
	old(s.ben)
	if l := s.line(t, class, s.ben); l["classwork"] != float64(10) || l["exam"] != float64(50) {
		t.Errorf("an old mark in parts on the sheet = %v", l)
	}
	whole(s.ben, 60)
	stands(s.ben, "10.00+50.00=60.00 parts")
	old(s.ben)
	whole(s.ben, 71)
	stands(s.ben, "0.00+71.00=71.00")
	if n := scalar[int](t, s.World, `SELECT count(*) FROM grading_subjectgrade_history h JOIN grading_subjectgrade g ON g.id = h.subjectgrade_id
		WHERE g.student_id = $1 AND g.assigned_class_id = $2 AND h.corrected_at IS NOT NULL`, s.ben, class); n != 1 {
		t.Errorf("%d marks kept as corrected, want the one that was beside the subject's", n)
	}
}

// The sheet starts from the term's marked work, coursework out of 20 and tests out of 80, and records nothing itself.
func TestTheMarksSheetStartsFromTheTermsWork(t *testing.T) {
	s, class := marksClass(t)
	set := func(kind string, score float64) {
		t.Helper()
		a := scalar[int64](t, s.World, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, builder_config)
			VALUES ($1, 'teacher', 20, now(), $2, 'Do it.', true, 'Fractions', '{}') RETURNING id`, kind, s.mathsTeacher)
		scalar[int64](t, s.World, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2) RETURNING id`, a, class)
		t.Cleanup(func() {
			for _, q := range []string{
				`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE assessment_id = $1)`,
				`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessment_classes WHERE assessment_id = $1`,
				`DELETE FROM assessments_assessment WHERE id = $1`} {
				if _, err := s.Pool.Exec(context.Background(), q, a); err != nil {
					t.Error(err)
				}
			}
		})
		b := scalar[int64](t, s.World, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			SELECT 'graded', start_date + interval '3 days', '{}', $1, $2 FROM scheduling_academicterm WHERE id = $3 RETURNING id`, a, s.amy, s.term)
		scalar[int64](t, s.World, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', now(), $2) RETURNING id`, score, b)
	}
	set("assignment", 15)
	l := s.line(t, class, s.amy)
	work, _ := l["work"].(map[string]any)
	if work == nil || work["classwork"] != float64(15) || work["exam"] != nil {
		t.Errorf("coursework alone = %v", work)
	}
	set("test", 18)
	l = s.line(t, class, s.amy)
	if work, _ = l["work"].(map[string]any); work == nil || work["classwork"] != float64(15) || work["exam"] != float64(72) {
		t.Errorf("coursework and a test = %v", work)
	}
	if l["classwork"] != nil || l["exam"] != nil || l["whole"] != nil {
		t.Errorf("the work recorded a mark by itself: %v", l)
	}
	if ben := s.line(t, class, s.ben); ben["work"] != nil {
		t.Errorf("a learner with no work = %v", ben["work"])
	}
	for name, who := range map[string]int64{"another school's head": s.outsider, "a colleague": s.classTeacher, "a learner": s.amy} {
		if code, _ := s.Call(who, http.MethodGet, fmt.Sprintf("/api/v1/grading/sheet/?class=%d", class), nil); code != http.StatusNotFound {
			t.Errorf("%s opens the sheet: %d", name, code)
		}
	}
}
