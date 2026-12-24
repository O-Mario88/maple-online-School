package main

// Test learners: a learner who can sign in for every class level Maple teaches (P4–P7, S1–S6), each
// in their level's classes with classmates, a teacher for each subject, marked and open work set for
// the class, a mark this term and a live class this week. They are at a practice school of their own,
// so the figures the design pages show for Kampala Hill School and Lakeview stay as the designs have them.
// Their sign-ins go in the accounts file as DESIGN_LEARNER_<LEVEL>_EMAIL; the subject teachers' as
// DESIGN_TEACHER_<SUBJECT>_EMAIL.

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

const (
	practiceSchoolName = "Maple Practice School"
	// classmatesPerClass is how many other learners share each test learner's classes.
	classmatesPerClass = 3
	// openWorkDueInDays is when each class's open homework falls due.
	openWorkDueInDays = 3
	// markedWorkDaysAgo is when each class's marked exercise was handed in.
	markedWorkDaysAgo   = 7
	practiceLiveMinutes = 40
)

// aLevelSubjects is the S5–S6 learners' combination (PCM) with General Paper and Subsidiary ICT, as
// the a-level rules in migration 00004 have it: three principals, General Paper and one subsidiary.
var aLevelSubjects = []string{"PHY", "CHE", "PMATH", "GP", "SICT"}

var practiceFirstNames = []string{"Aisha", "Brian", "Catherine", "David", "Esther", "Frank", "Gloria", "Henry", "Irene", "Joel",
	"Kevin", "Lydia", "Moses", "Naomi", "Oscar", "Patience", "Ronald", "Sharon", "Timothy", "Vivian"}
var practiceLastNames = []string{"Akello", "Byaruhanga", "Kiggundu", "Lubega", "Mugisha", "Nakato", "Ochieng", "Tumusiime", "Wasswa", "Zawedde"}

type levelLearner struct {
	level, name, email string
	classmates         []string
}

// levelLearners is the test learner and classmates for each level Maple teaches, in class order.
func levelLearners() []levelLearner {
	levels := []string{"P4", "P5", "P6", "P7", "S1", "S2", "S3", "S4", "S5", "S6"}
	out := make([]levelLearner, 0, len(levels))
	n := 0
	person := func() string {
		name := practiceFirstNames[n%len(practiceFirstNames)] + " " + practiceLastNames[(n/len(practiceFirstNames)+n)%len(practiceLastNames)]
		n++
		return name
	}
	for _, level := range levels {
		l := levelLearner{level: level, name: person(), email: fmt.Sprintf("learner.%s@%s", strings.ToLower(level), designEmailDomain)}
		for range classmatesPerClass {
			l.classmates = append(l.classmates, person())
		}
		out = append(out, l)
	}
	return out
}

// practiceSubject is a subject taught at the practice school and its teacher.
type practiceSubject struct {
	id, teacher, offered int64
	code, name           string
}

func (s *seeder) seedLevelLearners() error {
	now := time.Now()
	school, err := s.scalar(`INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
		VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'mixed', false, now()) RETURNING id`, practiceSchoolName)
	if err != nil {
		return fmt.Errorf("the practice school: %w", err)
	}
	term, err := s.scalar(`INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ($1, $2, $3, true, $4) RETURNING id`, fmt.Sprintf("Term 3 %d", now.Year()), now.AddDate(0, 0, -termDaysBefore), now.AddDate(0, 0, termDaysAfter), school)
	if err != nil {
		return fmt.Errorf("the practice school's term: %w", err)
	}
	s.terms[school] = term
	subjects := map[string]*practiceSubject{}
	for i, l := range levelLearners() {
		if err := s.practiceLevel(l, i, school, term, subjects, now); err != nil {
			return fmt.Errorf("%s: %w", l.level, err)
		}
	}
	return nil
}

