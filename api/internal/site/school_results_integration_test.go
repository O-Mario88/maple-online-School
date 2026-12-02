package site

import (
	"context"
	"fmt"
	"math"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// resultsWorld is a school of its own: learners with marked work and registers, beside a closed school
// and a teacher whose rows never count.
type resultsWorld struct {
	exec func(query string, args ...any) int64
}

const resultsTestEmail = "test-results-%s@example.test"

func clearResultsWorld(run func(string)) {
	for _, q := range []string{
		`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT s.id FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id WHERE a.title LIKE 'Test results%')`,
		`DELETE FROM assessments_submission WHERE assessment_id IN (SELECT id FROM assessments_assessment WHERE title LIKE 'Test results%')`,
		`DELETE FROM assessments_assessment WHERE title LIKE 'Test results%'`,
		`DELETE FROM attendance_dailyregister WHERE institution_id IN (SELECT id FROM institutions_institution WHERE name LIKE 'Test Results%')`,
		`DELETE FROM institutions_institutionmembership WHERE institution_id IN (SELECT id FROM institutions_institution WHERE name LIKE 'Test Results%')`,
		`DELETE FROM scheduling_academicterm WHERE institution_id IN (SELECT id FROM institutions_institution WHERE name LIKE 'Test Results%')`,
		`DELETE FROM institutions_institution WHERE name LIKE 'Test Results%'`,
		`DELETE FROM accounts_user WHERE email LIKE 'test-results-%@example.test'`,
	} {
		run(q)
	}
}

func (r resultsWorld) school(name, slug string, active bool) (int64, int64) {
	school := r.exec(`INSERT INTO institutions_institution (name, slug, logo, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period)
		VALUES ($1, $2, '', '', '', 'UG', '', 'basic', $3, now(), '[]', '', false) RETURNING id`, name, slug, active)
	term := r.exec(`INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Test term', current_date - 60, current_date + 30, true, $1) RETURNING id`, school)
	return school, term
}

func (r resultsWorld) person(key string, school int64, role string) int64 {
	user := r.exec(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role, whatsapp_opt_in, is_active,
		  is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, now(), true, now()) RETURNING id`, fmt.Sprintf(resultsTestEmail, key), "Test "+key, role)
	r.exec(`INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at)
		VALUES ($1, $2, $3, 'active', now()) RETURNING id`, user, school, role)
	return user
}

// mark hands in a piece of work daysAgo and marks it score out of max.
func (r resultsWorld) mark(learner int64, daysAgo int, score, max float64) {
	work := r.exec(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_at)
		VALUES ('Test results work', '', 'assignment', 'teacher', $1, true, now()) RETURNING id`, max)
	at := time.Now().AddDate(0, 0, -daysAgo)
	sub := r.exec(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
		VALUES ($1, $2, 'graded', $3, '{}') RETURNING id`, work, learner, at)
	r.exec(`INSERT INTO grading_graderecord (submission_id, score, graded_at) VALUES ($1, $2, $3) RETURNING id`, sub, score, at)
}

func (r resultsWorld) register(school, term, learner int64, daysAgo int, status string) {
	r.exec(`INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, student_id, term_id)
		VALUES (current_date - $1::int, $2, '', now(), $3, $4, $5) RETURNING id`, daysAgo, status, school, learner, term)
}

func TestSchoolResultsAreWorkedOutFromSchoolsOwnRecords(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	q := dbgen.New(w.Pool)
	run := func(query string) { _, _ = w.Pool.Exec(context.Background(), query) }
	clearResultsWorld(run)
	t.Cleanup(func() { clearResultsWorld(run) })
	r := resultsWorld{exec: func(query string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
		return id
	}}

	before, err := q.SiteSchoolResults(ctx, passMark)
	if err != nil {
		t.Fatal(err)
	}

	school, term := r.school("Test Results School", "test-results-open", true)
	closed, closedTerm := r.school("Test Results Closed School", "test-results-closed", false)
	a, b, c, d := r.person("a", school, "student"), r.person("b", school, "student"), r.person("c", school, "student"), r.person("d", school, "student")
	teacher := r.person("teacher", school, "class_teacher")
	gone := r.person("gone", closed, "student")

	r.mark(a, 60, 40, 100) // a rises 30 points and handed in work this month
	r.mark(a, 10, 70, 100)
	r.mark(b, 400, 10, 100) // last year's work doesn't count
	r.mark(b, 40, 40, 50)   // b's only mark this year: 80%, not this month
	r.mark(c, 20, 25, 50)   // c falls 5 points: 50% then 45%
	r.mark(c, 5, 45, 100)
	r.mark(teacher, 5, 90, 100) // a teacher's work isn't a learner's
	r.mark(gone, 5, 90, 100)    // nor a closed school's learner's
	r.register(school, term, a, 3, "present")
	r.register(school, term, a, 2, "late")
	r.register(school, term, d, 3, "present")
	r.register(school, term, d, 2, "absent")
	r.register(closed, closedTerm, gone, 2, "absent")

	after, err := q.SiteSchoolResults(ctx, passMark)
	if err != nil {
		t.Fatal(err)
	}
	counts := []struct {
		what      string
		got, want int64
	}{
		{"learners at open schools", after.Learners - before.Learners, 4},
		{"open schools with learners", after.Schools - before.Schools, 1},
		{"learners who handed in work in the last 30 days", after.ActiveLearners - before.ActiveLearners, 2},
		{"learners with two or more marks this year", after.RisingLearners - before.RisingLearners, 2},
		{"learners with marks this year", after.MarkedLearners - before.MarkedLearners, 3},
		{"marks this year", after.Marks - before.Marks, 5},
		{"marks at the pass mark or above", after.PassedMarks - before.PassedMarks, 3},
		{"learners on this term's registers", after.RegisteredLearners - before.RegisteredLearners, 2},
		{"register marks this term", after.RegisterMarks - before.RegisterMarks, 4},
		{"days present or late", after.AttendedMarks - before.AttendedMarks, 3},
	}
	for _, n := range counts {
		if n.got != n.want {
			t.Errorf("%s: added %d, want %d", n.what, n.got, n.want)
		}
	}
	if rise := after.RisePoints - before.RisePoints; math.Abs(rise-25) > 0.001 {
		t.Errorf("each learner's rise is their latest mark less their first (+30 and -5): added %.3f, want 25", rise)
	}
}

func TestSchoolResultsShowOnlyFiguresEnoughLearnersAreBehind(t *testing.T) {
	words := StoredResults{Title: "Real Results for Schools", Rise: "Average rise in marks", Active: "Learners handing in work this month", Passed: "Marked work passed", Attendance: "School-day attendance this term"}
	row := dbgen.SiteSchoolResultsRow{
		Learners: 80, Schools: 5, ActiveLearners: 52,
		RisingLearners: 40, RisePoints: 290,
		MarkedLearners: 60, Marks: 200, PassedMarks: 173,
		RegisteredLearners: 29, RegisterMarks: 500, AttendedMarks: 470,
	}
	got := schoolResults(words, row)
	if got == nil || got.Title != "Real Results for Schools" || got.Learners != 80 || got.Schools != 5 {
		t.Fatalf("the card with its title and who is behind it: %+v", got)
	}
	want := []ResultFigure{
		{Key: "rise", Value: 7, Label: "Average rise in marks"},
		{Key: "active", Value: 65, Label: "Learners handing in work this month"},
		{Key: "passed", Value: 87, Label: "Marked work passed"},
	}
	if len(got.Figures) != len(want) {
		t.Fatalf("attendance has only 29 learners behind it and stays hidden: %+v", got.Figures)
	}
	for i, f := range want {
		if got.Figures[i] != f {
			t.Errorf("figure %d = %+v, want %+v", i, got.Figures[i], f)
		}
	}

	if schoolResults(words, dbgen.SiteSchoolResultsRow{Learners: resultsCohort - 1, ActiveLearners: 10, MarkedLearners: resultsCohort - 1, Marks: 40, PassedMarks: 30}) != nil {
		t.Error("with fewer learners than the cohort the card isn't shown at all")
	}
	if schoolResults(StoredResults{}, row) != nil {
		t.Error("without its stored words the card isn't shown")
	}
}
