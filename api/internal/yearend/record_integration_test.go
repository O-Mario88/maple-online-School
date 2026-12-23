package yearend

import (
	"context"
	"fmt"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// yearWorld is an independent S2 learner's 2026 in one subject: tests, assignments and Activities of Integration
// marked on the days given.
type yearWorld struct {
	w                                 *testkit.World
	learner, teacher, subject, level  int64
	topic, rubric, criterion, version int64
}

func (y yearWorld) scalar(q string, args ...any) int64 {
	y.w.T.Helper()
	var id int64
	if err := y.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		y.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func (y yearWorld) exec(q string, args ...any) {
	y.w.T.Helper()
	if _, err := y.w.Pool.Exec(context.Background(), q, args...); err != nil {
		y.w.T.Fatalf("fixture: %v", err)
	}
}

func newYearWorld(t *testing.T) yearWorld {
	t.Helper()
	w := testkit.New(t)
	y := yearWorld{w: w, learner: w.Person("student", "", 0), teacher: w.Person("teacher", "", 0)}
	y.level = w.ClassLevelNamed("S2")
	y.subject = y.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Year Test %d", y.learner))
	y.topic = y.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Mechanics', 1, $1, $2) RETURNING id`, y.level, y.subject)
	y.version = y.scalar(`SELECT id FROM curriculum_curriculumversion ORDER BY is_active DESC, id LIMIT 1`)
	y.rubric = y.scalar(`INSERT INTO assessment_rubrics (title, origin) VALUES ('Year test rubric', 'maple_formative') RETURNING id`)
	y.criterion = y.scalar(`INSERT INTO assessment_rubric_criteria (rubric_id, position, name, descriptor_further_practice, descriptor_developing,
		descriptor_demonstrating) VALUES ($1, 1, 'Explains', 'a', 'b', 'c') RETURNING id`, y.rubric)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learning_activities WHERE subject_id = $1`, y.subject)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessment_rubrics WHERE id = $1`, y.rubric)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE topic_id = $1`, y.topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, y.topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, y.subject)
	})
	return y
}

// marked records a test or assignment scored out of 20, marked on day.
func (y yearWorld) marked(kind string, score int, day string) {
	a := y.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id)
		VALUES ($1, 'teacher', 20, $2::date, $3, 'Do it.', true, $1, $4) RETURNING id`, kind, day, y.teacher, y.topic)
	s := y.scalar(`INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ('graded', $1::date, '{}', $2, $3, $4) RETURNING id`, day, score, a, y.learner)
	y.scalar(`INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', $2::date + interval '1 hour', $3) RETURNING id`, score, day, s)
}