// practiceLevel makes the level's learner, classmates and a class for each of the level's subjects.
func (s *seeder) practiceLevel(l levelLearner, i int, school, term int64, subjects map[string]*practiceSubject, now time.Time) error {
	level, err := s.level(l.level)
	if err != nil {
		return err
	}
	codes, err := s.levelSubjects(l.level, level)
	if err != nil {
		return err
	}
	learner, err := s.practiceLearner(l.name, l.email, school)
	if err != nil {
		return err
	}
	s.accountEmails["learner_"+strings.ToLower(l.level)] = l.email
	classmates := make([]int64, 0, len(l.classmates))
	for _, name := range l.classmates {
		id, err := s.practiceLearner(name, "", school)
		if err != nil {
			return err
		}
		classmates = append(classmates, id)
	}
	total := 0
	for j, code := range codes {
		sub, err := s.practiceSubjectFor(subjects, code, school)
		if err != nil {
			return err
		}
		c := practiceClass{school: school, term: term, level: level, levelName: l.level, subject: sub,
			learner: learner, classmates: classmates, score: practiceScore(i, j), slot: j}
		if err := s.practiceClass(c, now); err != nil {
			return fmt.Errorf("%s: %w", sub.name, err)
		}
		total += c.score
	}
	// A published report card, so the learner sees this term's marks.
	overall := math.Round(float64(total)/float64(len(codes))*100) / 100
	return s.exec(`INSERT INTO grading_reportcard (overall_score, overall_grade_letter, class_teacher_remarks, headteacher_remarks,
		  is_published, published_at, generated_at, institution_id, student_id, term_id)
		VALUES ($1, $2, 'A steady term. Keep practising.', 'Keep it up.', true, now(), now(), $3, $4, $5)`,
		overall, reports.Band(overall).Grade, school, learner, term)
}

// practiceScore is the learner's mark in their level's j-th subject: from 55 to 94, varied by level and subject.
func practiceScore(level, subject int) int { return 55 + (level*7+subject*11)%40 }

// levelSubjects is a level's subjects: its core subjects in the curriculum (curriculum_subjectcombination),
// or for S5–S6 the A-level combination.
func (s *seeder) levelSubjects(name string, level int64) ([]string, error) {
	if name == "S5" || name == "S6" {
		return aLevelSubjects, nil
	}
	rows, err := s.pool.Query(s.ctx, `SELECT s.code FROM curriculum_subjectcombination x JOIN curriculum_subject s ON s.id = x.subject_id
		WHERE x.class_level_id = $1 AND x.is_core AND s.code IS NOT NULL ORDER BY s.name`, level)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var codes []string
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, err
		}
		codes = append(codes, code)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(codes) == 0 {
		return nil, fmt.Errorf("the curriculum has no core subjects for %s", name)
	}
	return codes, nil
}

// practiceLearner makes a learner at the practice school; with an email they can sign in with the
// design password, without one they can't.
func (s *seeder) practiceLearner(name, email string, school int64) (int64, error) {
	password := "!"
	if email != "" {
		password = s.password
	} else {
		email = emailFor(name + " practice")
	}
	return s.practiceAccount(name, email, password, school)
}

// practiceAccount makes a learner of the practice school with the email and stored password given.
func (s *seeder) practiceAccount(name, email, password string, school int64) (int64, error) {
	id, err := s.scalar(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`, password, email, name)
	if err != nil {
		return 0, fmt.Errorf("the learner %s: %w", name, err)
	}
	if err := s.exec(`INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active')`, id); err != nil {
		return 0, fmt.Errorf("learner profile for %s: %w", name, err)
	}
	return id, s.member(id, school, "student")
}

// practiceSubjectFor is the subject's teacher at the practice school, one who signs in, made the first time.
func (s *seeder) practiceSubjectFor(subjects map[string]*practiceSubject, code string, school int64) (*practiceSubject, error) {
	if sub, ok := subjects[code]; ok {
		return sub, nil
	}
	sub := &practiceSubject{code: code}
	if err := s.pool.QueryRow(s.ctx, `SELECT id, name FROM curriculum_subject WHERE code = $1 ORDER BY id LIMIT 1`, code).Scan(&sub.id, &sub.name); err != nil {
		return nil, fmt.Errorf("the subject %s: %w", code, err)
	}
	n := len(subjects)
	name := fmt.Sprintf("Tr. %s %s", practiceFirstNames[(n*3+1)%len(practiceFirstNames)], practiceLastNames[(n+3)%len(practiceLastNames)])
	// The activity page's sample is set by the school's Mathematics teacher, who has the name the sample gives them.
	if code == pilotSubjectCode {
		page, err := activityPageFromExport(s.pages)
		if err != nil {
			return nil, err
		}
		name = page.Teacher.Name
	}
	email := fmt.Sprintf("teacher.%s@%s", strings.ToLower(code), designEmailDomain)
	id, err := s.scalar(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', 'teacher', false, true, false, now(), true, now()) RETURNING id`, s.password, email, name)
	if err != nil {
		return nil, fmt.Errorf("the %s teacher: %w", sub.name, err)
	}
	sub.teacher = id
	if err := s.member(id, school, "subject_teacher"); err != nil {
		return nil, err
	}
	s.accountEmails["teacher_"+strings.ToLower(code)] = email
	if sub.offered, err = s.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id)
		VALUES (true, $1, $2) ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, school, sub.id); err != nil {
		return nil, fmt.Errorf("the school's subject %s: %w", sub.name, err)
	}
	subjects[code] = sub
	return sub, nil
}

