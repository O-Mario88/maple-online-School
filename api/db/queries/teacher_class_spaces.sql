-- Queries for the Teacher Class Spaces Manager (/teach/class-spaces).

-- name: ListTeacherClassSpaces :many
SELECT
    s.id,
    s.teacher_id,
    s.class_id,
    s.title,
    s.grade_level,
    s.subject,
    s.term_title,
    s.term_dates,
    s.capacity,
    GREATEST(
        s.students_count,
        (SELECT COUNT(*)::int FROM teacher_class_space_members m WHERE m.space_id = s.id)
    )::int AS students_count,
    s.curriculum_coverage,
    s.join_method,
    s.join_code,
    s.status,
    s.thumb_key,
    s.created_at,
    s.updated_at
FROM teacher_class_spaces s
WHERE s.teacher_id = $1
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only spaces linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (s.class_id IS NULL AND s.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (s.class_id IS NULL AND NOT s.personal AND sqlc.arg(show_unsorted)::boolean)
       OR EXISTS (SELECT 1 FROM classes_class wc
                  WHERE wc.id = s.class_id AND wc.teacher_id = s.teacher_id
                    AND wc.institution_id = sqlc.arg(workspace_school)::bigint))
ORDER BY s.updated_at DESC, s.id DESC;

-- name: GetTeacherClassSpaceByID :one
SELECT
    s.id,
    s.teacher_id,
    s.class_id,
    s.title,
    s.grade_level,
    s.subject,
    s.term_title,
    s.term_dates,
    s.capacity,
    GREATEST(
        s.students_count,
        (SELECT COUNT(*)::int FROM teacher_class_space_members m WHERE m.space_id = s.id)
    )::int AS students_count,
    s.curriculum_coverage,
    s.join_method,
    s.join_code,
    s.status,
    s.thumb_key,
    s.created_at,
    s.updated_at
FROM teacher_class_spaces s
WHERE s.id = $1 AND s.teacher_id = $2
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only spaces linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (s.class_id IS NULL AND s.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (s.class_id IS NULL AND NOT s.personal AND sqlc.arg(show_unsorted)::boolean)
       OR EXISTS (SELECT 1 FROM classes_class wc
                  WHERE wc.id = s.class_id AND wc.teacher_id = s.teacher_id
                    AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: CreateTeacherClassSpace :one
INSERT INTO teacher_class_spaces (
    teacher_id,
    class_id,
    title,
    grade_level,
    subject,
    term_title,
    term_dates,
    capacity,
    students_count,
    curriculum_coverage,
    join_method,
    join_code,
    status,
    thumb_key,
    personal
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
RETURNING id, teacher_id, class_id, title, grade_level, subject, term_title, term_dates, capacity, students_count, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at;

-- name: UpdateTeacherClassSpace :one
UPDATE teacher_class_spaces
SET title = $3,
    grade_level = $4,
    subject = $5,
    term_title = $6,
    term_dates = $7,
    capacity = $8,
    curriculum_coverage = $9,
    join_method = $10,
    join_code = $11,
    status = $12,
    updated_at = now()
WHERE id = $1 AND teacher_id = $2
RETURNING id, teacher_id, class_id, title, grade_level, subject, term_title, term_dates, capacity, students_count, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at;

-- name: DeleteTeacherClassSpace :execrows
DELETE FROM teacher_class_spaces
WHERE teacher_class_spaces.id = $1 AND teacher_class_spaces.teacher_id = $2
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only spaces linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (teacher_class_spaces.class_id IS NULL AND teacher_class_spaces.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (teacher_class_spaces.class_id IS NULL AND NOT teacher_class_spaces.personal AND sqlc.arg(show_unsorted)::boolean)
       OR EXISTS (SELECT 1 FROM classes_class wc
                  WHERE wc.id = teacher_class_spaces.class_id AND wc.teacher_id = teacher_class_spaces.teacher_id
                    AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: MoveTeacherClassSpace :exec
-- Moves the space into one of the teacher's school classes, or into their personal teaching (no class).
UPDATE teacher_class_spaces SET class_id = $3, personal = $4, updated_at = now()
WHERE id = $1 AND teacher_id = $2;
