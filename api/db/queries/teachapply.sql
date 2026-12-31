-- A teacher's application to teach on Maple (internal/teachapply).

-- name: TeacherApplication :one
SELECT u.full_name, u.email, u.role, a.status, a.answers, a.submitted_at, a.decided_at, a.decline_reason
FROM accounts_user u JOIN teacher_applications a ON a.user_id = u.id
WHERE u.id = $1;

-- name: StartTeacherApplication :exec
INSERT INTO teacher_applications (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;

-- name: SaveTeacherApplication :execrows
-- Keeps the answers while the application is a draft; editing a declined one makes it a draft again.
INSERT INTO teacher_applications (user_id, answers) VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE SET answers = EXCLUDED.answers, status = 'draft', decided_at = NULL,
  decided_by = NULL, updated_at = now()
WHERE teacher_applications.status IN ('draft', 'declined');

-- name: UnknownTeachingSubjects :many
-- Which of the names are no subject of a curriculum Maple teaches, under any of its boards' names.
SELECT given.title::text AS title FROM unnest(sqlc.arg(names)::text[]) AS given(title)
WHERE NOT EXISTS (SELECT 1 FROM curriculum_subject s WHERE subject_family(s.name) = subject_family(given.title))
ORDER BY given.title;

-- name: SubmitTeacherApplication :execrows
UPDATE teacher_applications SET status = 'submitted', submitted_at = now(), decided_at = NULL, decided_by = NULL,
  decline_reason = '', updated_at = now()
WHERE user_id = $1 AND status IN ('draft', 'declined');

-- name: DecideTeacherApplication :execrows
UPDATE teacher_applications SET status = sqlc.arg(status), decided_at = now(), decided_by = sqlc.arg(decided_by),
  decline_reason = sqlc.arg(decline_reason), updated_at = now()
WHERE user_id = sqlc.arg(user_id) AND status = 'submitted';

-- name: TeacherApplicationQueue :many
SELECT a.user_id, u.full_name, u.email, a.status, a.answers, a.submitted_at, a.decided_at
FROM teacher_applications a JOIN accounts_user u ON u.id = a.user_id
WHERE a.status = $1
ORDER BY a.submitted_at, a.user_id
LIMIT 200;

-- name: TeacherApplicationDocumentKinds :many
SELECT DISTINCT user_id, kind FROM teacher_application_documents
WHERE user_id = ANY(sqlc.arg(users)::bigint[])
ORDER BY user_id, kind;

-- name: HasProfilePhoto :one
SELECT EXISTS (SELECT 1 FROM profile_photos WHERE user_id = $1);

-- name: AddTeacherApplicationDocument :one
INSERT INTO teacher_application_documents (user_id, kind, file_name, content_type, size_bytes, sha256, storage_key)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, created_at;

-- name: TeacherApplicationDocuments :many
SELECT id, kind, file_name, content_type, size_bytes, created_at
FROM teacher_application_documents WHERE user_id = $1
ORDER BY created_at, id;

-- name: TeacherApplicationDocument :one
SELECT user_id, file_name, content_type, storage_key FROM teacher_application_documents WHERE id = $1;

-- name: OpenTeacherApplicationDocument :one
-- An administrator opens a paper of somebody's application; the first opening is kept, with who made it.
UPDATE teacher_application_documents SET opened_at = COALESCE(opened_at, now()), opened_by = COALESCE(opened_by, sqlc.arg(admin)::bigint)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
RETURNING id, kind, file_name, content_type, size_bytes, created_at;

-- name: UnopenedApplicationPapers :one
-- How many of the papers that prove who an applicant is and what they studied nobody has opened.
SELECT count(*)::int FROM teacher_application_documents
WHERE user_id = $1 AND kind IN ('government_id', 'academic') AND opened_at IS NULL;

-- name: DeleteTeacherApplicationDocument :one
-- Removes one of the applicant's own documents while the application can still change; returns where its
-- bytes are, so they go too.
DELETE FROM teacher_application_documents d
USING teacher_applications a
WHERE d.id = $1 AND d.user_id = $2 AND a.user_id = d.user_id AND a.status IN ('draft', 'declined')
RETURNING d.storage_key;
