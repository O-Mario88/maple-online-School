package main

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
)

// School admin › Academic Structure (Edwin's design of 23 Dec 2026): Kampala Hill School's campuses, academic
// years, grade streams, subject matrix, grading scales and competency frameworks, as the design draws them. The
// design's stream figures (38 of 40) come down to the sample school's own 50 learners: a stream's learners are
// its enrolments, so the sample's seats are sized to them.

type academicCampus struct {
	name, district, kind, boarding string
	main                           bool
}

type academicYear struct {
	name, start, end string
	current          bool
}

// academicStream is a form of a class. An existing class of that name becomes the stream and keeps its teacher.
type academicStream struct {
	name, class, teacher, campus, pathway string
	seats                                 int
}

// academicSubject is a subject as the school files it. Periods are a week's, by level: P (Primary), O (O-Level)
// and A (A-Level). Offered lists the classes where the school offers it as an elective; required lists the ones
// where every learner takes it.
type academicSubject struct {
	subject, name, code, department string
	periods                         map[string]int
	offered, required               string
}

type academicBand struct {
	label      string
	min, max   int
	descriptor string
}

type academicScale struct {
	name, kind, level string
	pass              int
	bands             []academicBand
}

type academicFramework struct {
	name, source, level string
	levels, usedFor     []string
	areas               [][2]string
}

const (
	academicMain  = "Main Campus"
	academicAnnex = "Annex Campus"
	levelPrimary  = "Primary"
	levelOLevel   = "Lower Secondary"
	levelALevel   = "Advanced Secondary"
)

var academicCampuses = []academicCampus{
	{academicMain, "Kampala", "secondary", "day_boarding", true},
	{academicAnnex, "Wakiso", "primary", "day", false},
}

// The current year's dates widen to its terms': the sample's third term runs into January.
var academicYears = []academicYear{
	{"2025", "2025-02-03", "2025-12-05", false},
	{"2026", "2026-02-02", "2026-12-04", true},
	{"2027", "2027-02-08", "2027-12-03", false},
}

// academicBreak is the running term's holiday, kept when the term spans it.
var academicBreak = struct{ name, start, end string }{"Christmas break", "2026-12-24", "2027-01-03"}

var academicStreams = []academicStream{
	{"Primary 4A", "P4", "Mrs. A. Namaganda", academicAnnex, "", 40},
	{"Primary 4B", "P4", "Mr. J. Ochieng", academicAnnex, "", 40},
	{"Primary 4C", "P4", "Mrs. L. Atim", academicAnnex, "", 40},
	{"Primary 5B", "P5", "Mr. P. Otim", academicAnnex, "", 40},
	{"Primary 6A", "P6", "Mr. Kato", academicAnnex, "", 40},
	{"Primary 7A", "P7", "Mrs. Nambooze", academicAnnex, "", 40},
	{"S1 East", "S1", "Mr. Lwanyaga", academicMain, "", 40},
	{"S2 East", "S2", "Mr. Henry Ochan", academicMain, "", 40},
	{"S3 East", "S3", "Agnes Nakato", academicMain, "", 20},
	{"S3 West", "S3", "Daniel Atim", academicMain, "", 12},
	{"S4 Science", "S4", "Grace Akol", academicMain, "Sciences", 6},
	{"S4 Arts", "S4", "John Otim", academicMain, "Arts", 40},
	{"S5 PCM", "S5", "Peter Okello", academicMain, "PCM", 40},
	{"S6 PCM", "S6", "Mr. Mugisha", academicMain, "PCM", 40},
}

