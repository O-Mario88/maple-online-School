package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// outsideTheirSchool are the learners enrolled in a school's class without being members of that school. The API
// refuses such an enrolment, so the sample must not hold one either: pages that read the school's members would leave
// these learners out while its class pages show them (audit finding F-019).
const outsideTheirSchool = `SELECT DISTINCT c.institution_id, e.student_id
	FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
	WHERE e.status = 'active' AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m
		WHERE m.user_id = e.student_id AND m.institution_id = c.institution_id AND m.role = 'student' AND m.status = 'active')`

// joinClassSchools makes every learner enrolled in a class a member of the class's school. It runs before the steps
// that bring a school's totals forward, so those totals count them.
func joinClassSchools(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	tag, err := pool.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT 'student', 'active', now(), o.institution_id, o.student_id FROM (`+outsideTheirSchool+`) o ORDER BY o.student_id
		ON CONFLICT (user_id, institution_id, role) DO NOTHING`)
	if err != nil {
		return 0, fmt.Errorf("join the learners to their schools: %w", err)
	}
	return tag.RowsAffected(), nil
}

// checkClassMembers fails the seed when a step after joinClassSchools enrolled a learner outside their school.
func checkClassMembers(ctx context.Context, pool *pgxpool.Pool) error {
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM (`+outsideTheirSchool+`) o`).Scan(&n); err != nil {
		return fmt.Errorf("check the class members: %w", err)
	}
	if n > 0 {
		return fmt.Errorf("%d learners are enrolled in a class of a school they don't belong to", n)
	}
	return nil
}