type practiceClass struct {
	school, term, level int64
	levelName           string
	subject             *practiceSubject
	learner             int64
	classmates          []int64
	score, slot         int
}

// practiceClass makes one subject's class at the level with its learners, work, mark and live class.
func (s *seeder) practiceClass(c practiceClass, now time.Time) error {
	title := c.subject.name
	class, err := s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		VALUES ($1, 'institution', true, now(), $2, $3, $4, $5) RETURNING id`, title, c.level, c.school, c.subject.teacher, c.subject.offered)
	if err != nil {
		return err
	}
	s.classSchool[class] = c.school
	everyone := append([]int64{c.learner}, c.classmates...)
	for _, l := range everyone {
		if err := s.enrolID(class, l); err != nil {
			return err
		}
	}
	topic := c.levelName + " " + title
	marked, err := s.practiceWork(class, c, topic+": Topic exercise 1", now.AddDate(0, 0, -markedWorkDaysAgo-3), now.AddDate(0, 0, -markedWorkDaysAgo))
	if err != nil {
		return err
	}
	for i, l := range everyone {
		score := float64(c.score - i*4)
		if err := s.practiceAnswer(marked, l, now.AddDate(0, 0, -markedWorkDaysAgo), &score); err != nil {
			return err
		}
	}
	open, err := s.practiceWork(class, c, topic+": Homework", now.AddDate(0, 0, -1), endOfSchoolDay(now.AddDate(0, 0, openWorkDueInDays)))
	if err != nil {
		return err
	}
	// One classmate has handed the homework in; the learner hasn't yet.
	if err := s.practiceAnswer(open, c.classmates[0], now.Add(-2*time.Hour), nil); err != nil {
		return err
	}
	if err := s.subjectGrade(c.learner, class, c.subject.teacher, float64(c.score)); err != nil {
		return err
	}
	return s.practiceLive(class, topic, now, c.slot)
}

func (s *seeder) practiceWork(class int64, c practiceClass, title string, set, due time.Time) (int64, error) {
	id, err := s.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, term_id, due_at)
		VALUES ($1, 'Answer every question and show your working.', $2, $3, 100, true, $4, $5, $6, $7) RETURNING id`,
		title, assessmentKind, assessmentSource, c.subject.teacher, set, c.term, due)
	if err != nil {
		return 0, fmt.Errorf("the work %s: %w", title, err)
	}
	return id, s.exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, class)
}

// practiceAnswer hands the work in, and marks it when a score is given.
func (s *seeder) practiceAnswer(work, learner int64, at time.Time, score *float64) error {
	status := "submitted"
	if score != nil {
		status = "graded"
	}
	sub, err := s.scalar(`INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ($1, $2, '{"text": "My answers."}', $3, $4, $5) RETURNING id`, status, at, score, work, learner)
	if err != nil {
		return err
	}
	if score == nil {
		return nil
	}
	return s.exec(`INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, 'Good work. Check your last answer.', $2, $3)`,
		*score, at.Add(24*time.Hour), sub)
}

// practiceLive puts the class's live lesson on a weekday in the coming week, one subject a period.
func (s *seeder) practiceLive(class int64, topic string, now time.Time, slot int) error {
	day := now.AddDate(0, 0, 1+slot%5)
	for day.Weekday() == time.Saturday || day.Weekday() == time.Sunday {
		day = day.AddDate(0, 0, 1)
	}
	at := time.Date(day.Year(), day.Month(), day.Day(), 8+slot%8, 0, 0, 0, kampala)
	lesson, err := s.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ($1, 'published', $2, now(), now(), $3) RETURNING id`, topic+" live class", at, class)
	if err != nil {
		return err
	}
	return s.exec(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ($1, $2, $3, $4, $5, 0, 'scheduled', 'none', $6)`, hubRoom, liveProvider, at, practiceLiveMinutes, hubCapacity, lesson)
}
