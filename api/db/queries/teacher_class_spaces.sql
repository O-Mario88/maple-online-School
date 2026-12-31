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
    (SELECT COUNT(*) FROM class_space_learners l WHERE l.space_id = s.id)::int AS students_count,
    s.curriculum_coverage,
    s.join_method,
    s.join_code,
    s.status,
    s.thumb_key,
    s.created_at,
    s.updated_at,
    -- The class whose term marks the teacher enters: the school's own class behind the space, where it is for a subject.
    COALESCE((SELECT c.id FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
              WHERE c.id = s.class_id AND c.teacher_id = s.teacher_id AND NOT c.is_stream), 0)::bigint AS marks_class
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
    (SELECT COUNT(*) FROM class_space_learners l WHERE l.space_id = s.id)::int AS students_count,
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
    curriculum_coverage,
    join_method,
    join_code,
    status,
    thumb_key,
    personal
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
RETURNING id, teacher_id, class_id, title, grade_level, subject, term_title, term_dates, capacity,
    (SELECT COUNT(*) FROM class_space_learners l WHERE l.space_id = teacher_class_spaces.id)::int AS students_count, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at;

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
RETURNING id, teacher_id, class_id, title, grade_level, subject, term_title, term_dates, capacity,
    (SELECT COUNT(*) FROM class_space_learners l WHERE l.space_id = teacher_class_spaces.id)::int AS students_count, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at;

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

-- name: ListAssignmentClasses :many
-- What the teacher can set work for in this workspace, with the learners it would reach: their class spaces that
-- aren't archived, then their school classes. Those with nobody in them come last.
SELECT x.kind, x.id, x.title, x.detail, x.learner_ids
FROM (
    SELECT 'space'::text AS kind, s.id, s.title, s.term_title AS detail, s.updated_at,
           ARRAY(SELECT l.student_id FROM class_space_learners l WHERE l.space_id = s.id ORDER BY l.student_id)::bigint[] AS learner_ids
    FROM teacher_class_spaces s
    WHERE s.teacher_id = sqlc.arg(teacher_id) AND s.status <> 'archived'
      AND (sqlc.arg(workspace_school)::bigint = 0
           OR (s.class_id IS NULL AND s.personal AND sqlc.arg(workspace_school)::bigint = -1)
           OR (s.class_id IS NULL AND NOT s.personal AND sqlc.arg(show_unsorted)::boolean)
           OR EXISTS (SELECT 1 FROM classes_class wc
                      WHERE wc.id = s.class_id AND wc.teacher_id = s.teacher_id
                        AND wc.institution_id = sqlc.arg(workspace_school)::bigint))
    UNION ALL
    SELECT 'school_class', c.id, c.title::text, concat_ws(' · ', v.name, i.name), c.created_at,
           ARRAY(SELECT DISTINCT e.student_id FROM classes_classenrollment e
                 WHERE e.enrolled_class_id = c.id AND e.status = 'active' ORDER BY e.student_id)::bigint[]
    FROM classes_class c
    JOIN institutions_institution i ON i.id = c.institution_id
    JOIN curriculum_classlevel v ON v.id = c.class_level_id
    WHERE c.teacher_id = sqlc.arg(teacher_id)
      AND (sqlc.arg(workspace_school)::bigint = 0 OR c.institution_id = sqlc.arg(workspace_school)::bigint)
) x
ORDER BY cardinality(x.learner_ids) = 0, x.kind = 'school_class', x.updated_at DESC, x.id DESC;

