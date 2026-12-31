package main

import (
	"fmt"

	"github.com/jackc/pgx/v5"
)

// payingLearner is one of the new school's learners on the wizard's step five, with the number their parent pays from.
// The sample has asked nobody yet, so nothing about paying is stored: asking is what the page does.
type payingLearner struct {
	Name  string `json:"name"`
	Class string `json:"class"`
	Phone string `json:"phone"`
}

// payingLearners makes sure the sample's learners have accounts, before the school's rows are written in a transaction.
func (s *seeder) payingLearners(learners []payingLearner) (map[string]int64, error) {
	ids := make(map[string]int64, len(learners))
	for _, l := range learners {
		id, err := s.person(l.Name, "student", "")
		if err != nil {
			return nil, fmt.Errorf("the learner %s: %w", l.Name, err)
		}
		ids[l.Name] = id
	}
	return ids, nil
}

// storePayingLearners puts each learner in the school and in their stream, and keeps their parent's number.
func storePayingLearners(s *seeder, tx pgx.Tx, school, admin int64, learners []payingLearner, ids map[string]int64) error {
	for _, l := range learners {
		learner := ids[l.Name]
		for _, step := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at)
				SELECT $1, $2, 'student', 'active', now()
				 WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionmembership WHERE user_id = $1 AND institution_id = $2 AND role = 'student')`, []any{learner, school}},
			{`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, is_stream)
				SELECT $1::text, 'institution', true, now(), v.id, $2, $3, true FROM curriculum_classlevel v
				 WHERE v.name = $1::text AND NOT EXISTS (SELECT 1 FROM classes_class WHERE institution_id = $2 AND title = $1::text AND is_stream)
				 ORDER BY v.id LIMIT 1`, []any{l.Class, school, admin}},
			{`INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
				SELECT c.id, $1, 'active', now() FROM classes_class c
				 WHERE c.institution_id = $2 AND c.title = $3 AND c.is_stream
				   AND NOT EXISTS (SELECT 1 FROM classes_classenrollment WHERE enrolled_class_id = c.id AND student_id = $1)`, []any{learner, school, l.Class}},
		} {
			if _, err := tx.Exec(s.ctx, step.sql, step.args...); err != nil {
				return fmt.Errorf("%s at the new school: %w", l.Name, err)
			}
		}
		if l.Phone == "" {
			continue
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO school_parent_phones (school_id, learner_id, phone, set_by) VALUES ($1, $2, $3, $4)
			ON CONFLICT (school_id, learner_id) DO UPDATE SET phone = EXCLUDED.phone`, school, learner, l.Phone, admin); err != nil {
			return fmt.Errorf("the number of %s's parent: %w", l.Name, err)
		}
	}
	return nil
}
