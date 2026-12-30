-- name: TeacherScreenings :many
-- Every screened application in the queue's order, with whoever it is assigned to.
SELECT s.id, s.ref, s.name, s.country, s.flag, s.subjects, s.level, s.photo_key, s.checks, s.score, s.safeguarding,
       s.status, s.submitted_at, s.ai_read, COALESCE(u.full_name, '')::text AS assigned_name
FROM command_teacher_screenings s
LEFT JOIN accounts_user u ON u.id = s.assigned_to
ORDER BY s.position, s.id;

-- name: ScreeningDocuments :many
SELECT screening_id, title, file_name
FROM command_screening_documents
ORDER BY screening_id, position;

-- name: ScreeningDecisions :many
-- Every decision, note and assignment, newest first within each application.
SELECT screening_id, action, note, override, by_name, decided_at
FROM command_screening_decisions
ORDER BY screening_id, id DESC;

-- name: MapleTeacherApplications :many
-- Applications made on Maple and sent in, for the queue after the screened ones; drafts aren't Maple's to review.
SELECT a.user_id, u.full_name, a.status, a.answers, a.submitted_at
FROM teacher_applications a
JOIN accounts_user u ON u.id = a.user_id
WHERE a.status <> 'draft'
ORDER BY a.submitted_at DESC, a.user_id
LIMIT 500;

-- name: MapleApplicationDocuments :many
SELECT user_id, kind, file_name, (opened_at IS NOT NULL)::boolean AS opened
FROM teacher_application_documents
WHERE user_id = ANY(sqlc.arg(users)::bigint[])
ORDER BY user_id, created_at, id;

-- name: LockScreening :one
SELECT id, name, checks, safeguarding, status
FROM command_teacher_screenings
WHERE ref = @ref
FOR UPDATE;

-- name: SetScreeningStatus :exec
UPDATE command_teacher_screenings SET status = @status WHERE id = @id;

-- name: AssignScreening :exec
UPDATE command_teacher_screenings SET assigned_to = @assigned_to WHERE id = @id;

-- name: AddScreeningDecision :exec
INSERT INTO command_screening_decisions (screening_id, action, note, override, decided_by, by_name)
VALUES (@screening_id, @action, @note, @override, sqlc.narg(decided_by), @by_name);