-- name: ListTeacherSchoolClasses :many
-- The classes the teacher's schools gave them in this workspace, but for those one of their class spaces stands for.
SELECT c.id, c.title::text AS title, v.name::text AS grade_level, COALESCE(s.name, '')::text AS subject, i.name::text AS school,
       (SELECT count(DISTINCT e.student_id) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')::int AS students_count,
       COALESCE(t.name, '')::text AS term_title, t.start_date AS term_starts, t.end_date AS term_ends
FROM classes_class c
JOIN institutions_institution i ON i.id = c.institution_id
JOIN curriculum_classlevel v ON v.id = c.class_level_id
LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
LEFT JOIN curriculum_subject s ON s.id = o.subject_id
LEFT JOIN LATERAL (SELECT a.name, a.start_date, a.end_date FROM scheduling_academicterm a
                   WHERE a.institution_id = i.id AND a.is_active ORDER BY a.start_date DESC LIMIT 1) t ON true
WHERE c.teacher_id = sqlc.arg(teacher_id)
  AND (sqlc.arg(workspace_school)::bigint = 0 OR c.institution_id = sqlc.arg(workspace_school)::bigint)
  AND NOT EXISTS (SELECT 1 FROM teacher_class_spaces x WHERE x.class_id = c.id AND x.teacher_id = c.teacher_id AND x.status <> 'archived')
ORDER BY v.internal_canonical_grade, c.title, c.id;

-- name: ClassForSpace :one
-- What a class space takes from the school class it is for.
SELECT v.name::text AS grade_level, COALESCE(s.name, '')::text AS subject, COALESCE(t.name, '')::text AS term, t.start_date AS term_starts, t.end_date AS term_ends
FROM classes_class c
JOIN curriculum_classlevel v ON v.id = c.class_level_id
LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
LEFT JOIN curriculum_subject s ON s.id = o.subject_id
LEFT JOIN LATERAL (SELECT a.name, a.start_date, a.end_date FROM scheduling_academicterm a
                   WHERE a.institution_id = c.institution_id AND a.is_active ORDER BY a.start_date DESC LIMIT 1) t ON true
WHERE c.id = $1;

-- name: CountTeachersLearners :one
-- The learners in the teacher's active class spaces and school classes of this workspace, each counted once.
SELECT count(*)::int FROM (
    SELECT l.student_id
    FROM teacher_class_spaces s
    JOIN class_space_learners l ON l.space_id = s.id
    WHERE s.id = ANY(sqlc.arg(spaces)::bigint[])
    UNION
    SELECT e.student_id
    FROM classes_classenrollment e
    WHERE e.enrolled_class_id = ANY(sqlc.arg(classes)::bigint[]) AND e.status = 'active'
) learners;

-- name: LevelNamesForTeacher :many
-- The levels Maple teaches in the teacher's country, or all it teaches where the country has none.
SELECT v.name::text AS name
FROM curriculum_classlevel v
JOIN curriculum_educationlevel e ON e.id = v.level_id
WHERE v.offered AND e.track_id IN (SELECT * FROM teacher_tracks(sqlc.arg(teacher_id)::bigint))
GROUP BY v.name
ORDER BY min(v.internal_canonical_grade), v.name;

-- name: SubjectNamesForTeacher :many
-- The subjects with topics at those levels.
SELECT s.name::text AS name
FROM curriculum_subject s
WHERE EXISTS (SELECT 1 FROM curriculum_topic t
              JOIN curriculum_classlevel v ON v.id = t.class_level_id AND v.offered
              JOIN curriculum_educationlevel e ON e.id = v.level_id
              WHERE t.subject_id = s.id AND e.track_id IN (SELECT * FROM teacher_tracks(sqlc.arg(teacher_id)::bigint)))
GROUP BY s.name
ORDER BY s.name;

-- name: JoinableClassSpace :one
-- The active class space a join code opens, as one learner sees it.
SELECT s.id, s.title, s.grade_level, s.subject, s.term_title, s.capacity, u.full_name::text AS teacher,
       EXISTS (SELECT 1 FROM class_space_learners l WHERE l.space_id = s.id AND l.student_id = sqlc.arg(student_id))::boolean AS joined,
       (SELECT count(*) FROM class_space_learners l WHERE l.space_id = s.id)::int AS learners
FROM teacher_class_spaces s
JOIN accounts_user u ON u.id = s.teacher_id AND u.is_active
WHERE replace(s.join_code, ' ', '') = sqlc.arg(code)::text AND s.status = 'active';

-- name: LockClassSpace :one
-- Holds the space while someone joins, so two learners can't both take its last place.
SELECT id FROM teacher_class_spaces WHERE id = $1 FOR UPDATE;

-- name: JoinClassSpace :exec
INSERT INTO teacher_class_space_members (space_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;
