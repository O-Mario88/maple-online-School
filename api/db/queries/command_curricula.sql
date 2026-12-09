-- name: CurriculumFrameworks :many
-- Every framework in the page's order, with its live subjects and the schools' own copies counted.
SELECT f.id, f.code, f.short, f.name, f.board, f.crest_key, f.grades, f.grade_range, f.schools, f.teachers, f.papers,
       f.paper_years, f.region, f.description, f.version, f.active,
       (SELECT count(*) FROM command_framework_subjects s WHERE s.framework_id = f.id AND s.retired_at IS NULL)::int AS subjects,
       (SELECT count(*) FROM command_template_clones c WHERE c.framework_id = f.id)::int AS clones
FROM command_curriculum_frameworks f
ORDER BY f.position, f.id;

-- name: FrameworkSubjects :many
-- Every subject still taught, in each framework's order.
SELECT id, framework_id, name, category, levels, resources, papers, about, topics, schools, teachers
FROM command_framework_subjects
WHERE retired_at IS NULL
ORDER BY framework_id, position, id;

-- name: FrameworkVersions :many
-- Every published version, newest first within each framework.
SELECT framework_id, version, published_on, published_by, note
FROM command_framework_versions
ORDER BY framework_id, version DESC;

-- name: LockFramework :one
SELECT id, short, version, active
FROM command_curriculum_frameworks
WHERE code = @code
FOR UPDATE;

-- name: FrameworkCodeTaken :one
SELECT EXISTS (SELECT 1 FROM command_curriculum_frameworks WHERE code = @code)::bool;

-- name: AddCurriculumFramework :one
INSERT INTO command_curriculum_frameworks (code, short, name, board, grade_range, region, version, active, position, created_by)
VALUES (@code, @short, @name, @board, @grade_range, @region, 1, false,
        (SELECT COALESCE(max(position), 0) + 1 FROM command_curriculum_frameworks), sqlc.narg(created_by))
RETURNING id;

-- name: SubjectNameTaken :one
SELECT EXISTS (
    SELECT 1 FROM command_framework_subjects WHERE framework_id = @framework_id AND lower(name) = lower(@name::text)
)::bool;

-- name: AddFrameworkSubject :one
INSERT INTO command_framework_subjects (framework_id, name, category, levels, position, created_by)
VALUES (@framework_id, @name, @category, @levels,
        (SELECT COALESCE(max(position), 0) + 1 FROM command_framework_subjects WHERE framework_id = @framework_id),
        sqlc.narg(created_by))
RETURNING id;

-- name: LockFrameworkSubject :one
SELECT s.id, s.name, f.code
FROM command_framework_subjects s
JOIN command_curriculum_frameworks f ON f.id = s.framework_id
WHERE s.id = @id AND s.retired_at IS NULL
FOR UPDATE OF s;

-- name: UpdateFrameworkSubject :exec
UPDATE command_framework_subjects
SET category = @category, levels = @levels, retired_at = sqlc.narg(retired_at)
WHERE id = @id;

-- name: AddTemplateClone :exec
INSERT INTO command_template_clones (framework_id, school, copy_name, version, cloned_by, created_at)
VALUES (@framework_id, @school, @copy_name, @version, sqlc.narg(cloned_by), @created_at);

-- name: PublishFramework :exec
UPDATE command_curriculum_frameworks
SET version = @version, active = true
WHERE id = @id;

-- name: AddFrameworkVersion :exec
INSERT INTO command_framework_versions (framework_id, version, published_on, published_by, note)
VALUES (@framework_id, @version, @published_on, @published_by, @note);

-- name: UserFullName :one
SELECT COALESCE(NULLIF(full_name, ''), email)::text FROM accounts_user WHERE id = @id;
