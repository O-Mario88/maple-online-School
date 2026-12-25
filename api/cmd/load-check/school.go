package main

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	learnersAClass    = 50
	teachersInSchool  = 40
	subjectsALearner  = 8
	signInPassword    = "Load-Check-Only-1"
	mathematicsColumn = 1 // Mathematics comes second in the subjects, which are read in order of id
)

// class is one stream: its class teacher, its learners and its Mathematics class with the teacher of that.
type class struct {
	stream, maths              int64
	classTeacher, mathsTeacher int64
	learners                   []int64
	assignment                 int64
	submissions                []int64
}

type school struct {
	id, term, head              int64
	subjects                    []int64
	learners, teachers, parents []int64
	classes                     []class
	emails                      []string // of the first class's learners, who have a password
}

// buildSchool makes a school of streams classes, each learner in a stream and eight subject classes, each with a parent.
func buildSchool(ctx context.Context, pool *pgxpool.Pool, streams int) (school, error) {
	var s school
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var err error
		s, err = insertSchool(ctx, tx, streams)
		return err
	})
	if err != nil {
		return school{}, err
	}
	if _, err := pool.Exec(ctx, `ANALYZE`); err != nil {
		return school{}, fmt.Errorf("analyse: %w", err)
	}
	return s, nil
}

func insertSchool(ctx context.Context, tx pgx.Tx, streams int) (school, error) {
	run := fmt.Sprintf("load%d", time.Now().UnixMilli())
	s := school{}
	if err := tx.QueryRow(ctx, `
		INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
		VALUES ($1, '#000000', '#ffffff', 'UG', 'uganda', 'trial', true, now(), '[]', 'secondary', false, now()) RETURNING id`,
		"Load Check School "+run).Scan(&s.id); err != nil {
		return s, fmt.Errorf("school: %w", err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 30, current_date + 60, true, $1, 'Term 3') RETURNING id`, s.id).Scan(&s.term); err != nil {
		return s, fmt.Errorf("term: %w", err)
	}
	password, err := identity.HashPassword(signInPassword)
	if err != nil {
		return s, fmt.Errorf("password: %w", err)
	}
	people := func(role, member string, n int) ([]int64, error) {
		return ids(ctx, tx, `
			WITH made AS (INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
			    whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
			  SELECT $1, false, $2 || '.' || $3 || '.' || g || '@' || $6 || '.test', 'Load ' || $3 || ' ' || g, 'UG', $2, false, true, false, now(), true, now()
			  FROM generate_series(1, $4::int) g RETURNING id),
			joined AS (INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
			  SELECT $3, 'active', now(), $5, id FROM made WHERE $3 <> 'parent' RETURNING 1)
			SELECT id FROM made ORDER BY id`, password, role, member, n, s.id, run)
	}
	heads, err := people("institution", "headteacher", 1)
	if err != nil {
		return s, fmt.Errorf("head: %w", err)
	}
	s.head = heads[0]
	if s.teachers, err = people("teacher", "class_teacher", teachersInSchool); err != nil {
		return s, fmt.Errorf("teachers: %w", err)
	}
	if s.learners, err = people("student", "student", streams*learnersAClass); err != nil {
		return s, fmt.Errorf("learners: %w", err)
	}
	if s.parents, err = people("parent", "parent", streams*learnersAClass); err != nil {
		return s, fmt.Errorf("parents: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		WITH child AS (INSERT INTO accounts_studentprofile (user_id, student_id_number, onboarding_status)
		    SELECT id, 'LC-' || id, 'complete' FROM unnest($1::bigint[]) id RETURNING id, user_id),
		  parent AS (INSERT INTO accounts_parentprofile (user_id) SELECT id FROM unnest($2::bigint[]) id RETURNING id, user_id),
		  pairs AS (SELECT * FROM unnest($1::bigint[], $2::bigint[]) p(learner, guardian))
		INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
		SELECT 'mother', 'approved', now(), parent.id, child.id FROM pairs
		JOIN child ON child.user_id = pairs.learner JOIN parent ON parent.user_id = pairs.guardian`, s.learners, s.parents); err != nil {
		return s, fmt.Errorf("families: %w", err)
	}
	if s.subjects, err = ids(ctx, tx, `SELECT min(id) FROM curriculum_subject
		WHERE name IN ('English', 'Mathematics', 'Geography', 'Biology', 'Chemistry', 'Physics', 'Kiswahili', 'Physical Education')
		GROUP BY name ORDER BY 1`); err != nil {
		return s, fmt.Errorf("subjects: %w", err)
	}
	if len(s.subjects) != subjectsALearner {
		return s, fmt.Errorf("the database has %d of the %d subjects this needs", len(s.subjects), subjectsALearner)
	}
	if s.emails, err = emails(ctx, tx, s.learners); err != nil {
		return s, fmt.Errorf("emails: %w", err)
	}
	return s, insertClasses(ctx, tx, &s, streams)
}

func insertClasses(ctx context.Context, tx pgx.Tx, s *school, streams int) error {
	offered, err := ids(ctx, tx, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id)
		SELECT true, $1, id FROM unnest($2::bigint[]) id ORDER BY id RETURNING id`, s.id, s.subjects)
	if err != nil {
		return fmt.Errorf("subjects offered: %w", err)
	}
	for i := range streams {
		c := class{classTeacher: s.teachers[i%len(s.teachers)], learners: s.learners[i*learnersAClass : (i+1)*learnersAClass]}
		level := fmt.Sprintf("S%d", i%4+1)
		add := func(title string, stream bool, teacher int64, subject *int64) (int64, error) {
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, is_stream, institution_subject_id)
				VALUES ($1, 'private', true, now(), (SELECT min(id) FROM curriculum_classlevel WHERE name = $2 AND offered), $3, $4, $5, $6) RETURNING id`,
				title, level, s.id, teacher, stream, subject).Scan(&id); err != nil {
				return 0, fmt.Errorf("class %s: %w", title, err)
			}
			_, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
				SELECT $1, id, 'active', now() FROM unnest($2::bigint[]) id`, id, c.learners)
			return id, err
		}
		if c.stream, err = add(fmt.Sprintf("%s Stream %d", level, i+1), true, c.classTeacher, nil); err != nil {
			return err
		}
		for n, subject := range s.subjects {
			teacher := s.teachers[(i*3+n*5+1)%len(s.teachers)]
			id, err := add(fmt.Sprintf("Subject %d for stream %d", n+1, i+1), false, teacher, &offered[n])
			if err != nil {
				return err
			}
			if n == mathematicsColumn {
				c.maths, c.mathsTeacher = id, teacher
			}
			for _, taught := range []int64{c.stream, id} {
				if _, err := tx.Exec(ctx, `INSERT INTO scheduling_timetableslot (institution_id, term_id, assigned_class_id, subject_id, teacher_id,
					day_of_week, start_time, end_time, is_active, is_draft, label)
					VALUES ($1, $2, $3, $4, $5, $6, make_time(8 + $7, 0, 0), make_time(8 + $7, 40, 0), $8, false, '')`,
					s.id, s.term, taught, subject, teacher, n%5, n, taught == c.stream); err != nil {
					return fmt.Errorf("timetable: %w", err)
				}
			}
		}
		s.classes = append(s.classes, c)
	}
	return nil
}

func ids(ctx context.Context, tx pgx.Tx, query string, args ...any) ([]int64, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func emails(ctx context.Context, tx pgx.Tx, users []int64) ([]string, error) {
	rows, err := tx.Query(ctx, `SELECT email FROM accounts_user WHERE id = ANY($1) ORDER BY id`, users)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}