// activity records an Activity of Integration assessed at level on day.
func (y yearWorld) activity(level, day string) {
	a := y.scalar(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, status, published_at)
		VALUES ('integration', 'Year test activity', $1, $2, $3, $4, 'maple', 'published', $5::date) RETURNING id`, y.version, y.level, y.subject, y.rubric, day)
	at := y.scalar(`INSERT INTO activity_attempts (activity_id, learner_id, status, submitted_at, submissions) VALUES ($1, $2, 'assessed', $3::date, 1) RETURNING id`, a, y.learner, day)
	as := y.scalar(`INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, assessed_at) VALUES ($1, $2, 'assessed', $3::date + interval '2 hours') RETURNING id`, at, y.teacher, day)
	y.scalar(`INSERT INTO activity_assessment_criteria (assessment_id, criterion_id, level) VALUES ($1, $2, $3) RETURNING assessment_id`, as, y.criterion, level)
}

func (y yearWorld) subjectIn(r Record) SubjectYear {
	y.w.T.Helper()
	for _, s := range r.Subjects {
		if s.ID == y.subject {
			return s
		}
	}
	y.w.T.Fatalf("the subject is in the year: %+v", r.Subjects)
	return SubjectYear{}
}

// Edwin, 23 Dec 2026: the year is complete once Terms 1, 2 and 3 are, and its assessments, assignments and projects
// make the result. A term is complete in a subject the learner studies once some of its work there was assessed.
func TestAnIndependentLearnersYearIsCompletedTermByTerm(t *testing.T) {
	y := newYearWorld(t)
	ctx := context.Background()
	// Uganda 2026: Term 1 10 Feb–1 May, Term 2 25 May–21 Aug, Term 3 14 Sep–4 Dec.
	y.marked("quiz", 12, "2026-03-10")        // Term 1 test, 0.6
	y.activity("demonstrating", "2026-04-02") // Term 1 activity, 1
	y.marked("assignment", 10, "2026-05-10")  // in the holiday after Term 1, so Term 1's: 0.5
	y.marked("quiz", 16, "2026-07-01")        // Term 2 test, 0.8

	r, err := Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	s := y.subjectIn(r)
	if fmt.Sprint(s.Terms) != "[1 2]" || r.Complete {
		t.Errorf("Term 3 has no work yet, so the year isn't complete: %+v, complete %v", s, r.Complete)
	}
	if s.Result == nil || *s.Result != (Result{Formative: 15, Summative: 56, Total: 71, Grade: "B", Descriptor: "Very Good"}) {
		t.Errorf("the year's work so far still gives its result: %+v", s.Result)
	}

	y.activity("developing", "2026-10-20") // Term 3 activity, 2/3
	if r, _ = Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-04"); r.Ended || r.Complete {
		t.Errorf("on Term 3's last day the year hasn't ended: ended %v complete %v", r.Ended, r.Complete)
	}
	r, err = Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	if s = y.subjectIn(r); fmt.Sprint(s.Terms) != "[1 2 3]" || !r.Ended || !r.Complete {
		t.Errorf("every term has work and the year has ended: %+v, ended %v complete %v", s, r.Ended, r.Complete)
	}
	// Formative (0.5 + 1 + 2/3) / 3 = 0.722 → 14.4 of 20; summative 56 of 80.
	if s.Result == nil || s.Result.Formative != 14.4 || s.Result.Total != 70.4 || s.Result.Grade != "B" {
		t.Errorf("the year's result: %+v", s.Result)
	}

	// Work marked before the year began, or after it ended, isn't the year's.
	y.marked("quiz", 0, "2026-01-20")
	y.marked("quiz", 0, "2026-12-20")
	if r, _ = Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-30"); y.subjectIn(r).Result.Summative != 56 {
		t.Errorf("work outside the year's terms counted: %+v", y.subjectIn(r).Result)
	}
}

// A year Maple has no calendar for can't be completed.
func TestAYearWithoutACalendarIsNeverComplete(t *testing.T) {
	y := newYearWorld(t)
	y.marked("quiz", 20, "2031-03-10")
	r, err := Year(context.Background(), y.w.Pool, y.learner, y.level, 2031, "2032-01-01")
	if err != nil || r.Ended || r.Complete || len(r.Terms) != 0 {
		t.Errorf("no calendar: %+v %v", r, err)
	}
}

// Only Lower Secondary's year-end rule is published so far; other levels show their work and no result until theirs is
// (plan: Advanced Secondary's constructs, Kenya's KNEC bands, and Primary awaiting Edwin).
func TestALevelWithoutItsRuleShowsNoResult(t *testing.T) {
	y := newYearWorld(t)
	ctx := context.Background()
	y.level = y.w.ClassLevelNamed("S5")
	if _, err := y.w.Pool.Exec(ctx, `UPDATE curriculum_topic SET class_level_id = $1 WHERE id = $2`, y.level, y.topic); err != nil {
		t.Fatal(err)
	}
	y.marked("quiz", 12, "2026-03-10")
	y.activity("demonstrating", "2026-04-02")
	r, err := Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	if s := y.subjectIn(r); s.Result != nil || r.Complete {
		t.Errorf("S5 has no published year-end rule yet: %+v complete %v", s.Result, r.Complete)
	}
}

// Edwin, 23 Dec 2026: Primary's year follows secondary CBC's rule, as Maple's own until NCDC publishes one.
func TestAPrimaryYearFollowsTheSecondaryRule(t *testing.T) {
	y := newYearWorld(t)
	ctx := context.Background()
	y.level = y.w.ClassLevelNamed("P6")
	y.exec(`UPDATE curriculum_topic SET class_level_id = $1 WHERE id = $2`, y.level, y.topic)
	y.marked("quiz", 12, "2026-03-10")
	y.marked("assignment", 10, "2026-05-10")
	y.activity("demonstrating", "2026-04-02")
	y.marked("quiz", 16, "2026-07-01")
	r, err := Year(ctx, y.w.Pool, y.learner, y.level, 2026, "2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	if s := y.subjectIn(r); s.Result == nil || *s.Result != (Result{Formative: 15, Summative: 56, Total: 71, Grade: "B", Descriptor: "Very Good"}) {
		t.Errorf("P6's result: %+v", s.Result)
	}
}
