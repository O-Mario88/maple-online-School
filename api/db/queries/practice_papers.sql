-- Practice papers for the learner's exam simulator (migration 00044). Only published papers that have
-- questions are offered.

-- name: PublishedPracticePapers :many
SELECT p.id, p.board, p.subject, p.year, p.paper, p.exam, p.subject_name, p.section, p.minutes,
       (SELECT count(*) FROM practice_questions q WHERE q.paper_id = p.id)::bigint AS questions
FROM practice_papers p
WHERE p.published AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id)
ORDER BY p.year DESC, p.exam, p.subject_name, p.paper;

-- name: PublishedPracticePaper :one
SELECT id, board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes
FROM practice_papers WHERE id = $1 AND published;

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
