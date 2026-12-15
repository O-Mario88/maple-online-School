-- Queries for the Teacher Mastery Heatmap & 1-Click Intervention Centre (/teach/learners).

-- name: ListTeacherCohorts :many
SELECT
    c.id,
    c.teacher_id,
    c.class_id,
    c.title,
    c.term,
    c.color_key,
    (SELECT COUNT(*)::int FROM teacher_cohort_students s WHERE s.cohort_id = c.id) AS student_count
FROM teacher_cohorts c
WHERE c.teacher_id = $1
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only cohorts linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (c.class_id IS NULL AND c.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (c.class_id IS NULL AND NOT c.personal AND sqlc.arg(show_unsorted)::boolean)
       OR EXISTS (SELECT 1 FROM classes_class wc
                  WHERE wc.id = c.class_id AND wc.teacher_id = c.teacher_id
                    AND wc.institution_id = sqlc.arg(workspace_school)::bigint))
ORDER BY c.created_at ASC, c.id ASC;

-- name: GetTeacherCohortByID :one
SELECT id, teacher_id, class_id, title, term, color_key
FROM teacher_cohorts
WHERE teacher_cohorts.id = $1 AND teacher_cohorts.teacher_id = $2
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only cohorts linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (teacher_cohorts.class_id IS NULL AND teacher_cohorts.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (teacher_cohorts.class_id IS NULL AND NOT teacher_cohorts.personal AND sqlc.arg(show_unsorted)::boolean)
       OR EXISTS (SELECT 1 FROM classes_class wc
                  WHERE wc.id = teacher_cohorts.class_id AND wc.teacher_id = teacher_cohorts.teacher_id
                    AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: CreateTeacherCohort :one
INSERT INTO teacher_cohorts (teacher_id, class_id, title, term, color_key, personal)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, teacher_id, class_id, title, term, color_key;

-- name: MoveTeacherCohort :exec
-- Moves the cohort into one of the teacher's school classes, or into their personal teaching (no class).
UPDATE teacher_cohorts SET class_id = $3, personal = $4 WHERE id = $1 AND teacher_id = $2;

-- name: CreateTeacherCohortCompetency :one
INSERT INTO teacher_cohort_competencies (cohort_id, slug, label, position)
VALUES ($1, $2, $3, $4)
RETURNING id, cohort_id, slug, label, position;

-- name: ListCohortCompetencies :many
SELECT id, cohort_id, slug, label, position
FROM teacher_cohort_competencies
WHERE cohort_id = $1
ORDER BY position ASC, id ASC;

-- name: ListCohortStudents :many
SELECT
    s.student_id,
    u.email,
    u.full_name,
    s.avatar_key,
    s.enrolled_at
FROM teacher_cohort_students s
JOIN accounts_user u ON u.id = s.student_id
WHERE s.cohort_id = $1
ORDER BY s.enrolled_at ASC, s.student_id ASC;

-- name: CohortHasStudent :one
SELECT EXISTS (
    SELECT 1 FROM teacher_cohort_students
    WHERE cohort_id = $1 AND student_id = $2
) AS enrolled;

-- name: ListCohortMasteryScores :many
SELECT student_id, competency_id, score
FROM teacher_cohort_mastery
WHERE cohort_id = $1;

-- name: UpsertCohortMasteryScore :one
INSERT INTO teacher_cohort_mastery (cohort_id, student_id, competency_id, score, updated_at)
VALUES ($1, $2, $3, $4, now())
ON CONFLICT (cohort_id, student_id, competency_id) DO UPDATE
SET score = EXCLUDED.score,
    updated_at = now()
RETURNING cohort_id, student_id, competency_id, score;

-- name: ListCohortInterventions :many
SELECT
    i.id,
    i.cohort_id,
    i.student_id,
    u.email AS student_email,
    u.full_name AS student_name,
    i.kind,
    i.summary,
    i.competency_label,
    i.group_name,
    i.include_video,
    i.include_questions,
    i.auto_assign,
    i.created_at
FROM teacher_learner_interventions i
JOIN accounts_user u ON u.id = i.student_id
WHERE i.cohort_id = $1 AND i.teacher_id = $2
ORDER BY i.created_at DESC, i.id DESC
LIMIT 120;

-- name: CreateTeacherLearnerIntervention :one
INSERT INTO teacher_learner_interventions (
    teacher_id,
    cohort_id,
    student_id,
    kind,
    summary,
    competency_label,
    group_name,
    include_video,
    include_questions,
    auto_assign
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
RETURNING id, cohort_id, student_id, kind, summary, competency_label, group_name, include_video, include_questions, auto_assign, created_at;
