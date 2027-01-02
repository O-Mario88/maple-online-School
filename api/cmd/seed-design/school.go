package main

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

// The fake API's two schools, by the names the designs give them.
var schoolNames = map[int64]string{1: "Kampala Hill School", 2: "Lakeview International School"}

// The school-admin designs' classes have no class teacher; these are taken from the teachers
// on their timetable so each class has one.
var designClassTeachers = map[string]string{"Primary 4A": "Mrs. A. Namaganda", "Primary 4B": "Mr. J. Ochieng", "Primary 4C": "Mrs. L. Atim"}

// notTaught are the class levels Maple no longer teaches (docs/curriculum-ncdc.md, N1): their rows stay
// in the curriculum for earlier records, and the seed makes nothing on them.
var notTaught = map[string]bool{"P1": true, "P2": true, "P3": true}

// designSubjects maps the designs' short subject labels to Uganda's curriculum names.
var designSubjects = map[string]string{
	"Science": "Integrated Science", "C.R.E.": "Christian Religious Education", "ICT": "Information and Communication Technology",
	"Literacy": "Literacy I", "Art": "Art and Design", "P.E.": "Physical Education",
	// Report Cards' sample card names two subjects its own way.
	"Christian Religious Ed.": "Christian Religious Education", "Creative Arts": "Art and Design",
}

const (
	termDaysBefore = 60
	termDaysAfter  = 30
	schoolDays     = 5
	// designTerm is the term every design shows as open. Its dates move with the day of seeding; its name doesn't.
	designTerm = "Term 3 2026"
)

// sampleTerm is the designs' term, open on the day it is seeded.
type sampleTerm struct {
	name         string
	starts, ends time.Time
}

func termRow(now time.Time) sampleTerm {
	return sampleTerm{designTerm, now.AddDate(0, 0, -termDaysBefore), now.AddDate(0, 0, termDaysAfter)}
}

// schoolOrder is the designs' school ids in order, so the schools are made, and numbered, the same way each run.
func schoolOrder() []int64 {
	ids := slices.Collect(maps.Keys(schoolNames))
	slices.Sort(ids)
	return ids
}

func (s *seeder) seedSchools() error {
	now := time.Now()
	for _, fakeID := range schoolOrder() {
		name := schoolNames[fakeID]
		id, err := s.scalar(`
			INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
			  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
			VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'mixed', false, now())
			RETURNING id`, name)
		if err != nil {
			return fmt.Errorf("create %s: %w", name, err)
		}
		s.schools[fakeID] = id
		open := termRow(now)
		term, err := s.scalar(`INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
			VALUES ($1, $2, $3, true, $4) RETURNING id`,
			open.name, open.starts, open.ends, id)
		if err != nil {
			return fmt.Errorf("term for %s: %w", name, err)
		}
		s.terms[id] = term
	}
	return nil
}

func (s *seeder) loadCurriculum() error {
	rows, err := s.pool.Query(s.ctx, `SELECT id, name FROM curriculum_classlevel`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id int64
		var name string
		if err := rows.Scan(&id, &name); err != nil {
			return err
		}
		s.levels[name] = id
	}
	rows.Close()
	rows, err = s.pool.Query(s.ctx, `SELECT DISTINCT ON (name) id, name FROM curriculum_subject ORDER BY name, id`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var name string
		if err := rows.Scan(&id, &name); err != nil {
			return err
		}
		s.subjects[name] = id
	}
	return rows.Err()
}

// level is the curriculum class level for a design name such as "Primary 6" or "Senior 2".
func (s *seeder) level(name string) (int64, error) {
	short := strings.NewReplacer("Primary ", "P", "Senior ", "S").Replace(name)
	if len(short) > 2 {
		short = short[:2] // "P4A" -> "P4"
	}
	if notTaught[short] {
		return 0, fmt.Errorf("class level %q (from %q) is not one Maple teaches", short, name)
	}
	id, ok := s.levels[short]
	if !ok {
		return 0, fmt.Errorf("no class level %q (from %q)", short, name)
	}
	return id, nil
}

// subject is the curriculum subject for a design label, or 0 for one the curriculum lacks (Library, Guidance).
func (s *seeder) subject(label string) int64 {
	if name, ok := designSubjects[label]; ok {
		label = name
	}
	return s.subjects[label]
}

