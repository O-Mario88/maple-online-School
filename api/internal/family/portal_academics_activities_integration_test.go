package family

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// Audit finding F-39: the child's assessed activities count beside their assignments, as they stand after a correction,
// and an activity still to do is on the list with the rest of their work.
func TestActivitiesAreOnTheParentsAcademicsPage(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool))
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	level := f.w.ClassLevel()
	subject := f.id(t, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Family Science %d", f.student))
	version := f.id(t, `SELECT id FROM curriculum_curriculumversion ORDER BY is_active DESC, id LIMIT 1`)
	rubric := f.id(t, `INSERT INTO assessment_rubrics (title, origin) VALUES ('Family test rubric', 'maple_formative') RETURNING id`)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM learning_activities WHERE subject_id = $1`, subject)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM assessment_rubrics WHERE id = $1`, rubric)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	criterion := f.id(t, `INSERT INTO assessment_rubric_criteria (rubric_id, position, name, descriptor_further_practice, descriptor_developing, descriptor_demonstrating, max_marks)
		VALUES ($1, 1, 'Explains', 'a', 'b', 'c', 20) RETURNING id`, rubric)
	byLevel := f.id(t, `INSERT INTO assessment_rubric_criteria (rubric_id, position, name, descriptor_further_practice, descriptor_developing, descriptor_demonstrating)
		VALUES ($1, 2, 'Reflects', 'a', 'b', 'c') RETURNING id`, rubric)
	activity := func(title string, followUp bool, due *time.Time) int64 {
		return f.id(t, `INSERT INTO learning_activities (kind, title, framing, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, institution_id,
			  status, published_at, created_by, audience, audience_class_id, follow_up_only, due_at)
			VALUES ('integration', $1, 'Plan it first.', $2, $3, $4, $5, 'school', $6, 'published', now(), $7, 'class', $8, $9, $10) RETURNING id`,
			title, version, level, subject, rubric, f.school, f.teacher, class, followUp, due)
	}
	assess := func(activity, criterion int64, marks *int, said string) {
		attempt := f.id(t, `INSERT INTO activity_attempts (activity_id, learner_id, status, submitted_at, submissions) VALUES ($1, $2, 'assessed', now(), 1)
			ON CONFLICT (activity_id, learner_id) DO UPDATE SET status = 'assessed' RETURNING id`, activity, f.student)
		f.exec(t, `UPDATE activity_assessments SET superseded_at = now() WHERE attempt_id = $1`, attempt)
		as := f.id(t, `INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, feedback) VALUES ($1, $2, 'assessed', $3) RETURNING id`, attempt, f.teacher, said)
		f.exec(t, `INSERT INTO activity_assessment_criteria (assessment_id, criterion_id, level, marks) VALUES ($1, $2, 'developing', $3)`, as, criterion, marks)
	}
	marks := func(n int) *int { return &n }
	marked := activity("Water at school", false, nil)
	assess(marked, criterion, marks(5), "First marking.")
	assess(marked, criterion, marks(15), "Clear reasons.")
	assess(activity("By level alone", false, nil), byLevel, nil, "Good reflection.")
	assess(activity("A follow-up check", true, nil), criterion, marks(2), "Again soon.")
	soon := time.Now().Add(30 * time.Hour)
	todo := activity("School garden", false, &soon)

	page := f.academicsOf(t, parent, "")
	grades := rowsOf(page, "grades")
	if len(grades) != 1 || grades[0]["assessment"] != "Water at school" || grades[0]["score"] != 75.0 || grades[0]["comment"] != "Clear reasons." || grades[0]["id"] != float64(-marked) {
		t.Errorf("one assessed activity with marks, as corrected: %v", grades)
	}
	if s := rowsOf(page, "subjects"); len(s) != 1 || s[0]["score"] != 75.0 {
		t.Errorf("15 of 20: %v", s)
	}
	h := rowsOf(page, "homework")
	if len(h) != 1 || h[0]["title"] != "School garden" || h[0]["id"] != float64(-todo) || h[0]["instructions"] != "Plan it first." {
		t.Errorf("the activity still to do: %v", h)
	}
	f.exec(t, `INSERT INTO activity_attempts (activity_id, learner_id, status, submitted_at, submissions) VALUES ($1, $2, 'submitted', now(), 1)`, todo, f.student)
	if h := rowsOf(f.academicsOf(t, parent, ""), "homework"); len(h) != 0 {
		t.Errorf("handed in, so nothing is left to do: %v", h)
	}
}
