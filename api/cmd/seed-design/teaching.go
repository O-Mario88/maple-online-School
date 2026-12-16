package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

const (
	liveCapacity     = 40
	liveProvider     = "google_meet"
	formativeShare   = 0.2 // NCDC: formative out of 20, summative out of 80
	assessmentKind   = "assignment"
	assessmentSource = "manual_school_test" // what the API's own CreateAssessment writes
)

// The design dates sit in early November 2026. Upcoming lessons and live classes move with today,
// so on any day the earliest is tomorrow and the rest keep their spacing.
func upcoming(dates []string) (func(string) (time.Time, error), error) {
	var first time.Time
	for _, d := range dates {
		t, err := time.Parse(time.RFC3339, d)
		if err != nil {
			return nil, fmt.Errorf("unreadable date %q", d)
		}
		if first.IsZero() || t.Before(first) {
			first = t
		}
	}
	tomorrow := time.Now().Truncate(24*time.Hour).AddDate(0, 0, 1)
	shift := tomorrow.Sub(first.Truncate(24 * time.Hour))
	return func(d string) (time.Time, error) {
		t, err := time.Parse(time.RFC3339, d)
		if err != nil {
			return time.Time{}, fmt.Errorf("unreadable date %q", d)
		}
		return t.Add(shift), nil
	}, nil
}

func (s *seeder) seedLessons() error {
	lessons, err := apiList[apiLesson](s.data, "/api/v1/lessons/lesson/")
	if err != nil {
		return err
	}
	live, err := apiList[apiLive](s.data, "/api/v1/live-sessions/live-session/")
	if err != nil {
		return err
	}
	var dates []string
	for _, l := range lessons {
		dates = append(dates, l.ScheduledAt)
	}
	for _, l := range live {
		dates = append(dates, l.ScheduledStart)
	}
	when, err := upcoming(dates)
	if err != nil {
		return err
	}
	byClass := map[int64]int64{} // class -> its first lesson, which a live class hangs off
	for _, l := range lessons {
		at, err := when(l.ScheduledAt)
		if err != nil {
			return err
		}
		id, err := s.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ($1, $2, $3, now(), now(), $4) RETURNING id`, l.Title, l.AccessMode, at, s.classes[l.ParentClass])
		if err != nil {
			return fmt.Errorf("lesson %s: %w", l.Title, err)
		}
		s.lessons[l.ID] = id
		if _, ok := byClass[l.ParentClass]; !ok {
			byClass[l.ParentClass] = id
		}
	}
	for _, l := range live {
		start, err := when(l.ScheduledStart)
		if err != nil {
			return err
		}
		lesson, ok := byClass[l.HostClass]
		if !ok {
			return fmt.Errorf("live class %s has no lesson in its class", l.Title)
		}
		err = s.exec(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
			  enrolled_count, status, artifact_sync_status, lesson_id)
			VALUES ($1, $2, $3, $4, $5, 0, 'scheduled', 'none', $6)`, l.JoinURL, liveProvider, start, l.DurationMinutes, liveCapacity, lesson)
		if err != nil {
			return fmt.Errorf("live class %s: %w", l.Title, err)
		}
	}
	return nil
}

func (s *seeder) classTeacher(class int64) (int64, error) {
	return s.scalar(`SELECT teacher_id FROM classes_class WHERE id = $1`, class)
}

