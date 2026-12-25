package main

import (
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// The people around the learning pilot's two classes (audit findings F-01 and F-04): the leaders who approve a scheme of
// work, the class teachers who sign a report card, the guardians who read one, and a sign-in for every learner of the
// classes. The families are the cases the end-to-end checks need: one guardian of two children, one child with two
// guardians, a guardian whose link the school ended, and learners with no guardian on Maple.

// pilotStaff is someone who leads a pilot school. The key names their sign-in in the accounts file.
type pilotStaff struct{ school, key, name, role string }

var pilotLeaders = []pilotStaff{
	{practiceSchoolName, "practice_head", "Mrs. Juliet Nabirye", "headteacher"},
	{practiceSchoolName, "practice_dos", "Mr. Patrick Ssali", "dos"},
	{pilotSchoolName, "pilot_head", "Mr. Charles Odongo", "headteacher"},
	{pilotSchoolName, "pilot_dos", "Ms. Hellen Achan", "dos"},
}

// pilotGuardian is a guardian and the pilot learners they are linked to, by the key of the learner's sign-in.
type pilotGuardian struct {
	key, name, relationship, consent string
	children                         []string
}

var pilotGuardians = []pilotGuardian{
	{"practice_parent", "Harriet Ochieng", "mother", "approved", []string{"learner_s1"}},
	{"practice_parent_second", "Peter Ochieng", "father", "approved", []string{"learner_s1"}},
	{"practice_parent_two_children", "Florence Kiggundu", "guardian", "approved", []string{"activity_submitted", "activity_part2"}},
	{"practice_parent_ended", "Moses Akello", "guardian", "revoked", []string{"activity_started"}},
	{"pilot_parent", "Beatrice Okello", "mother", "approved", []string{"pilot_learner"}},
	{"pilot_parent_mercy", "Rose Namara", "mother", "approved", []string{"pilot_learner_mercy"}},
}

// seedPilotPeople runs after the pilot and the activity page, which make the classes and their learners.
func (s *seeder) seedPilotPeople() error {
	p := &pilot{s: s}
	for _, l := range pilotLeaders {
		id, err := p.signIn(l.key, l.name, "institution")
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
			SELECT $1, 'active', now(), id, $2 FROM institutions_institution WHERE name = $3`, l.role, id, l.school); err != nil {
			return fmt.Errorf("%s leads %s: %w", l.name, l.school, err)
		}
	}
	if err := s.pilotClassTeachers(); err != nil {
		return err
	}
	for _, g := range pilotGuardians {
		if err := p.guardian(g); err != nil {
			return fmt.Errorf("%s: %w", g.name, err)
		}
	}
	return s.pilotLearnersSignIn()
}

// signIn makes someone who signs in with the design password, with their address in the accounts file.
func (p *pilot) signIn(key, name, role string) (int64, error) {
	email := "pilot." + slugOf(key) + "@" + designEmailDomain
	p.s.accountEmails[key] = email
	return p.account(name, email, role)
}

// pilotClassTeachers makes each pilot class's Mathematics teacher the class teacher too, who signs its report cards.
func (s *seeder) pilotClassTeachers() error {
	n, err := s.scalar(`WITH made AS (
		  INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		  SELECT DISTINCT 'class_teacher', 'active', now(), c.institution_id, c.teacher_id
		    FROM classes_class c JOIN institutions_institution i ON i.id = c.institution_id
		    LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		    LEFT JOIN curriculum_subject sb ON sb.id = o.subject_id
		    JOIN curriculum_classlevel l ON l.id = c.class_level_id AND l.name = $3
		   WHERE (i.name = $1 AND c.institution_subject_id IS NULL) OR (i.name = $2 AND sb.code = $4)
		  ON CONFLICT DO NOTHING RETURNING 1)
		SELECT count(*) FROM made`, practiceSchoolName, pilotSchoolName, pilotLevel, pilotSubjectCode)
	if err != nil {
		return fmt.Errorf("the class teachers: %w", err)
	}
	if n != 2 {
		return fmt.Errorf("%d class teachers for the two pilot classes", n)
	}
	return nil
}

func (p *pilot) guardian(g pilotGuardian) error {
	id, err := p.signIn(g.key, g.name, "parent")
	if err != nil {
		return err
	}
	profile, err := p.s.scalar(`INSERT INTO accounts_parentprofile (user_id) VALUES ($1) RETURNING id`, id)
	if err != nil {
		return fmt.Errorf("the profile: %w", err)
	}
	for _, child := range g.children {
		_, err := p.s.scalar(`INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
			SELECT $1, $2, now(), $3, sp.id FROM accounts_studentprofile sp JOIN accounts_user u ON u.id = sp.user_id
			WHERE u.email = $4 RETURNING id`, g.relationship, g.consent, profile, p.s.accountEmails[child])
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("no learner signs in as %s", child)
		}
		if err != nil {
			return fmt.Errorf("the link to %s: %w", child, err)
		}
	}
	return nil
}

// pilotLearnersSignIn gives every learner of the two pilot classes the design password.
func (s *seeder) pilotLearnersSignIn() error {
	return s.exec(`UPDATE accounts_user u SET password = $1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		  JOIN institutions_institution i ON i.id = c.institution_id AND i.name = ANY($2)
		  JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		  JOIN curriculum_subject sb ON sb.id = o.subject_id AND sb.code = $3
		  JOIN curriculum_classlevel l ON l.id = c.class_level_id AND l.name = $4
		WHERE e.student_id = u.id AND e.status = 'active' AND u.password = '!'`,
		s.password, []string{practiceSchoolName, pilotSchoolName}, pilotSubjectCode, pilotLevel)
}
