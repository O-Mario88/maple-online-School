-- Practice papers for the learner's exam simulator (migration 00044). Only published papers that have
-- questions are offered.

-- name: PublishedPracticePapers :many
-- Each with whether this learner saved it, and its label: its own (migration 00301), else the one the curriculum
-- review gave its sitting's past paper (migration 00052), else unclassified. Only the curriculum's papers and those for any curriculum
-- (migration 00288); a curriculum of 0 leaves only the latter.
SELECT p.id, p.board, p.subject, p.year, p.paper, p.exam, p.subject_name, p.section, p.minutes,
       (SELECT count(*) FROM practice_questions q WHERE q.paper_id = p.id)::bigint AS questions,
       p.total_marks,
       EXISTS (SELECT 1 FROM practice_paper_saves s WHERE s.paper_id = p.id AND s.user_id = sqlc.arg(user_id)) AS saved,
       COALESCE(p.label, (SELECT pp.paper_label FROM past_papers pp WHERE pp.board = p.board AND pp.subject = p.subject AND pp.year = p.year),
                'unclassified')::text AS label
FROM practice_papers p
WHERE p.published AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id)
  AND (p.curriculum_neutral OR p.curriculum_id = sqlc.arg(curriculum_id)::bigint)
ORDER BY p.year DESC, p.exam, p.subject_name, p.paper;

-- name: PublishedPracticePaper :one
SELECT id, board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes
FROM practice_papers WHERE id = sqlc.arg(id) AND published
  AND (curriculum_neutral OR curriculum_id = sqlc.arg(curriculum_id)::bigint);

-- name: PracticeQuestions :many
SELECT n, text, figure_asset, figure_label, options, answer, domain, summary, steps, scheme, topic
FROM practice_questions WHERE paper_id = $1 ORDER BY n;

-- name: UpsertPracticePaper :one
INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes, published)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
ON CONFLICT (board, subject, year, paper) DO UPDATE SET exam = EXCLUDED.exam, subject_name = EXCLUDED.subject_name,
    subject_short = EXCLUDED.subject_short, section = EXCLUDED.section, sub = EXCLUDED.sub, minutes = EXCLUDED.minutes,
    published = true, updated_at = now()
RETURNING id;

-- name: ClearPracticeQuestions :exec
DELETE FROM practice_questions WHERE paper_id = $1;

-- name: InsertPracticeQuestion :exec
INSERT INTO practice_questions (paper_id, n, text, figure_asset, figure_label, options, answer, domain, summary, steps, scheme, topic)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12);

-- ---- a learner's own record: saved papers and attempts (migration 00045) ------------------------

-- name: SavePracticePaper :exec
-- Saving it again keeps the first save.
INSERT INTO practice_paper_saves (user_id, paper_id) VALUES (sqlc.arg(user_id), sqlc.arg(paper_id))
ON CONFLICT (user_id, paper_id) DO NOTHING;

-- name: UnsavePracticePaper :exec
DELETE FROM practice_paper_saves WHERE user_id = sqlc.arg(user_id) AND paper_id = sqlc.arg(paper_id);

-- name: DropUnfinishedPracticeAttempt :exec
DELETE FROM practice_attempts WHERE user_id = sqlc.arg(user_id) AND paper_id = sqlc.arg(paper_id) AND NOT completed;

-- name: InsertPracticeAttempt :one
INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed)
VALUES (sqlc.arg(user_id), sqlc.arg(paper_id), sqlc.arg(answers), sqlc.arg(answered), sqlc.arg(correct), sqlc.arg(total), sqlc.arg(completed))
RETURNING id, created_at;

-- name: RecentPracticeAttemptCount :one
-- Attempts this learner stored in the last hour, to keep one person from flooding the table.
SELECT count(*)::bigint FROM practice_attempts WHERE user_id = sqlc.arg(user_id) AND created_at > now() - interval '1 hour';

-- name: PracticeAttempts :many
-- This learner's attempts, newest first, with the paper each was on.
SELECT a.id, a.paper_id, a.mode, a.answered, a.correct, a.total, a.completed, a.created_at, p.exam, p.subject_name, p.year, p.paper
FROM practice_attempts a JOIN practice_papers p ON p.id = a.paper_id
WHERE a.user_id = sqlc.arg(user_id)
ORDER BY a.created_at DESC, a.id DESC
LIMIT sqlc.arg(max_rows);

-- name: PracticeRecordCounts :one
-- The published papers this learner saved and every attempt they made.
SELECT (SELECT count(*) FROM practice_paper_saves s JOIN practice_papers p ON p.id = s.paper_id
        WHERE s.user_id = sqlc.arg(user_id) AND p.published)::bigint AS saved,
       (SELECT count(*) FROM practice_attempts a WHERE a.user_id = sqlc.arg(user_id))::bigint AS sessions;

-- name: RecentSubmittedPracticeScores :many
-- The marks of this learner's latest submitted attempts, newest first.
SELECT correct, total FROM practice_attempts
WHERE user_id = sqlc.arg(user_id) AND completed
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(max_rows);
