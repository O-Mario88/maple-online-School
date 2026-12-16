package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The For Schools results card works its figures out from open schools' own records
// (internal/site/schools.go, SiteSchoolResults). This stores the sample's cohort (publicPages.schoolResultsCohort,
// mobile/src/mock/school-results.ts) at the network sample schools: each school's teacher, its learners as
// active student members, their marked tests and their registers for the last school days of this term.

// cohortRegisterDays is how many school days each cohort register covers (the sample's REGISTER_DAYS).
const cohortRegisterDays = 20

// cohortJoinedDaysAgo is how long before the seed ran the cohort joined their schools: before every test.
const cohortJoinedDaysAgo = 120

type cohortMark struct {
	Percent float64 `json:"percent"`
	DaysAgo int     `json:"daysAgo"`
}

type cohortLearner struct {
	Name   string       `json:"name"`
	Marks  []cohortMark `json:"marks"`
	Absent []int        `json:"absent"`
	Late   []int        `json:"late"`
}

type cohortSchool struct {
	School   string          `json:"school"`
	Teacher  string          `json:"teacher"`
	Subject  string          `json:"subject"`
	Learners []cohortLearner `json:"learners"`
}

func checkCohortLearner(school string, l cohortLearner) error {
	if l.Name == "" {
		return fmt.Errorf("a learner at %s has no name", school)
	}
	for _, m := range l.Marks {
		if m.Percent < 0 || m.Percent > 100 || m.DaysAgo < 0 {
			return fmt.Errorf("%s's mark %.0f%% from %d days ago can't be", l.Name, m.Percent, m.DaysAgo)
		}
	}
	for _, d := range slices.Concat(l.Absent, l.Late) {
		if d < 0 || d >= cohortRegisterDays {
			return fmt.Errorf("%s's register day %d is outside the last %d school days", l.Name, d, cohortRegisterDays)
		}
	}
	return nil
}

// cohortFromExport reads the sample cohort and checks it is whole.
func cohortFromExport(pages pagesExport) ([]cohortSchool, error) {
	var public struct {
		Cohort []cohortSchool `json:"schoolResultsCohort"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return nil, fmt.Errorf("read the sample results cohort: %w", err)
	}
	if len(public.Cohort) == 0 {
		return nil, errors.New("the export has no sample results cohort (publicPages.schoolResultsCohort)")
	}
	for _, s := range public.Cohort {
		if s.School == "" || s.Teacher == "" || s.Subject == "" || len(s.Learners) == 0 {
			return nil, fmt.Errorf("the cohort school %q needs a name, a teacher, a subject and learners", s.School)
		}
		for _, l := range s.Learners {
			if err := checkCohortLearner(s.School, l); err != nil {
				return nil, err
			}
		}
	}
	return public.Cohort, nil
}

// dayStatus is a learner's register mark on one of the last school days (0 is the oldest).
func dayStatus(l cohortLearner, day int) string {
	switch {
	case slices.Contains(l.Absent, day):
		return "absent"
	case slices.Contains(l.Late, day):
		return "late"
	default:
		return "present"
	}
}

// cohortPerson is an account for a cohort member who doesn't sign in. It fails rather than reuse an
// account another sample made, so the cohort never adds records to someone else's pages.
func cohortPerson(ctx context.Context, tx pgx.Tx, name, role string, school int64, member string, now time.Time) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, now(), true, now()) RETURNING id`, emailFor(name), name, role).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("account for %s: %w", name, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at)
		VALUES ($1, $2, $3, 'active', $4)`, id, school, member, now.AddDate(0, 0, -cohortJoinedDaysAgo)); err != nil {
		return 0, fmt.Errorf("%s joining their school: %w", name, err)
	}
	return id, nil
}

// cohortTerm is the school's active term, made to cover the cohort's tests when the school has none.
func cohortTerm(ctx context.Context, tx pgx.Tx, school int64, now time.Time) (int64, error) {
	var term int64
	err := tx.QueryRow(ctx, `SELECT id FROM scheduling_academicterm WHERE institution_id = $1 AND is_active ORDER BY id LIMIT 1`, school).Scan(&term)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
			VALUES ('This term', $1, $2, true, $3) RETURNING id`, now.AddDate(0, 0, -cohortJoinedDaysAgo), now.AddDate(0, 1, 0), school).Scan(&term)
	}
	if err != nil {
		return 0, fmt.Errorf("the term at school %d: %w", school, err)
	}
	return term, nil
}