// The streams the design's capacity bars show take learners the sample school already has: S3 East the cohort
// that also sits O-Level English, S3 West the rest of the cohort, S4 Science the teacher's sample learners.
var academicEnrolments = map[string]string{
	"S3 East": `SELECT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE c.institution_id = $1 AND c.title = 'Term 3 Cohort A' AND e.status = 'active' AND EXISTS (
		  SELECT 1 FROM classes_classenrollment o JOIN classes_class oc ON oc.id = o.enrolled_class_id
		  WHERE oc.institution_id = $1 AND oc.title = 'O-Level English' AND o.student_id = e.student_id AND o.status = 'active')`,
	"S3 West": `SELECT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE c.institution_id = $1 AND c.title = 'Term 3 Cohort A' AND e.status = 'active' AND NOT EXISTS (
		  SELECT 1 FROM classes_classenrollment o JOIN classes_class oc ON oc.id = o.enrolled_class_id
		  WHERE oc.institution_id = $1 AND oc.title = 'O-Level English' AND o.student_id = e.student_id AND o.status = 'active')`,
	"S4 Science": `SELECT m.user_id AS student_id FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active' AND u.email LIKE 'th.student.%'`,
}

// The 24 subjects the school teaches. The codes are the school's own; the first seven O-Level ones are the
// design's, in its order.
var academicSubjects = []academicSubject{
	{"Mathematics", "", "MTC-101", "sciences", map[string]int{"P": 7, "O": 6}, "", ""},
	{"English", "English Language", "ENG-102", "languages", map[string]int{"P": 7, "O": 5}, "", ""},
	{"Biology", "", "BIO-201", "sciences", map[string]int{"O": 4, "A": 8}, "S5 S6", ""},
	{"Physics", "", "PHY-202", "sciences", map[string]int{"O": 4, "A": 8}, "S5 S6", ""},
	{"Chemistry", "", "CHE-203", "sciences", map[string]int{"O": 4, "A": 8}, "S5 S6", ""},
	{"Information and Communication Technology", "ICT & Computing", "ICT-301", "technology", map[string]int{"O": 3}, "S1 S2 S3 S4", "S1 S2"},
	{"Agriculture", "", "AGR-304", "applied", map[string]int{"O": 3}, "S3 S4", ""},
	{"Geography", "", "GEO-401", "humanities", map[string]int{"O": 3}, "", ""},
	{"History and Political Education", "", "HPE-402", "humanities", map[string]int{"O": 3}, "", ""},
	{"Religious Education", "", "CRE-403", "humanities", map[string]int{"P": 3, "O": 2}, "S3 S4", ""},
	{"Kiswahili", "", "KIS-501", "languages", map[string]int{"O": 3}, "S3 S4", ""},
	{"Literature in English", "", "LIT-502", "languages", map[string]int{"O": 3}, "S1 S2 S4", ""},
	{"Entrepreneurship", "", "ENT-601", "applied", map[string]int{"O": 3}, "S3 S4", ""},
	{"Physical Education", "", "PED-602", "applied", map[string]int{"O": 2}, "", ""},
	{"Art and Design", "", "ART-603", "humanities", map[string]int{"O": 2}, "S1 S2 S4", ""},
	{"Integrated Science", "", "SCI-701", "sciences", map[string]int{"P": 5}, "", ""},
	{"Social Studies", "", "SST-702", "humanities", map[string]int{"P": 5}, "", ""},
	{"Local Language", "", "LLG-703", "languages", map[string]int{"P": 3}, "", ""},
	{"Creative Arts and Physical Education", "", "CAP-704", "applied", map[string]int{"P": 4}, "", ""},
	{"General Paper", "", "GNP-801", "humanities", map[string]int{"A": 2}, "", ""},
	{"Principal Mathematics", "", "PMT-802", "sciences", map[string]int{"A": 8}, "S5 S6", ""},
	{"Subsidiary Mathematics", "", "SMT-803", "sciences", map[string]int{"A": 4}, "S5 S6", ""},
	{"Subsidiary ICT", "", "SIC-804", "technology", map[string]int{"A": 4}, "S5 S6", ""},
	{"Economics", "", "ECO-805", "humanities", map[string]int{"A": 8}, "S5 S6", ""},
}