func (s *seeder) newClass(title string, school, level, teacher int64) (int64, error) {
	id, err := s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
		VALUES ($1, 'private', true, now(), $2, $3, $4) RETURNING id`, title, level, school, teacher)
	if err != nil {
		return 0, fmt.Errorf("class %s: %w", title, err)
	}
	s.classSchool[id] = school
	return id, nil
}

// isDesignLearner reports whether a sample name is the design learner (Daniel). He is a Senior 3
// learner at the first school and in only his own classes there, the ones his pages show (made
// with the live classes hub); the other samples' class lists, which put him in classes at other
// levels and schools, don't place him.
func (s *seeder) isDesignLearner(name string) bool {
	return canonical(name) == canonical(s.data.Accounts["student"].FullName)
}

// enrolled reports whether the learner is in the class.
func (s *seeder) enrolled(student, class int64) (bool, error) {
	var in bool
	err := s.pool.QueryRow(s.ctx, `SELECT EXISTS (SELECT 1 FROM classes_classenrollment
		WHERE enrolled_class_id = $1 AND student_id = $2 AND status = 'active')`, class, student).Scan(&in)
	return in, err
}

// schoolLearner is the learner a school sample (the school admin's Primary 4 roster, marks and fees)
// names. Those samples name a Primary 4A "Daniel Okello": he is that school's own learner of the same
// name, not the design learner, who is in Senior 3.
func (s *seeder) schoolLearner(name string) (int64, error) {
	if !s.isDesignLearner(name) {
		return s.user(name)
	}
	if s.namesake != 0 {
		return s.namesake, nil
	}
	id, err := s.scalar(`
		INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', 'student', false, true, false, now(), true, now())
		RETURNING id`, emailFor(canonical(name)+" p4a"), canonical(name))
	if err != nil {
		return 0, fmt.Errorf("the Primary 4A %s: %w", name, err)
	}
	if err := s.exec(`INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active')`, id); err != nil {
		return 0, fmt.Errorf("learner profile for the Primary 4A %s: %w", name, err)
	}
	s.namesake = id
	return id, nil
}

func (s *seeder) enrol(class int64, name string) error {
	if s.isDesignLearner(name) {
		return nil
	}
	student, err := s.user(name)
	if err != nil {
		return err
	}
	return s.enrolID(class, student)
}

func (s *seeder) enrolID(class, student int64) error {
	return s.exec(`INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
		VALUES ($1, $2, 'active', now()) ON CONFLICT DO NOTHING`, class, student)
}

func (s *seeder) seedClasses() error {
	classes, err := apiList[apiClass](s.data, "/api/v1/classes/")
	if err != nil {
		return err
	}
	for _, c := range classes {
		level, err := s.level(c.ClassLevelName)
		if err != nil {
			return err
		}
		teacher, err := s.user(c.TeacherName)
		if err != nil {
			return err
		}
		id, err := s.newClass(c.Title, s.schools[c.Institution], level, teacher)
		if err != nil {
			return err
		}
		s.classes[c.ID] = id
		roster, err := apiOne[apiRoster](s.data, fmt.Sprintf("/api/v1/classes/%d/roster/", c.ID))
		if err != nil {
			return err
		}
		withLearner := false
		for _, st := range roster.Students {
			withLearner = withLearner || s.isDesignLearner(st.StudentName)
		}
		for _, st := range roster.Students {
			if withLearner && !s.isDesignLearner(st.StudentName) && !slices.Contains(s.classmates, canonical(st.StudentName)) {
				s.classmates = append(s.classmates, canonical(st.StudentName))
			}
			if err := s.enrol(id, st.StudentName); err != nil {
				return err
			}
		}
	}
	return s.seedDesignClasses()
}

// seedDesignClasses makes Primary 4A, 4B and 4C and puts each design learner in one of them (the
// samples sometimes list a learner in two classes; the first one named wins).
func (s *seeder) seedDesignClasses() error {
	school := s.schools[1]
	level, err := s.level("Primary 4")
	if err != nil {
		return err
	}
	for _, title := range s.data.School.Timetable.Classes {
		teacher, err := s.user(designClassTeachers[title])
		if err != nil {
			return err
		}
		id, err := s.newClass(title, school, level, teacher)
		if err != nil {
			return err
		}
		s.designClasses[title] = id
	}
	placed := map[string]bool{}
	place := func(name, cls string) error {
		name = canonical(name)
		class, ok := s.designClasses["Primary "+strings.TrimPrefix(cls, "P")]
		if placed[name] || !ok {
			return nil
		}
		placed[name] = true
		student, err := s.schoolLearner(name)
		if err != nil {
			return err
		}
		return s.enrolID(class, student)
	}
	for _, m := range s.data.School.Marks {
		if err := place(m.Name, m.Cls); err != nil {
			return err
		}
	}
	for _, r := range s.data.School.Roster {
		if err := place(r.First+" "+r.Last, r.Cls); err != nil {
			return err
		}
	}
	return nil
}