type cohortPlace struct {
	school, term, teacher int64
	subject               string
	tests                 map[int]int64 // by days ago
}

// test is the school's test handed in daysAgo, made the first time a learner hands it in.
func (p *cohortPlace) test(ctx context.Context, tx pgx.Tx, daysAgo int, at time.Time) (int64, error) {
	if id, ok := p.tests[daysAgo]; ok {
		return id, nil
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published,
		  created_by_id, created_at, term_id, due_at)
		VALUES ($1, '', $2, $3, 100, true, $4, $5, $6, $5) RETURNING id`,
		fmt.Sprintf("%s test %d", p.subject, len(p.tests)+1), assessmentKind, assessmentSource, p.teacher, at, p.term).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("a %s test: %w", p.subject, err)
	}
	p.tests[daysAgo] = id
	return id, nil
}

func storeCohortLearner(ctx context.Context, tx pgx.Tx, p *cohortPlace, l cohortLearner, days []time.Time, now time.Time) error {
	learner, err := cohortPerson(ctx, tx, l.Name, "student", p.school, "student", now)
	if err != nil {
		return err
	}
	for _, m := range l.Marks {
		at := now.AddDate(0, 0, -m.DaysAgo)
		test, err := p.test(ctx, tx, m.DaysAgo, at)
		if err != nil {
			return err
		}
		var sub int64
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
			VALUES ($1, $2, 'graded', $3, '{}') RETURNING id`, test, learner, at).Scan(&sub); err != nil {
			return fmt.Errorf("%s's work: %w", l.Name, err)
		}
		graded := at.Add(24 * time.Hour)
		if graded.After(now) {
			graded = now
		}
		if _, err := tx.Exec(ctx, `INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at) VALUES ($1, $2, '', $3)`,
			sub, m.Percent, graded); err != nil {
			return fmt.Errorf("%s's mark: %w", l.Name, err)
		}
	}
	for i, day := range days {
		if _, err := tx.Exec(ctx, `INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, recorded_by_id, student_id, term_id)
			VALUES ($1, $2, '', now(), $3, $4, $5, $6)`, day.Format(time.DateOnly), dayStatus(l, i), p.school, p.teacher, learner, p.term); err != nil {
			return fmt.Errorf("%s's register: %w", l.Name, err)
		}
	}
	return nil
}

func storeCohortSchool(ctx context.Context, tx pgx.Tx, s cohortSchool, now time.Time) error {
	var school int64
	if err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 AND is_active ORDER BY id LIMIT 1`, s.School).Scan(&school); err != nil {
		return fmt.Errorf("the open school %s: %w", s.School, err)
	}
	term, err := cohortTerm(ctx, tx, school, now)
	if err != nil {
		return err
	}
	teacher, err := cohortPerson(ctx, tx, s.Teacher, "teacher", school, "class_teacher", now)
	if err != nil {
		return err
	}
	p := &cohortPlace{school: school, term: term, teacher: teacher, subject: s.Subject, tests: map[int]int64{}}
	days := lastSchoolDays(now, cohortRegisterDays)
	for _, l := range s.Learners {
		if err := storeCohortLearner(ctx, tx, p, l, days, now); err != nil {
			return err
		}
	}
	return nil
}

// seedSchoolResults stores the sample results cohort; it returns how many learners it stored.
func seedSchoolResults(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	schools, err := cohortFromExport(pages)
	if err != nil {
		return 0, err
	}
	learners := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, s := range schools {
			if err := storeCohortSchool(ctx, tx, s, now); err != nil {
				return err
			}
			learners += len(s.Learners)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return learners, nil
}