// The school's own scales, one in use per level. The O-Level bands are the design's, with a lowest band so every
// mark has a grade. The primary bands are those the Report Cards design grades Primary 4A's marks on, since report
// cards read the school's own scale.
var academicScales = []academicScale{
	{"Primary Achievement Scale", "letters", levelPrimary, 50, []academicBand{
		{"A+", 91, 100, "Outstanding"}, {"A", 80, 90, "Excellent"}, {"B", 70, 79, "Very good"}, {"C", 50, 69, "Good"},
		{"D", 40, 49, "Below the pass mark"}, {"E", 0, 39, "Needs support"}}},
	{"O-Level CBC & RACE Scale", "letters", levelOLevel, 50, []academicBand{
		{"A+", 91, 100, "Exceptional"}, {"A", 80, 90, "Exceeding"}, {"B", 65, 79, "Satisfactory"},
		{"C", 50, 64, "Elementary"}, {"D", 0, 49, "Developing"}}},
	{"A-Level Principal Scale", "letters", levelALevel, 40, []academicBand{
		{"A", 80, 100, "Distinction"}, {"B", 70, 79, "Very good"}, {"C", 60, 69, "Good"}, {"D", 50, 59, "Credit"},
		{"E", 40, 49, "Pass"}, {"O", 35, 39, "Subsidiary"}, {"F", 0, 34, "Fail"}}},
}

// The RACE rubric is the score grid NCDC sets for Activities of Integration, described here in Maple's words; the
// other three are Maple's own and say so.
var academicFrameworks = []academicFramework{
	{"RACE Rubric", "ncdc", levelOLevel, []string{"3", "2", "1"}, []string{"activity_of_integration"}, [][2]string{
		{"Relevance", "The work answers the task and uses the situation it was given."},
		{"Accuracy", "The subject knowledge and skills used are correct."},
		{"Coherence", "The response is ordered and its parts hold together."},
		{"Excellence", "An extra mark for work that goes beyond what was asked."}}},
	{"Project Work Rubric", "maple", levelOLevel, []string{"Exceeding", "Meeting", "Approaching", "Beginning"}, []string{"project"}, [][2]string{
		{"Planning", "The problem is stated and the steps to solve it are set out."},
		{"Investigation", "Evidence is gathered, recorded and used."},
		{"Product", "What was made works and fits the problem."},
		{"Presentation", "The learner explains the work and what they would change."}}},
	{"Practical Skills Rubric", "maple", levelOLevel, []string{"Exceeding", "Meeting", "Approaching", "Beginning"}, []string{"practical"}, [][2]string{
		{"Planning", "The method and the apparatus fit the question."},
		{"Handling", "Apparatus and materials are used safely and with care."},
		{"Recording", "Observations and measurements are complete and set out clearly."},
		{"Conclusion", "The result is explained from the evidence."}}},
	{"Primary Competency Rubric", "maple", levelPrimary, []string{"Exceeding", "Meeting", "Approaching", "Beginning"}, []string{"exercise", "project"}, [][2]string{
		{"Knowledge", "The learner recalls and explains what was taught."},
		{"Skills", "The learner applies it to a task."},
		{"Values", "The learner works with care and with others."},
		{"Communication", "The learner shares the work clearly."}}},
}

// academicCounts is what the seeder stored, for its report.
type academicCounts struct{ campuses, years, streams, subjects, scales, frameworks int }

func (s *seeder) seedAcademicStructure() (academicCounts, error) {
	var n academicCounts
	err := pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		school, _, err := rosterSchoolID(s.ctx, tx)
		if err != nil {
			return err
		}
		campuses, err := storeAcademicCampuses(s.ctx, tx, school)
		if err != nil {
			return err
		}
		if err := storeAcademicYears(s.ctx, tx, school); err != nil {
			return err
		}
		if err := s.storeAcademicStreams(tx, school, campuses); err != nil {
			return err
		}
		grid, err := curriculum.SchoolGrid(s.ctx, tx, school)
		if err != nil {
			return fmt.Errorf("the school's curriculum grid: %w", err)
		}
		if err := storeAcademicSubjects(s.ctx, tx, school, grid); err != nil {
			return err
		}
		levels := map[string]int64{}
		for _, c := range grid {
			levels[c.LevelName] = c.LevelID
		}
		if err := storeAcademicScales(s.ctx, tx, school, levels); err != nil {
			return err
		}
		if err := storeAcademicFrameworks(s.ctx, tx, school, levels); err != nil {
			return err
		}
		n = academicCounts{len(academicCampuses), len(academicYears), len(academicStreams), len(academicSubjects), len(academicScales), len(academicFrameworks)}
		return nil
	})
	return n, err
}

