package classresults

import (
	"fmt"
	"net/http"
	"testing"
)

// taughtEnglish has the other teacher teach the class's learners English, beside one learner of their own in Mathematics.
func (w *room) taughtEnglish() (own int64) {
	w.t.Helper()
	own = w.Person("student", "student", w.school)
	w.Enrol(w.theirs, own)
	english := w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("English %d", w.teacher))
	offered := w.id(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, w.school, english)
	lesson := w.Class(w.school, w.other)
	w.run(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, w.level, offered, lesson)
	w.t.Cleanup(func() {
		w.run(`UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, lesson)
		w.run(`DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		w.run(`DELETE FROM curriculum_subject WHERE id = $1`, english)
	})
	for _, l := range w.learners {
		w.Enrol(lesson, l)
	}
	return own
}

// A teacher may teach one class Mathematics and another's learners only English. What those learners got in
// Mathematics is not theirs to read, in a name or in a total.
func TestLearnersTaughtAnotherSubjectAreInNoTotal(t *testing.T) {
	w := newRoom(t)
	id, first, second := w.exercise()
	for _, l := range w.learners[:5] {
		w.try(id, l, first, second, 1, 1)
	}
	own := w.taughtEnglish()
	w.try(id, own, first, second, 0, 0)

	// The same assignment, set for both Mathematics classes and marked for a learner of each.
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, title, instructions, is_published, topic_id, created_by_id, builder_config, created_at)
		VALUES ('assignment', 'manual_school_test', 20, 'Selling maize', '', true, $1, $2, '{"format": "homework"}', now()) RETURNING id`, w.topic, w.teacher)
	w.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2), ($1, $3)`, work, w.class, w.theirs)
	for learner, score := range map[int64]int{w.learners[0]: 20, own: 5} {
		handed := w.id(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', now(), '{}') RETURNING id`, work, learner)
		w.run(`INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) VALUES ($1, $2, '', now(), '{}')`, handed, score)
	}

	for key, average := range map[string]int{fmt.Sprintf("exercise-%d", id): 0, fmt.Sprintf("work-%d", work): 25} {
		var d Detail
		if code := w.read(w.other, pathResults+key+"/", &d); code != http.StatusOK {
			t.Fatalf("%s: status %d", key, code)
		}
		if d.Summary.Marked != 1 || *d.Summary.Average != average || len(d.Results) != 1 {
			t.Errorf("%s counts %d learners, average %d, with %d named; want only their own one, %d", key, d.Summary.Marked, *d.Summary.Average, len(d.Results), average)
		}
		for _, q := range d.Questions {
			if q.Tried != 1 {
				t.Errorf("%s: %d tried %q, want 1", key, q.Tried, q.Name)
			}
		}
	}
}

func TestQuestionsMetInAnotherTeachersLessonsDoNotCountAsMet(t *testing.T) {
	w := newRoom(t)
	w.taughtEnglish()
	easy := w.practice("The first steps", "foundation", "maple", nil)
	w.practice("The next steps", "standard", "maple", nil)
	for _, l := range w.learners {
		w.run(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, self_checks, score, max_score, checked) VALUES ($1, $2, '{}', '[]', '{}', 0, 1, true)`, easy, l)
	}
	var s Study
	if code := w.read(w.other, fmt.Sprintf("%s?topic=%d", pathStudy, w.topic), &s); code != http.StatusOK || len(s.Options) != 2 {
		t.Fatalf("status %d, study %+v", code, s)
	}
	if s.Options[0].Ref != fmt.Sprintf("exercise:%d", easy) {
		t.Errorf("the easiest comes first for a class that never met it, not %v", titlesOf(s))
	}
}
