-- Queries for the Teacher Rapid Speed-Grader (/teach/grading).
-- Works for both independent teachers (created_by_id = teacher) and school teachers.

-- name: ListTeacherGradingAssignments :many
SELECT
    a.id,
    a.title,
    a.instructions,
    a.max_score::float8 AS max_score,
    a.due_at,
    a.created_at,
    (SELECT COUNT(*)::int FROM assessments_submission s WHERE s.assessment_id = a.id) AS total_submissions,
    (SELECT COUNT(*)::int
     FROM assessments_submission s
     JOIN grading_graderecord g ON g.submission_id = s.id
     WHERE s.assessment_id = a.id) AS graded_count
FROM assessments_assessment a
WHERE a.created_by_id = $1
  -- Workspace (internal/teacherscope): 0 = all, -1 = personal (no school term, group or class),
  -- otherwise work set in that school's term, for that school's group or for one of its classes.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (sqlc.arg(workspace_school)::bigint = -1 AND a.term_id IS NULL AND a.target_group_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                           WHERE wa.assessment_id = a.id AND wc.institution_id IS NOT NULL))
       OR EXISTS (SELECT 1 FROM scheduling_academicterm wt
                  WHERE wt.id = a.term_id AND wt.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessments_assignmenttargetgroup wg
                  WHERE wg.id = a.target_group_id AND wg.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                  WHERE wa.assessment_id = a.id AND wc.institution_id = sqlc.arg(workspace_school)::bigint))
ORDER BY
    (SELECT COUNT(*) FROM assessments_submission s WHERE s.assessment_id = a.id AND s.status NOT IN ('graded', 'returned')) DESC,
    a.created_at DESC,
    a.id ASC
LIMIT 40;

-- name: GetTeacherGradingAssignmentByID :one
SELECT
    a.id,
    a.title,
    a.instructions,
    a.max_score::float8 AS max_score,
    a.due_at,
    a.created_at
FROM assessments_assessment a
WHERE a.id = $1 AND a.created_by_id = $2
  -- Workspace (internal/teacherscope): 0 = all, -1 = personal (no school term, group or class),
  -- otherwise work set in that school's term, for that school's group or for one of its classes.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (sqlc.arg(workspace_school)::bigint = -1 AND a.term_id IS NULL AND a.target_group_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                           WHERE wa.assessment_id = a.id AND wc.institution_id IS NOT NULL))
       OR EXISTS (SELECT 1 FROM scheduling_academicterm wt
                  WHERE wt.id = a.term_id AND wt.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessments_assignmenttargetgroup wg
                  WHERE wg.id = a.target_group_id AND wg.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                  WHERE wa.assessment_id = a.id AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: ListAssignmentSubmissionsForGrading :many
SELECT
    s.id,
    s.assessment_id,
    s.student_id,
    u.full_name AS student_name,
    u.email AS student_email,
    s.status,
    s.submitted_at,
    s.answers_data,
    COALESCE(s.total_score, -1)::float8 AS total_score,
    g.id AS grade_id,
    COALESCE(g.score, 0)::float8 AS grade_score,
    COALESCE(g.teacher_feedback, '')::text AS teacher_feedback,
    g.graded_at,
    COALESCE(g.rubric_scores, '{}'::jsonb) AS rubric_scores,
    COALESCE(g.quick_comments, '[]'::jsonb) AS quick_comments,
    -- A suggestion is the server's own record, never a field of the hand-in; -1 where there is none.
    COALESCE(ms.suggested_score, -1)::int AS suggested_score,
    COALESCE(g.version, 0)::int AS version,
    COALESCE(g.rubric_levels, '{}'::jsonb) AS rubric_levels
FROM assessments_submission s
JOIN accounts_user u ON u.id = s.student_id
LEFT JOIN grading_graderecord g ON g.submission_id = s.id
LEFT JOIN marking_suggestions ms ON ms.submission_id = s.id
WHERE s.assessment_id = $1
-- Papers to mark first, each group in the order the papers reached Maple.
ORDER BY
    CASE WHEN g.id IS NULL THEN 0 ELSE 1 END ASC,
    s.id ASC;

-- name: GetSubmissionForTeacherGrading :one
SELECT
    s.id,
    s.assessment_id,
    a.max_score::float8 AS max_score,
    a.created_by_id
FROM assessments_submission s
JOIN assessments_assessment a ON a.id = s.assessment_id
WHERE s.id = $1 AND a.created_by_id = $2
  -- Workspace (internal/teacherscope): 0 = all, -1 = personal (no school term, group or class),
  -- otherwise work set in that school's term, for that school's group or for one of its classes.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (sqlc.arg(workspace_school)::bigint = -1 AND a.term_id IS NULL AND a.target_group_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                           WHERE wa.assessment_id = a.id AND wc.institution_id IS NOT NULL))
       OR EXISTS (SELECT 1 FROM scheduling_academicterm wt
                  WHERE wt.id = a.term_id AND wt.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessments_assignmenttargetgroup wg
                  WHERE wg.id = a.target_group_id AND wg.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                  WHERE wa.assessment_id = a.id AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: UpsertTeacherGradeRecord :one
-- The mark it replaces is kept in mark_history by the database.
INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores, quick_comments, marked_by_id, change_reason, rubric_levels)
VALUES ($1, $2, $3, now(), $4, $5, $6, $7, $8)
ON CONFLICT (submission_id) DO UPDATE
SET score = EXCLUDED.score,
    marked_by_id = EXCLUDED.marked_by_id,
    change_reason = EXCLUDED.change_reason,
    rubric_levels = EXCLUDED.rubric_levels,
    teacher_feedback = EXCLUDED.teacher_feedback,
    graded_at = now(),
    rubric_scores = EXCLUDED.rubric_scores,
    quick_comments = EXCLUDED.quick_comments
RETURNING id, submission_id, score::float8 AS score, COALESCE(teacher_feedback, '')::text AS teacher_feedback, graded_at, rubric_scores, quick_comments, version;

-- name: MarkTeacherSubmissionGraded :exec
UPDATE assessments_submission
SET status = 'graded',
    total_score = $2
WHERE id = $1;
