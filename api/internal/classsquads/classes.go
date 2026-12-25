package classsquads

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// subjectName is the one subject a class c teaches, or "": the school's own name for it, then the curriculum's, then
// the one a teacher's own class space names. It reads c's offered subject as i and the curriculum's as cs.
const subjectName = `COALESCE(NULLIF(i.custom_name, ''), cs.name,
	(SELECT NULLIF(sp.subject, '') FROM teacher_class_spaces sp WHERE sp.class_id = c.id ORDER BY sp.id LIMIT 1), '')`

// Choice is a class and its one subject, as the Study Squads page offers them. Own is whether the caller teaches it,
// and so may make squads of it; Teacher is whoever does.
type Choice struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Subject string `json:"subject"`
	Own     bool   `json:"own"`
	Teacher string `json:"teacher"`
}

// choices are the classes the caller teaches one subject to and has not finished, and those whose squads they look
// after; the ones with squads come first. A class goes by the stream all its learners are in, else by its level, with
// its title where that names two classes of one subject.
func (s *store) choices(ctx context.Context, staff int64) ([]Choice, error) {
	rows, err := s.pool.Query(ctx, `
		WITH after AS (SELECT DISTINCT c.id`+lookedAfterBy+`),
		offered AS (
		  SELECT c.id, c.title, c.teacher_id = $1 AS own, tu.full_name AS teacher, c.id IN (SELECT id FROM after) AS has_squads,
		         `+subjectName+` AS subject, COALESCE(l.internal_canonical_grade, 0) AS grade,
		         COALESCE((SELECT min(st.title) FROM classes_classenrollment e
		                     LEFT JOIN LATERAL (
		                       SELECT s.id, s.title FROM classes_class s
		                         JOIN classes_classenrollment se ON se.enrolled_class_id = s.id AND se.status = 'active'
		                        WHERE s.is_stream AND s.institution_id = c.institution_id AND s.class_level_id = c.class_level_id
		                          AND se.student_id = e.student_id
		                        ORDER BY s.id LIMIT 1) st ON true
		                    WHERE e.enrolled_class_id = c.id AND e.status = 'active'
		                   HAVING count(DISTINCT st.id) = 1 AND bool_and(st.id IS NOT NULL)), l.name, c.title) AS name
		    FROM classes_class c
		    JOIN accounts_user tu ON tu.id = c.teacher_id
		    LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		    LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		    LEFT JOIN curriculum_subject cs ON cs.id = i.subject_id
		   WHERE c.id IN (SELECT id FROM after)
		      OR (c.teacher_id = $1 AND NOT c.is_stream
		          AND (c.ends_on IS NULL OR c.ends_on >= (now() AT TIME ZONE 'Africa/Kampala')::date)))
		SELECT id, CASE WHEN count(*) OVER (PARTITION BY name, subject) > 1 THEN name || ' · ' || title ELSE name END, subject, own, teacher
		  FROM offered WHERE subject <> '' ORDER BY has_squads DESC, grade, id`, staff, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("list the classes a person has squads in: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Choice])
	if err != nil {
		return nil, fmt.Errorf("list the classes a person has squads in: %w", err)
	}
	return append([]Choice{}, out...), nil
}
