-- Kenya's past papers by system (migration 00295, docs/kenya-assessment-chain.md A7). A paper's board names its
-- national exam (kjsea is KJSEA's).

-- name: LearnerNationalExam :one
-- The national assessment the learner's class leads to.
SELECT nx.exam_code FROM account_setups s
JOIN national_exam_classes nx ON nx.class_level_id = s.class_level_id
WHERE s.account_id = $1;

-- name: CBEPapersForExam :many
SELECT p.board, p.subject, p.year, p.title, p.exam, p.subject_name, e.code AS exam_code
FROM past_papers p
JOIN national_exams e ON e.code = upper(p.board) AND e.system_code = 'CBE_26333'
WHERE p.published AND e.code = $1
ORDER BY p.year DESC, p.subject_name, p.subject;

-- name: LearnerClassStrand :one
-- Whether the strand belongs to the learner's own class.
SELECT EXISTS (SELECT 1 FROM curriculum_topic t JOIN account_setups s ON s.class_level_id = t.class_level_id
               WHERE t.id = sqlc.arg(topic_id) AND s.account_id = sqlc.arg(account_id))::boolean;

-- name: LegacyPapersForStrand :many
SELECT p.board, p.subject, p.year, p.title, p.exam, p.subject_name
FROM legacy_paper_strand_suggestions s
JOIN past_papers p ON p.id = s.past_paper_id AND p.published
JOIN national_exams e ON e.code = upper(p.board) AND e.system_code = 'LEGACY_844'
WHERE s.topic_id = $1
ORDER BY p.year DESC, p.subject_name, p.subject;
