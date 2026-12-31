-- Practice papers for the learner's exam simulator (migration 00044). Only published papers that have
-- questions are offered.

-- name: PublishedPracticePapers :many
-- Each with whether this learner saved it, and its label: its own (migration 00301), else the one the curriculum
-- review gave its sitting's past paper (migration 00052), else unclassified. Only the curriculum's papers and those for any curriculum
-- (migration 00288); a curriculum of 0 leaves only the latter. The papers for the exam at the end of the learner's own
-- level come first.
SELECT p.id, p.board, p.subject, p.year, p.paper, p.exam, p.subject_name, p.section, p.minutes,
       (SELECT count(*) FROM practice_questions q WHERE q.paper_id = p.id)::bigint AS questions,
       -- The marks of the questions it has here, whatever the board's whole paper carries.
       COALESCE((SELECT sum(q.marks) FROM practice_questions q WHERE q.paper_id = p.id), 0)::int AS marks,
       EXISTS (SELECT 1 FROM practice_paper_saves s WHERE s.paper_id = p.id AND s.user_id = sqlc.arg(user_id)) AS saved,
       practice_paper_label(p.id)::text AS label,
       p.source, p.permitted_use
FROM practice_papers p
WHERE p.published AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id)
  AND (p.curriculum_neutral OR p.curriculum_id = sqlc.arg(curriculum_id)::bigint)
ORDER BY EXISTS (SELECT 1 FROM education_level_exams e WHERE e.education_level_id = sqlc.arg(education_level_id)::bigint
                   AND upper(split_part(e.board, '-', 2)) = p.exam
                 UNION ALL
                 SELECT 1 FROM national_exam_classes n JOIN curriculum_classlevel cl ON cl.id = n.class_level_id
                 WHERE n.exam_code = p.exam AND cl.level_id = sqlc.arg(education_level_id)::bigint) DESC,
         p.year DESC, p.exam, p.subject_name, p.paper;

-- name: PublishedPracticePaper :one
SELECT p.id, p.board, p.subject, p.year, p.paper, p.exam, p.subject_name, p.subject_short, p.section, p.sub, p.minutes,
       p.source, p.permitted_use,
       practice_paper_label(p.id)::text AS label
FROM practice_papers p WHERE p.id = sqlc.arg(id)
  -- A paper a teacher set for the learner opens for them whatever else is offered to them.
  AND (sqlc.arg(set_for_them)::boolean OR p.published AND (p.curriculum_neutral OR p.curriculum_id = sqlc.arg(curriculum_id)::bigint));

-- name: PracticeQuestions :many
SELECT n, text, figure_asset, figure_label, options, answer, domain, summary, steps, scheme, topic, kind, marks, guide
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
INSERT INTO practice_questions (paper_id, n, text, figure_asset, figure_label, options, answer, domain, summary, steps, scheme, topic, kind, marks, guide)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15);

-- name: TiePracticeQuestion :execrows
-- The curriculum topic the question tests: its class and name in the paper's subject and curriculum. A topic Maple does
-- not hold leaves the question untied.
UPDATE practice_questions q SET topic_id = t.id
FROM practice_papers p, curriculum_topic t
JOIN curriculum_subject s ON s.id = t.subject_id
JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
WHERE q.paper_id = sqlc.arg(paper_id) AND q.n = sqlc.arg(n) AND p.id = q.paper_id
  AND lower(s.name) = lower(p.subject_name) AND el.track_id = p.curriculum_id
  AND cl.name = sqlc.arg(class_name) AND lower(t.name) = lower(sqlc.arg(topic_name));

-- ---- a learner's own record: saved papers and attempts (migration 00045) ------------------------

-- name: SavePracticePaper :exec
-- Saving it again keeps the first save.
INSERT INTO practice_paper_saves (user_id, paper_id) VALUES (sqlc.arg(user_id), sqlc.arg(paper_id))
ON CONFLICT (user_id, paper_id) DO NOTHING;

-- name: UnsavePracticePaper :exec
DELETE FROM practice_paper_saves WHERE user_id = sqlc.arg(user_id) AND paper_id = sqlc.arg(paper_id);

-- name: DropUnfinishedPracticeAttempt :exec
DELETE FROM practice_attempts WHERE user_id = sqlc.arg(user_id) AND paper_id = sqlc.arg(paper_id) AND NOT completed AND NOT set_aside;

-- name: InsertPracticeAttempt :one
INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed)
VALUES (sqlc.arg(user_id), sqlc.arg(paper_id), sqlc.arg(answers), sqlc.arg(answered), sqlc.arg(correct), sqlc.arg(total), sqlc.arg(completed))
RETURNING id, created_at;

-- name: RecentPracticeAttemptCount :one
-- Attempts this learner stored in the last hour, to keep one person from flooding the table.
SELECT count(*)::bigint FROM practice_attempts WHERE user_id = sqlc.arg(user_id) AND created_at > now() - interval '1 hour';

-- name: PracticeAttempts :many
-- This learner's attempts, newest first, or only the one named, with the paper each was on. A teacher's marks count once
-- they are sent; until then written says how many questions the marks leave out.
SELECT a.id, a.paper_id, a.mode, a.answered, a.correct, a.total, a.completed, a.created_at, p.exam, p.subject_name, p.year, p.paper,
       p.published, p.withdrawn_at, (a.assessment_id IS NOT NULL)::boolean AS is_set, (g.id IS NOT NULL)::boolean AS graded,
       COALESCE(g.total_score, a.correct)::float8 AS score,
       (CASE WHEN g.id IS NULL THEN a.total ELSE (SELECT COALESCE(sum(q.marks), 0) FROM practice_questions q WHERE q.paper_id = p.id) END)::int AS out_of,
       (CASE WHEN g.id IS NULL THEN (SELECT count(*) FROM practice_questions q WHERE q.paper_id = p.id AND q.kind = 'written') ELSE 0 END)::int AS written
FROM practice_attempts a JOIN practice_papers p ON p.id = a.paper_id
LEFT JOIN assessments_submission g ON g.assessment_id = a.assessment_id AND g.student_id = a.user_id AND g.status = 'graded' AND a.completed
WHERE a.user_id = sqlc.arg(user_id) AND (sqlc.arg(attempt_id)::bigint = 0 OR a.id = sqlc.arg(attempt_id)::bigint)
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
