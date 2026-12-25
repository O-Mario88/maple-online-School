-- The files a learner puts with their work on an activity (migration 00400).

-- name: CountActivityFiles :one
-- How many files the work holds, and how many of them are with one box of it.
SELECT count(*)::int AS files, count(*) FILTER (WHERE place = sqlc.arg(place))::int AS here
FROM activity_attempt_files WHERE attempt_id = sqlc.arg(attempt_id) AND removed_at IS NULL;

-- name: SameActivityFile :one
-- The file a box already holds under this name with these bytes: one sent again because its answer was lost.
SELECT id, added_at FROM activity_attempt_files
WHERE attempt_id = $1 AND place = $2 AND name = $3 AND removed_at IS NULL AND bytes = $4 ORDER BY id LIMIT 1;

-- name: AddActivityFile :one
INSERT INTO activity_attempt_files (attempt_id, place, name, content_type, bytes)
VALUES ($1, $2, $3, $4, $5) RETURNING id, added_at;

-- name: ActivityFiles :many
-- The work's files as it stands, in the order they were added.
SELECT id, place, name, content_type, octet_length(bytes)::int AS size_bytes, added_at
FROM activity_attempt_files WHERE attempt_id = $1 AND removed_at IS NULL ORDER BY id;

-- name: HandedInFiles :many
-- The files each hand-in of the work went in with.
SELECT s.number, f.id, f.place, f.name, f.content_type, octet_length(f.bytes)::int AS size_bytes, f.added_at
FROM activity_submissions s
JOIN activity_submission_files k ON k.submission_id = s.id
JOIN activity_attempt_files f ON f.id = k.file_id
WHERE s.attempt_id = $1 ORDER BY s.number, f.id;

-- name: KeepSubmissionFiles :exec
-- Keeps the first part's files with the hand-in just made (KeepSubmission first).
INSERT INTO activity_submission_files (submission_id, file_id)
SELECT s.id, f.id
FROM activity_attempts a
JOIN activity_submissions s ON s.attempt_id = a.id AND s.number = a.submissions
JOIN activity_attempt_files f ON f.attempt_id = a.id AND f.removed_at IS NULL AND f.place NOT LIKE 'part2:%'
WHERE a.id = $1;

-- name: ActivityFilePlace :one
SELECT place FROM activity_attempt_files WHERE id = sqlc.arg(id) AND attempt_id = sqlc.arg(attempt_id) AND removed_at IS NULL;

-- name: DeleteActivityFile :execrows
-- Deletes a file no hand-in went in with.
DELETE FROM activity_attempt_files f WHERE f.id = $1
    AND NOT EXISTS (SELECT 1 FROM activity_submission_files k WHERE k.file_id = f.id);

-- name: TakeOutActivityFile :exec
UPDATE activity_attempt_files SET removed_at = now() WHERE id = $1;

-- name: LearnerActivityFile :one
SELECT f.name, f.content_type, f.bytes
FROM activity_attempt_files f JOIN activity_attempts a ON a.id = f.attempt_id
WHERE f.id = sqlc.arg(id) AND a.activity_id = sqlc.arg(activity_id) AND a.learner_id = sqlc.arg(learner_id);

-- name: HandedInActivityFile :one
-- A file of the work that has been handed in, with a hand-in of the first part or with the second part.
SELECT f.name, f.content_type, f.bytes
FROM activity_attempt_files f JOIN activity_attempts a ON a.id = f.attempt_id
WHERE f.id = sqlc.arg(id) AND a.id = sqlc.arg(attempt_id)
  AND (EXISTS (SELECT 1 FROM activity_submission_files k WHERE k.file_id = f.id)
       OR (f.place LIKE 'part2:%' AND f.removed_at IS NULL AND a.second_submitted_at IS NOT NULL));