func storeAcademicCampuses(ctx context.Context, tx pgx.Tx, school int64) (map[string]int64, error) {
	if _, err := tx.Exec(ctx, `UPDATE school_campuses SET is_main = false WHERE institution_id = $1 AND is_main AND name <> $2`, school, academicMain); err != nil {
		return nil, fmt.Errorf("main campus: %w", err)
	}
	ids := map[string]int64{}
	for _, c := range academicCampuses {
		var id int64
		err := tx.QueryRow(ctx, `INSERT INTO school_campuses (institution_id, name, district, school_type, boarding, is_main)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (institution_id, name) DO UPDATE SET district = EXCLUDED.district, school_type = EXCLUDED.school_type,
			  boarding = EXCLUDED.boarding, is_main = EXCLUDED.is_main, is_active = true
			RETURNING id`, school, c.name, c.district, c.kind, c.boarding, c.main).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("campus %s: %w", c.name, err)
		}
		ids[c.name] = id
	}
	return ids, nil
}

// storeAcademicYears keeps the sample's years, gives each the school's terms that start in it, and widens a year to
// the terms it holds. The running term gets the sample's holiday when it spans it.
func storeAcademicYears(ctx context.Context, tx pgx.Tx, school int64) error {
	if _, err := tx.Exec(ctx, `UPDATE school_academic_years SET is_current = false WHERE institution_id = $1 AND is_current`, school); err != nil {
		return fmt.Errorf("current year: %w", err)
	}
	for _, y := range academicYears {
		var id int64
		err := tx.QueryRow(ctx, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current)
			VALUES ($1, $2, $3::date, $4::date, $5)
			ON CONFLICT (institution_id, name) DO UPDATE SET is_current = EXCLUDED.is_current
			RETURNING id`, school, y.name, y.start, y.end, y.current).Scan(&id)
		if err != nil {
			return fmt.Errorf("year %s: %w", y.name, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE scheduling_academicterm SET academic_year_id = $2
			WHERE institution_id = $1 AND academic_year_id IS NULL AND start_date BETWEEN $3::date AND $4::date`, school, id, y.start, y.end); err != nil {
			return fmt.Errorf("year %s's terms: %w", y.name, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE school_academic_years y SET
			  start_date = LEAST(y.start_date, t.first), end_date = GREATEST(y.end_date, t.last)
			FROM (SELECT min(start_date) AS first, max(end_date) AS last FROM scheduling_academicterm WHERE academic_year_id = $1) t
			WHERE y.id = $1 AND t.first IS NOT NULL`, id); err != nil {
			return fmt.Errorf("year %s's dates: %w", y.name, err)
		}
	}
	b := academicBreak
	if _, err := tx.Exec(ctx, `INSERT INTO school_term_breaks (term_id, name, start_date, end_date)
		SELECT t.id, $2, $3::date, $4::date FROM scheduling_academicterm t
		WHERE t.institution_id = $1 AND t.is_active AND t.start_date <= $3::date AND t.end_date >= $4::date
		  AND NOT EXISTS (SELECT 1 FROM school_term_breaks b WHERE b.term_id = t.id AND b.name = $2)`, school, b.name, b.start, b.end); err != nil {
		return fmt.Errorf("term break: %w", err)
	}
	return nil
}

// storeAcademicStreams marks the sample's forms as streams, adding the ones the school lacks, and enrols the
// learners the design's capacity bars count.
func (s *seeder) storeAcademicStreams(tx pgx.Tx, school int64, campuses map[string]int64) error {
	ids := map[string]int64{}
	for _, st := range academicStreams {
		level, err := s.level(st.class)
		if err != nil {
			return fmt.Errorf("stream %s: %w", st.name, err)
		}
		id, err := storeAcademicStream(s.ctx, tx, school, level, campuses[st.campus], st)
		if err != nil {
			return err
		}
		ids[st.name] = id
	}
	for name, learners := range academicEnrolments {
		if _, err := tx.Exec(s.ctx, `INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
			SELECT $2, l.student_id, 'active', now() FROM (`+learners+`) l
			ON CONFLICT (enrolled_class_id, student_id) DO NOTHING`, school, ids[name]); err != nil {
			return fmt.Errorf("stream %s's learners: %w", name, err)
		}
	}
	return nil
}

func storeAcademicStream(ctx context.Context, tx pgx.Tx, school, level, campus int64, st academicStream) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `UPDATE classes_class SET is_stream = true, capacity = $3, campus_id = $4, pathway = $5
		WHERE id = (SELECT id FROM classes_class WHERE institution_id = $1 AND title = $2 ORDER BY id LIMIT 1) RETURNING id`,
		school, st.name, st.seats, campus, st.pathway).Scan(&id)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("stream %s: %w", st.name, err)
	}
	var teacher int64
	if err := tx.QueryRow(ctx, `SELECT u.id FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND m.status = 'active' AND m.role <> 'student' AND u.full_name = $2 ORDER BY u.id LIMIT 1`,
		school, st.teacher).Scan(&teacher); err != nil {
		return 0, fmt.Errorf("stream %s's class teacher %s: %w", st.name, st.teacher, err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id,
		  teacher_id, description, is_stream, capacity, campus_id, pathway)
		VALUES ($1, 'institution', true, now(), $2, $3, $4, '', true, $5, $6, $7) RETURNING id`,
		st.name, level, school, teacher, st.seats, campus, st.pathway).Scan(&id); err != nil {
		return 0, fmt.Errorf("stream %s: %w", st.name, err)
	}
	return id, nil
}

// academicLevelKey is the sample's key for a class: P for Primary, O for S1 to S4 and A for S5 and S6.
func academicLevelKey(level string) string {
	switch level {
	case levelOLevel:
		return "O"
	case levelALevel:
		return "A"
	}
	return "P"
}

// storeAcademicSubjects files each subject under the school's name, code and department, sets the secondary
// classes up with the electives the sample offers, and keeps each subject's weekly periods.
func storeAcademicSubjects(ctx context.Context, tx pgx.Tx, school int64, grid []curriculum.GridClass) error {
	sample := map[string]academicSubject{}
	for _, a := range academicSubjects {
		sample[a.subject] = a
	}
	filed := map[string]bool{}
	for _, class := range grid {
		if class.LevelName != levelPrimary {
			if _, err := tx.Exec(ctx, `INSERT INTO school_offering_classes (institution_id, class_level_id, updated_at)
				VALUES ($1, $2, now()) ON CONFLICT (institution_id, class_level_id) DO NOTHING`, school, class.ClassID); err != nil {
				return fmt.Errorf("%s's offerings: %w", class.ClassName, err)
			}
		}
		for _, sub := range class.Subjects {
			a, ok := sample[sub.Name]
			if !ok || sub.Alternative {
				continue
			}
			offered := slices.Contains(strings.Fields(a.offered), class.ClassName)
			if !sub.Compulsory && !offered {
				continue
			}
			if err := storeAcademicCell(ctx, tx, school, class, sub, a, offered); err != nil {
				return err
			}
			if filed[a.subject] {
				continue
			}
			filed[a.subject] = true
			if _, err := tx.Exec(ctx, `INSERT INTO school_subject_settings (institution_id, subject_id, display_name, code, department)
				VALUES ($1, $2, $3, $4, $5) ON CONFLICT (institution_id, subject_id) DO UPDATE SET
				  display_name = EXCLUDED.display_name, code = EXCLUDED.code, department = EXCLUDED.department`,
				school, sub.ID, a.name, a.code, a.department); err != nil {
				return fmt.Errorf("subject %s: %w", a.subject, err)
			}
		}
	}
	for _, a := range academicSubjects {
		if !filed[a.subject] {
			return fmt.Errorf("the sample's %s is in none of the school's classes", a.subject)
		}
	}
	return nil
}

func storeAcademicCell(ctx context.Context, tx pgx.Tx, school int64, class curriculum.GridClass, sub curriculum.GridSubject, a academicSubject, offered bool) error {
	if offered && !sub.Compulsory {
		if _, err := tx.Exec(ctx, `INSERT INTO school_subject_offerings (institution_id, class_level_id, subject_id)
			VALUES ($1, $2, $3) ON CONFLICT (institution_id, class_level_id, subject_id) DO NOTHING`, school, class.ClassID, sub.ID); err != nil {
			return fmt.Errorf("%s in %s: %w", a.subject, class.ClassName, err)
		}
	}
	periods := a.periods[academicLevelKey(class.LevelName)]
	if periods == 0 {
		return nil
	}
	required := slices.Contains(strings.Fields(a.required), class.ClassName)
	if _, err := tx.Exec(ctx, `INSERT INTO school_subject_periods (institution_id, class_level_id, subject_id, periods, required)
		VALUES ($1, $2, $3, $4, $5) ON CONFLICT (institution_id, class_level_id, subject_id) DO UPDATE SET
		  periods = EXCLUDED.periods, required = EXCLUDED.required`, school, class.ClassID, sub.ID, periods, required); err != nil {
		return fmt.Errorf("%s's periods in %s: %w", a.subject, class.ClassName, err)
	}
	return nil
}

// storeAcademicScales keeps the sample's scales, each the one in use for its level, with the sample's bands.
func storeAcademicScales(ctx context.Context, tx pgx.Tx, school int64, levels map[string]int64) error {
	for _, sc := range academicScales {
		level, ok := levels[sc.level]
		if !ok {
			return fmt.Errorf("scale %s: the school teaches no %s class", sc.name, sc.level)
		}
		if _, err := tx.Exec(ctx, `UPDATE school_grading_scales SET is_active = false
			WHERE institution_id = $1 AND education_level_id = $2 AND is_active AND name <> $3`, school, level, sc.name); err != nil {
			return fmt.Errorf("scale %s: %w", sc.name, err)
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
			VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (institution_id, name) DO UPDATE SET
			  education_level_id = EXCLUDED.education_level_id, kind = EXCLUDED.kind, pass_mark = EXCLUDED.pass_mark, is_active = true
			RETURNING id`, school, level, sc.name, sc.kind, sc.pass).Scan(&id); err != nil {
			return fmt.Errorf("scale %s: %w", sc.name, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_grading_bands WHERE scale_id = $1`, id); err != nil {
			return fmt.Errorf("scale %s's bands: %w", sc.name, err)
		}
		for i, b := range sc.bands {
			if _, err := tx.Exec(ctx, `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score, descriptor)
				VALUES ($1, $2, $3, $4, $5, $6)`, id, i+1, b.label, b.min, b.max, b.descriptor); err != nil {
				return fmt.Errorf("scale %s's band %s: %w", sc.name, b.label, err)
			}
		}
	}
	return nil
}

func storeAcademicFrameworks(ctx context.Context, tx pgx.Tx, school int64, levels map[string]int64) error {
	for _, f := range academicFrameworks {
		level, ok := levels[f.level]
		if !ok {
			return fmt.Errorf("framework %s: the school teaches no %s class", f.name, f.level)
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO school_competency_frameworks (institution_id, education_level_id, name, source, levels, used_for, is_active)
			VALUES ($1, $2, $3, $4, $5, $6, true) ON CONFLICT (institution_id, name) DO UPDATE SET
			  education_level_id = EXCLUDED.education_level_id, source = EXCLUDED.source, levels = EXCLUDED.levels,
			  used_for = EXCLUDED.used_for, is_active = true
			RETURNING id`, school, level, f.name, f.source, f.levels, f.usedFor).Scan(&id); err != nil {
			return fmt.Errorf("framework %s: %w", f.name, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_competency_areas WHERE framework_id = $1`, id); err != nil {
			return fmt.Errorf("framework %s's areas: %w", f.name, err)
		}
		for i, a := range f.areas {
			if _, err := tx.Exec(ctx, `INSERT INTO school_competency_areas (framework_id, position, name, description)
				VALUES ($1, $2, $3, $4)`, id, i+1, a[0], a[1]); err != nil {
				return fmt.Errorf("framework %s's area %s: %w", f.name, a[0], err)
			}
		}
	}
	return nil
}
