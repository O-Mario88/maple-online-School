package promotion

import (
	"context"
	"fmt"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// alone is a learner with no school, in S2 on Uganda's curriculum, whose one compulsory subject is the test's own.
type alone struct {
	*testkit.World
	learner, teacher, subject, topic, s2, s3 int64
}

func (a alone) one(t *testing.T, sql string, args ...any) int64 {
	t.Helper()
	return school{World: a.World}.one(t, sql, args...)
}

func newAlone(t *testing.T) alone {
	w := testkit.New(t)
	a := alone{World: w, learner: w.Person("student", "", 0), teacher: w.Person("teacher", "", 0), s2: w.ClassLevelNamed("S2"), s3: w.ClassLevelNamed("S3")}
	a.subject = a.one(t, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Progression Test %d", a.learner))
	a.topic = a.one(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Mechanics', 1, $1, $2) RETURNING id`, a.s2, a.subject)
	school{World: w}.run(t, `INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id) VALUES (true, $1, $3), (true, $2, $3)`, a.s2, a.s3, a.subject)
	a.one(t, `INSERT INTO account_setups (account_id, track_id, class_level_id, updated_at)
		SELECT $1, el.track_id, cl.id, '2026-02-01' FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2 RETURNING account_id`, a.learner, a.s2)
	a.one(t, `INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2) RETURNING account_id`, a.learner, a.subject)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM independent_progressions WHERE learner_id = $1`, `DELETE FROM account_setup_subjects WHERE account_id = $1`, `DELETE FROM account_setups WHERE account_id = $1`,
		} {
			if _, err := w.Pool.Exec(context.Background(), q, a.learner); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		for _, q := range []string{
			`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT s.id FROM assessments_submission s JOIN assessments_assessment x ON x.id = s.assessment_id WHERE x.topic_id = $1)`,
			`DELETE FROM assessments_submission WHERE assessment_id IN (SELECT id FROM assessments_assessment WHERE topic_id = $1)`,
			`DELETE FROM assessments_assessment WHERE topic_id = $1`,
		} {
			if _, err := w.Pool.Exec(context.Background(), q, a.topic); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		for _, q := range []string{`DELETE FROM curriculum_subjectcombination WHERE subject_id = $1`, `DELETE FROM curriculum_topic WHERE subject_id = $1`, `DELETE FROM curriculum_subject WHERE id = $1`} {
			if _, err := w.Pool.Exec(context.Background(), q, a.subject); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	return a
}

// marked is a test or assignment of the learner's, out of 20.
func (a alone) marked(t *testing.T, kind string, score int, day string) {
	t.Helper()
	work := a.one(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id)
		VALUES ($1, 'teacher', 20, $2::date, $3, 'Do it.', true, $1, $4) RETURNING id`, kind, day, a.teacher, a.topic)
	sub := a.one(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ('graded', $1::date, '{}', $2, $3, $4) RETURNING id`, day, score, work, a.learner)
	a.one(t, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', $2::date + interval '1 hour', $3) RETURNING id`, score, day, sub)
}

func (a alone) class(t *testing.T) int64 {
	t.Helper()
	return a.one(t, `SELECT class_level_id FROM account_setups WHERE account_id = $1`, a.learner)
}

func (a alone) check(t *testing.T, today string) {
	t.Helper()
	if _, err := MoveIndependent(t.Context(), a.Pool, today); err != nil {
		t.Fatal(err)
	}
}

// Uganda's 2026 ends on 4 December.
func TestALearnerStudyingAloneMovesUpWhenTheyMeetTheTargets(t *testing.T) {
	a := newAlone(t)
	a.marked(t, "quiz", 14, "2026-03-10")
	a.marked(t, "assignment", 14, "2026-07-01")
	a.check(t, "2026-12-04")
	if a.class(t) != a.s2 {
		t.Fatal("the year's last day has not passed, and the learner already moved")
	}
	a.check(t, "2026-12-05")
	if a.class(t) != a.s3 {
		t.Fatal("with 70 the learner moves to S3")
	}
	a.check(t, "2026-12-06")
	if a.class(t) != a.s3 || a.Notes(a.learner, noteProgression) != 1 {
		t.Errorf("they move one class for one year and are told once: class %d, %d notes", a.class(t), a.Notes(a.learner, noteProgression))
	}
	if n := a.one(t, `SELECT count(*) FROM account_setup_subjects WHERE account_id = $1 AND subject_id = $2`, a.learner, a.subject); n != 1 {
		t.Errorf("the subject S3 also has is kept: %d", n)
	}
}

func TestALearnerBelowSixtyStaysAndCanCatchUp(t *testing.T) {
	a := newAlone(t)
	a.marked(t, "quiz", 9, "2026-03-10")
	a.marked(t, "assignment", 12, "2026-07-01")
	a.check(t, "2026-12-05")
	a.check(t, "2026-12-06")
	if a.class(t) != a.s2 || a.Notes(a.learner, noteProgression) != 1 {
		t.Fatalf("below 60 they stay in S2 and are told once: class %d, %d notes", a.class(t), a.Notes(a.learner, noteProgression))
	}
	a.marked(t, "quiz", 20, "2026-12-20")
	a.check(t, "2026-12-21")
	if a.class(t) != a.s3 {
		t.Error("work done in the holiday lifts the average to 70, so they move up")
	}
}

// Passing a class comes from marked work only (Edwin, 2 January 2027). Lessons watched to the end are progress.
func TestWatchingEveryLessonNeverMovesALearnerUp(t *testing.T) {
	a := newAlone(t)
	a.marked(t, "quiz", 9, "2026-03-10")
	a.marked(t, "assignment", 12, "2026-07-01")
	class := a.Class(a.School("Watching School"), a.teacher)
	for range 20 {
		lesson := a.one(t, `INSERT INTO lessons_lesson (title, access_mode, kind, scheduled_at, published_at, created_at, parent_class_id, topic_id)
			VALUES ('Recorded', 'published', 'video', '2026-08-01', '2026-08-01', '2026-08-01', $1, $2) RETURNING id`, class, a.topic)
		a.one(t, `INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 3600, true, '2026-08-02') RETURNING lesson_id`, a.learner, lesson)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM lesson_watch_progress WHERE lesson_id IN (SELECT id FROM lessons_lesson WHERE parent_class_id = $1)`, `DELETE FROM lessons_lesson WHERE parent_class_id = $1`} {
			if _, err := a.Pool.Exec(context.Background(), q, class); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	a.check(t, "2026-12-05")
	if a.class(t) != a.s2 {
		t.Error("twenty lessons watched moved up a learner whose marked work averages 53")
	}
}

func TestTheNextYearsWorkIsNotLastYearsCatchUp(t *testing.T) {
	a := newAlone(t)
	a.marked(t, "quiz", 9, "2026-03-10")
	a.marked(t, "assignment", 12, "2026-07-01")
	a.check(t, "2026-12-05")
	a.marked(t, "quiz", 20, "2027-03-20")
	a.check(t, "2027-03-21")
	if a.class(t) != a.s2 {
		t.Error("work done once 2027 began belongs to 2027")
	}
}

func TestMissingWorkIsNeitherZeroNorAPass(t *testing.T) {
	a := newAlone(t)
	a.check(t, "2026-12-05")
	if a.class(t) != a.s2 {
		t.Error("with nothing marked they stay")
	}
	var suggested string
	if err := a.Pool.QueryRow(t.Context(), `SELECT suggested FROM independent_progressions WHERE learner_id = $1`, a.learner).Scan(&suggested); err != nil || suggested != string(Insufficient) {
		t.Errorf("the year's outcome is %q (%v), want insufficient", suggested, err)
	}
}

func TestSomeoneWhoJoinedAfterTheYearWasNotInIt(t *testing.T) {
	a := newAlone(t)
	a.one(t, `UPDATE account_setups SET updated_at = '2026-12-20' WHERE account_id = $1 RETURNING account_id`, a.learner)
	a.check(t, "2026-12-21")
	if n := a.one(t, `SELECT count(*) FROM independent_progressions WHERE learner_id = $1`, a.learner); n != 0 {
		t.Errorf("%d outcomes for a year they were not here", n)
	}
}

func TestNobodyIsMovedPastANationalExamination(t *testing.T) {
	a := newAlone(t)
	s4 := a.ClassLevelNamed("S4")
	a.one(t, `UPDATE account_setups SET class_level_id = $2 WHERE account_id = $1 RETURNING account_id`, a.learner, s4)
	a.check(t, "2026-12-05")
	if a.class(t) != s4 {
		t.Error("S4 ends in UCE, which decides what comes next")
	}
}