func (s *seeder) seedAssessments() error {
	items, err := apiList[apiAssessment](s.data, "/api/v1/assessments/assessment/")
	if err != nil {
		return err
	}
	dues := make([]string, 0, len(items))
	for _, a := range items {
		if a.DueAt != "" {
			dues = append(dues, a.DueAt)
		}
	}
	// Due dates move with today like lessons do: the earliest is tomorrow, the rest keep their spacing.
	dueOn, err := upcoming(dues)
	if err != nil {
		return err
	}
	for _, a := range items {
		class := s.classes[a.ParentClass]
		teacher, err := s.classTeacher(class)
		if err != nil {
			return fmt.Errorf("teacher of %s: %w", a.Title, err)
		}
		var due any
		if a.DueAt != "" {
			t, err := dueOn(a.DueAt)
			if err != nil {
				return err
			}
			due = endOfSchoolDay(t)
		}
		kind := a.Type
		if kind == "" {
			kind = assessmentKind
		}
		id, err := s.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published,
			  created_by_id, created_at, term_id, due_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9) RETURNING id`,
			a.Title, a.Instructions, kind, assessmentSource, a.MaxScore, a.IsPublished, teacher, s.terms[s.classSchool[class]], due)
		if err != nil {
			return fmt.Errorf("assignment %s: %w", a.Title, err)
		}
		s.assessments[a.ID] = id
		s.assessmentClass[id] = class
		if err := s.exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, class); err != nil {
			return fmt.Errorf("the class of %s: %w", a.Title, err)
		}
	}
	subs, err := apiList[apiSubmission](s.data, "/api/v1/assessments/submission/")
	if err != nil {
		return err
	}
	for _, sub := range subs {
		student, err := s.user(s.fakeStudents[sub.Student])
		if err != nil {
			return err
		}
		// Only a learner in the class the work is set for hands it in.
		if in, err := s.enrolled(student, s.assessmentClass[s.assessments[sub.Assessment]]); err != nil || !in {
			if err != nil {
				return err
			}
			continue
		}
		answers, err := json.Marshal(map[string]string{"text": sub.TextEntry})
		if err != nil {
			return err
		}
		id, err := s.scalar(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, s.assessments[sub.Assessment], student, sub.Status, sub.SubmittedAt, answers)
		if err != nil {
			return fmt.Errorf("submission %d: %w", sub.ID, err)
		}
		s.submissions[sub.ID] = id
	}
	grades, err := apiList[apiGradeRecord](s.data, "/api/v1/grading/records/")
	if err != nil {
		return err
	}
	for _, g := range grades {
		submission, ok := s.submissions[g.Submission]
		if !ok {
			continue // its work was handed in by a learner outside the class
		}
		err := s.exec(`INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at) VALUES ($1, $2, $3, $4)`,
			submission, g.Score, g.Feedback, g.GradedAt)
		if err != nil {
			return fmt.Errorf("grade for submission %d: %w", g.Submission, err)
		}
	}
	return nil
}

// split turns a total out of 100 into NCDC formative (of 20) and summative (of 80) marks.
func split(total float64) (float64, float64) {
	formative := math.Round(total * formativeShare)
	return formative, total - formative
}

func (s *seeder) subjectGrade(student, class, by int64, total float64) error {
	formative, summative := split(total)
	band := reports.Band(total)
	return s.exec(`INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score,
		  total_score, grade_letter, descriptor, finalized_by_id, finalized_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
		ON CONFLICT (student_id, assigned_class_id, term_id) WHERE subject_id IS NULL DO NOTHING`,
		student, class, s.terms[s.classSchool[class]], formative, summative, band.Total, band.Grade, band.Descriptor, by)
}

// seedMarks: the fake API's subject marks and published report cards, and the Primary 4A marks
// from the report-cards design.
func (s *seeder) seedMarks() error {
	cards, err := apiList[apiReport](s.data, "/api/v1/grading/reports/")
	if err != nil {
		return err
	}
	classOf := map[int64]int64{} // fake learner -> the class their report card is for
	for _, c := range cards {
		classOf[c.Student] = s.classes[c.ClassID]
	}
	subjects, err := apiList[apiSubjectGrade](s.data, "/api/v1/grading/subjects/")
	if err != nil {
		return err
	}
	for _, g := range subjects {
		if err := s.fakeMark(g.Student, classOf[g.Student], g.Score); err != nil {
			return err
		}
	}
	for _, c := range cards {
		if err := s.reportCard(c, classOf[c.Student]); err != nil {
			return err
		}
	}
	return s.designMarks()
}

func (s *seeder) fakeMark(fakeStudent, class int64, score string) error {
	student, err := s.user(s.fakeStudents[fakeStudent])
	if err != nil {
		return err
	}
	if in, err := s.enrolled(student, class); err != nil || !in {
		return err // a learner not in the class has no mark in it
	}
	teacher, err := s.classTeacher(class)
	if err != nil {
		return err
	}
	total, err := strconv.ParseFloat(score, 64)
	if err != nil {
		return fmt.Errorf("unreadable mark %q", score)
	}
	return s.subjectGrade(student, class, teacher, total)
}

func (s *seeder) reportCard(c apiReport, class int64) error {
	student, err := s.user(s.fakeStudents[c.Student])
	if err != nil {
		return err
	}
	school := s.classSchool[class]
	if s.isDesignLearner(s.fakeStudents[c.Student]) {
		// The design learner's report card is his own school's, for the classes he is in there.
		school = s.schools[1]
	} else if in, err := s.enrolled(student, class); err != nil || !in {
		return err // a learner not in the class has no report card for it
	}
	total, err := strconv.ParseFloat(c.OverallScore, 64)
	if err != nil {
		return fmt.Errorf("unreadable overall score %q", c.OverallScore)
	}
	return s.exec(`INSERT INTO grading_reportcard (overall_score, overall_grade_letter, class_teacher_remarks, headteacher_remarks,
		  is_published, published_at, generated_at, institution_id, student_id, term_id)
		VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 THEN now() END, now(), $6, $7, $8)`,
		total, reports.Band(total).Grade, c.TeacherComment, c.HeadteacherComment, c.IsPublished, school, student, s.terms[school])
}

func (s *seeder) designMarks() error {
	class := s.designClasses["Primary 4A"]
	teacher, err := s.classTeacher(class)
	if err != nil {
		return err
	}
	for _, m := range s.data.School.Marks {
		student, err := s.schoolLearner(m.Name)
		if err != nil {
			return err
		}
		if err := s.subjectGrade(student, class, teacher, float64(m.Marks)); err != nil {
			return fmt.Errorf("mark for %s: %w", m.Name, err)
		}
	}
	return nil
}

// seedCardTotals sets every report card's overall score and grade the way the API does when it builds
// a card (db/queries/reports.sql StudentTermAverage): the mean of the learner's subject totals for the
// term within the card's school. It runs after every mark is in, so a card never contradicts the
// marks beneath it; a card whose learner has no marks keeps the sample's figure.
func (s *seeder) seedCardTotals() error {
	rows, err := s.pool.Query(s.ctx, `
		SELECT rc.id, avg(g.total_score)::float8
		FROM grading_reportcard rc
		JOIN grading_subjectgrade g ON g.student_id = rc.student_id AND g.term_id = rc.term_id
		JOIN classes_class c ON c.id = g.assigned_class_id AND c.institution_id = rc.institution_id
		GROUP BY rc.id`)
	if err != nil {
		return fmt.Errorf("report card means: %w", err)
	}
	type mean struct {
		card  int64
		value float64
	}
	var means []mean
	for rows.Next() {
		var m mean
		if err := rows.Scan(&m.card, &m.value); err != nil {
			rows.Close()
			return err
		}
		means = append(means, m)
	}
	rows.Close()
	for _, m := range means {
		total := math.Round(m.value*100) / 100
		if err := s.exec(`UPDATE grading_reportcard SET overall_score = $1, overall_grade_letter = $2 WHERE id = $3`, total, reports.Band(total).Grade, m.card); err != nil {
			return fmt.Errorf("report card %d: %w", m.card, err)
		}
	}
	return nil
}

// schoolDueHour is when work set in the designs falls due: 17:00, the end of the school day.
const schoolDueHour = 17

// endOfSchoolDay is 17:00 in Kampala on the day t falls on there; the designs' "23:59 UTC" would be 02:59.
func endOfSchoolDay(t time.Time) time.Time {
	kampala, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		kampala = time.FixedZone("EAT", 3*60*60) // Kampala keeps UTC+3 all year
	}
	local := t.In(kampala)
	return time.Date(local.Year(), local.Month(), local.Day(), schoolDueHour, 0, 0, 0, kampala)
}

// setUnsetWork sets each piece of sample work that names no class for its author's classes that the
// learners who handed it in are in. Work no learner of the author handed in stays the teacher's own:
// a learner sees only work set for a class they are in.
func setUnsetWork(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	tag, err := pool.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id)
		SELECT DISTINCT a.id, c.id
		FROM assessments_assessment a
		JOIN assessments_submission s ON s.assessment_id = a.id
		JOIN classes_classenrollment e ON e.student_id = s.student_id AND e.status = 'active'
		JOIN classes_class c ON c.id = e.enrolled_class_id AND c.teacher_id = a.created_by_id
		WHERE NOT EXISTS (SELECT 1 FROM assessment_classes t WHERE t.assessment_id = a.id)`)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
