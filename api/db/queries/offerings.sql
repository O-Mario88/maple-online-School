-- School subject offerings (migration 00062, docs/curriculum-cbc.md phase 6a).

-- name: OfferingSchool :one
-- A school, its country and level, and whether the user is one of its active leaders.
SELECT i.id, i.name, i.country_code, i.school_level,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m
               WHERE m.institution_id = i.id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                 AND m.role = ANY(sqlc.arg(leader_roles)::text[]))::boolean AS leads
FROM institutions_institution i
WHERE i.id = sqlc.arg(school);

-- name: SchoolOfferingClasses :many
-- The classes a school has set up, with who set them last.
SELECT o.class_level_id, o.updated_at, COALESCE(u.full_name, '')::text AS updated_by_name
FROM school_offering_classes o
LEFT JOIN accounts_user u ON u.id = o.updated_by
WHERE o.institution_id = $1;

-- name: SchoolOfferedSubjects :many
SELECT class_level_id, subject_id FROM school_subject_offerings WHERE institution_id = $1;

-- name: SaveSchoolOfferingClass :exec
INSERT INTO school_offering_classes (institution_id, class_level_id, updated_by, updated_at)
VALUES (sqlc.arg(institution_id), sqlc.arg(class_level_id), sqlc.arg(updated_by), now())
ON CONFLICT (institution_id, class_level_id) DO UPDATE SET updated_by = EXCLUDED.updated_by, updated_at = now();

-- name: ClearSchoolOfferedSubjects :exec
DELETE FROM school_subject_offerings WHERE institution_id = $1 AND class_level_id = $2;

-- name: AddSchoolOfferedSubjects :exec
INSERT INTO school_subject_offerings (institution_id, class_level_id, subject_id)
SELECT sqlc.arg(institution_id), sqlc.arg(class_level_id), unnest(sqlc.arg(subject_ids)::bigint[]);

-- name: LearnerSchoolOfferings :many
-- For each class set up by a school where the user is an active learner, the electives those schools offer in it
-- (every school's, when a learner belongs to more than one).
SELECT o.class_level_id,
       COALESCE(array_agg(DISTINCT s.subject_id) FILTER (WHERE s.subject_id IS NOT NULL), '{}')::bigint[] AS subject_ids
FROM institutions_institutionmembership m
JOIN school_offering_classes o ON o.institution_id = m.institution_id
LEFT JOIN school_subject_offerings s ON s.institution_id = o.institution_id AND s.class_level_id = o.class_level_id
WHERE m.user_id = $1 AND m.role = 'student' AND m.status = 'active'
GROUP BY o.class_level_id
ORDER BY o.class_level_id;

-- name: LearnerSchoolClass :one
-- Where a school's learner begins their set-up: the class their school has put them in (a stream first), or, in no
-- class yet, the curriculum of the school's country. No row for a learner at no school.
SELECT t.id AS track_id, i.name AS school, COALESCE(cls.class_level_id, 0)::bigint AS class_level_id, COALESCE(cls.class_name, '')::text AS class_name
FROM institutions_institutionmembership m
JOIN institutions_institution i ON i.id = m.institution_id
LEFT JOIN LATERAL (
  SELECT cl.id AS class_level_id, cl.name AS class_name, el.track_id
  FROM classes_classenrollment e
  JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = m.institution_id
  JOIN curriculum_classlevel cl ON cl.id = c.class_level_id AND cl.offered
  JOIN curriculum_educationlevel el ON el.id = cl.level_id
  WHERE e.student_id = m.user_id AND e.status = 'active'
  ORDER BY c.is_stream DESC, c.id LIMIT 1
) cls ON true
JOIN LATERAL (
  SELECT t.id FROM curriculum_curriculumtrack t LEFT JOIN curriculum_country co ON co.id = t.country_id
  WHERE t.status = 'published' AND CASE WHEN cls.track_id IS NULL THEN co.code = i.country_code ELSE t.id = cls.track_id END
  ORDER BY t.id LIMIT 1
) t ON true
WHERE m.user_id = $1 AND m.role = 'student' AND m.status = 'active'
ORDER BY cls.class_level_id IS NULL, m.joined_at, m.id LIMIT 1;
