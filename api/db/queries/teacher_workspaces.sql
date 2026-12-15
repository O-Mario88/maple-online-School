-- Which workspaces a teacher may work in (internal/teacherscope): each school where they hold an
-- active staff membership, and their own independent tutoring.

-- name: TeacherSchoolWorkspaces :many
-- Every active school where the user holds an active staff membership, with all their roles there.
SELECT i.id AS school_id,
       i.name AS school_name,
       array_agg(DISTINCT m.role ORDER BY m.role)::text[] AS roles
FROM institutions_institutionmembership m
JOIN institutions_institution i ON i.id = m.institution_id
WHERE m.user_id = $1
  AND m.status = 'active'
  AND i.is_active
  AND m.role = ANY(sqlc.arg(staff_roles)::text[])
GROUP BY i.id, i.name
ORDER BY i.name, i.id;

-- name: TeacherWorksAtSchool :one
-- Whether the user holds an active staff membership at this active school.
SELECT EXISTS (
    SELECT 1
    FROM institutions_institutionmembership m
    JOIN institutions_institution i ON i.id = m.institution_id
    WHERE m.user_id = $1
      AND m.institution_id = $2
      AND m.status = 'active'
      AND i.is_active
      AND m.role = ANY(sqlc.arg(staff_roles)::text[])
)::boolean;

-- name: TeacherHasTutorProfile :one
SELECT EXISTS (SELECT 1 FROM tutor_profiles WHERE user_id = $1)::boolean;

-- name: TeacherClassInSchool :one
-- Whether the class is taught by this teacher; school_id 0 accepts any school, otherwise the class
-- must belong to that school.
SELECT EXISTS (
    SELECT 1 FROM classes_class c
    WHERE c.id = $1 AND c.teacher_id = $2
      AND (sqlc.arg(school_id)::bigint = 0 OR c.institution_id = sqlc.arg(school_id))
)::boolean;