// seedMemberships gives everyone a place in the schools their classes are in: staff by what they
// do there, learners as students, the parent through their children.
// The school accountant the seeder adds (see seedMemberships).
const (
	accountantName  = "Agnes Nakato"
	accountantEmail = "accountant@" + designEmailDomain
)

func (s *seeder) seedMemberships() error {
	head, err := s.user(s.data.Accounts["institution"].FullName)
	if err != nil {
		return err
	}
	// In the schools' order, not the map's, so the first school is the head's first membership on every seed.
	for _, fakeID := range schoolOrder() {
		if err := s.member(head, s.schools[fakeID], "headteacher"); err != nil {
			return err
		}
	}
	rows, err := s.pool.Query(s.ctx, `
		SELECT c.institution_id, c.teacher_id, 'class_teacher' FROM classes_class c
		UNION SELECT c.institution_id, e.student_id, 'student' FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		-- The schools' own order, so someone at two schools is first a member of the first on every seed.
		ORDER BY 1, 2, 3`)
	if err != nil {
		return err
	}
	type m struct {
		school, user int64
		role         string
	}
	var all []m
	for rows.Next() {
		var x m
		if err := rows.Scan(&x.school, &x.user, &x.role); err != nil {
			return err
		}
		all = append(all, x)
	}
	rows.Close()
	for _, x := range all {
		if err := s.member(x.user, x.school, x.role); err != nil {
			return err
		}
	}
	// The design learner's school is the first school, whatever classes the other samples name.
	learner, err := s.user(s.data.Accounts["student"].FullName)
	if err != nil {
		return err
	}
	if err := s.member(learner, s.schools[1], "student"); err != nil {
		return err
	}
	// The school's accountant: a registrar holding the Bursar's finance position, the only one that operates the
	// books under Maple's finance policy, so the fees, invoices, payments and ledger pages can be tested as the
	// person who runs them. The designs name no one in this role.
	accountant, err := s.person(accountantName, "teacher", accountantEmail)
	if err != nil {
		return err
	}
	if err := s.member(accountant, s.schools[1], "registrar"); err != nil {
		return err
	}
	if err := s.exec(`INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar') ON CONFLICT DO NOTHING`, s.schools[1], accountant); err != nil {
		return err
	}
	s.accountEmails["accountant"] = accountantEmail
	// Teachers who only appear on the timetable or in messages teach subjects at the first school.
	for _, name := range slices.Sorted(maps.Keys(s.roles)) {
		if s.roles[name] == "teacher" {
			if err := s.member(s.users[name], s.schools[1], "subject_teacher"); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *seeder) member(user, school int64, role string) error {
	return s.exec(`INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT $1, 'active', now(), $2, $3
		WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionmembership WHERE institution_id = $2 AND user_id = $3)`, role, school, user)
}

// childrenInSampleOrder lists the sample API's learners by its ids, so they are linked in the same order every run.
func childrenInSampleOrder(fake map[int64]string) []string {
	names := make([]string, 0, len(fake))
	for _, id := range slices.Sorted(maps.Keys(fake)) {
		names = append(names, fake[id])
	}
	return names
}

// seedFamilies links the demo parent to the four children the fake API gives her, approved.
func (s *seeder) seedFamilies() error {
	parent, err := s.user(s.data.Accounts["parent"].FullName)
	if err != nil {
		return err
	}
	for _, child := range childrenInSampleOrder(s.fakeStudents) {
		student, err := s.user(child)
		if err != nil {
			return err
		}
		err = s.exec(`INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
			SELECT 'mother', 'approved', now(), pp.id, sp.id FROM accounts_parentprofile pp, accounts_studentprofile sp
			WHERE pp.user_id = $1 AND sp.user_id = $2`, parent, student)
		if err != nil {
			return fmt.Errorf("link %s: %w", child, err)
		}
		var school int64
		if err := s.pool.QueryRow(s.ctx, `SELECT c.institution_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = $1 ORDER BY c.id LIMIT 1`, student).Scan(&school); err == nil {
			if err := s.member(parent, school, "parent"); err != nil {
				return err
			}
		}
	}
	return nil
}
