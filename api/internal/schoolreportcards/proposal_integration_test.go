package schoolreportcards_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// The marks sheet opens with the mark the term's own work gives, and only the teacher's save records one.
func TestAMarkIsProposedFromTheTermsMarkedWorkAndTheTeacherConfirmsIt(t *testing.T) {
	s := setup(t)
	topic := scalar[int64](t, s.World, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Fractions', 1, class_level_id, $2 FROM classes_class WHERE id = $1 RETURNING id`, s.class, s.maths)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := s.Pool.Exec(context.Background(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		exec(`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT b.id FROM assessments_submission b JOIN assessments_assessment a ON a.id = b.assessment_id WHERE a.topic_id = $1)`, topic)
		exec(`DELETE FROM assessments_submission WHERE assessment_id IN (SELECT id FROM assessments_assessment WHERE topic_id = $1)`, topic)
		exec(`DELETE FROM assessments_assessment WHERE topic_id = $1`, topic)
		exec(`DELETE FROM curriculum_topic WHERE id = $1`, topic)
	})
	// work is a piece out of 20 a teacher set, handed in days after the term began; a score below 0 is not marked yet.
	work := func(kind, title string, by, learner int64, days int, score float64) int64 {
		t.Helper()
		a := scalar[int64](t, s.World, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id, builder_config)
			VALUES ($1, 'teacher', 20, now(), $2, 'Do it.', true, $3, $4, '{}') RETURNING id`, kind, by, title, topic)
		state := "graded"
		if score < 0 {
			state = "submitted"
		}
		b := scalar[int64](t, s.World, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			SELECT $1, start_date + $2::int * interval '1 day' + interval '12 hours', '{}', $3, $4 FROM scheduling_academicterm WHERE id = $5 RETURNING id`,
			state, days, a, learner, s.term)
		if score < 0 {
			return b
		}
		return scalar[int64](t, s.World, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', now(), $2) RETURNING id`, score, b)
	}
	test := work("test", "Mid-term test", s.mathsTeacher, s.amy, 5, 10)
	work("assignment", "Sharing bread", s.mathsTeacher, s.amy, 6, 20)
	work("assignment", "Not marked yet", s.mathsTeacher, s.amy, 7, -1)
	work("test", "Last term's test", s.mathsTeacher, s.amy, -30, 0)
	work("test", "Another school's test", s.outsider, s.amy, 5, 0)

	path := fmt.Sprintf("/api/v1/schools/%d/report-cards/?term=%d&class=%d&subject=%d", s.school, s.term, s.class, s.maths)
	learner := func(id int64) map[string]any {
		t.Helper()
		code, page := s.Call(s.mathsTeacher, http.MethodGet, path, nil)
		if code != http.StatusOK {
			t.Fatalf("page = %d %v", code, page)
		}
		for _, raw := range page["learners"].([]any) {
			if l := raw.(map[string]any); int64(l["id"].(float64)) == id {
				return l
			}
		}
		t.Fatalf("learner %d is not on the page", id)
		return nil
	}

	amy := learner(s.amy)
	proposed, _ := amy["proposed"].(map[string]any)
	if proposed == nil || proposed["mark"] != float64(60) || proposed["basis"] != "both" || proposed["waiting"] != float64(1) || len(proposed["work"].([]any)) != 2 {
		t.Fatalf("10 of 20 in the test and 20 of 20 in the assignment propose %v", proposed)
	}
	if amy["mark"] != nil || amy["status"] != "pending" {
		t.Errorf("a proposal is not a mark: %v %v", amy["mark"], amy["status"])
	}
	if ben := learner(s.ben); ben["proposed"] != nil {
		t.Errorf("a learner with no work is proposed %v", ben["proposed"])
	}

	code, body := s.Call(s.mathsTeacher, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/report-cards/marks/", s.school),
		map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "marks": []any{map[string]any{"student": s.amy, "mark": 62}}})
	if code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	// A correction to the test afterwards changes what is proposed and leaves the teacher's mark alone.
	exec(`UPDATE grading_graderecord SET score = 15 WHERE id = $1`, test)
	if amy = learner(s.amy); amy["mark"] != float64(62) || amy["proposed"].(map[string]any)["mark"] != float64(80) {
		t.Errorf("after the correction: mark %v, proposed %v", amy["mark"], amy["proposed"])
	}
}

// A subject's class is marked in its subject where the school keeps no timetable.
func TestASubjectsClassIsMarkedInItWithNoTimetable(t *testing.T) {
	s := setup(t)
	class := s.Class(s.school, s.mathsTeacher)
	s.Enrol(class, s.amy)
	own := scalar[int64](t, s.World, `INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) VALUES ($1, $2, true) RETURNING id`, s.school, s.maths)
	t.Cleanup(func() {
		for _, q := range []string{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, `DELETE FROM institutions_institutionsubject WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, own); err != nil {
				t.Error(err)
			}
		}
	})
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_class SET institution_subject_id = $2 WHERE id = $1`, class, own); err != nil {
		t.Fatal(err)
	}
	code, page := s.Call(s.mathsTeacher, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/report-cards/?term=%d&class=%d", s.school, s.term, class), nil)
	subjects, _ := page["subjects"].([]any)
	if code != http.StatusOK || len(subjects) != 1 || int64(subjects[0].(map[string]any)["id"].(float64)) != s.maths || page["can_mark"] != true {
		t.Errorf("a Mathematics class with no timetable = %d %v, can mark %v", code, subjects, page["can_mark"])
	}

	// Work set for the class counts in its subject though it names no topic, whoever set it, and once however often it
	// is handed in.
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_class SET class_level_id = (SELECT class_level_id FROM classes_class WHERE id = $2) WHERE id = $1`, class, s.class); err != nil {
		t.Fatal(err)
	}
	quiz := scalar[int64](t, s.World, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, builder_config)
		VALUES ('quiz', 'teacher', 20, now(), $1, 'Do it.', true, 'Topic check', '{}') RETURNING id`, s.outsider)
	scalar[int64](t, s.World, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2) RETURNING id`, quiz, class)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE assessment_id = $1)`,
			`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessment_classes WHERE assessment_id = $1`,
			`DELETE FROM assessments_assessment WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, quiz); err != nil {
				t.Error(err)
			}
		}
	})
	for _, score := range []float64{4, 18} {
		b := scalar[int64](t, s.World, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			SELECT 'graded', start_date + interval '3 days', '{}', $1, $2 FROM scheduling_academicterm WHERE id = $3 RETURNING id`, quiz, s.amy, s.term)
		scalar[int64](t, s.World, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', now(), $2) RETURNING id`, score, b)
	}
	_, page = s.Call(s.mathsTeacher, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/report-cards/?term=%d&class=%d", s.school, s.term, class), nil)
	proposed, _ := page["learners"].([]any)[0].(map[string]any)["proposed"].(map[string]any)
	if proposed == nil || proposed["mark"] != float64(90) || proposed["basis"] != "tests" || len(proposed["work"].([]any)) != 1 {
		t.Errorf("a quiz with no topic, handed in twice, proposes %v", proposed)
	}
}
