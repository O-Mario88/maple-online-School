-- Queries for the Teacher Mastery Heatmap & 1-Click Intervention Centre (/teach/learners).

-- name: KeepClassCohorts :exec
-- Gives each subject class the teacher teaches in this workspace its place on the heatmap, unless they already have a
-- cohort on it.
INSERT INTO teacher_cohorts (teacher_id, class_id, title, term, of_class)
SELECT c.teacher_id, c.id, c.title, '', true
FROM classes_class c
WHERE c.teacher_id = sqlc.arg(teacher_id) AND c.institution_subject_id IS NOT NULL AND NOT c.is_stream
  AND (sqlc.arg(workspace_school)::bigint = 0 OR c.institution_id = sqlc.arg(workspace_school)::bigint)
  AND NOT EXISTS (SELECT 1 FROM teacher_cohorts o WHERE o.teacher_id = c.teacher_id AND o.class_id = c.id)
ORDER BY c.class_level_id, c.title, c.id
ON CONFLICT DO NOTHING;

-- name: ListTeacherCohorts :many
-- The cohort Maple keeps for a class goes by the class's own title and its school's current term.
SELECT
    c.id,
    c.teacher_id,
    c.class_id,
    (CASE WHEN c.of_class THEN s.class_title ELSE c.title END)::text AS title,
    (CASE WHEN c.of_class OR c.term = '' THEN COALESCE(t.name, '') ELSE c.term END)::text AS term,
    c.color_key,
    COALESCE(s.recorded, false)::boolean AS recorded,
    (SELECT COUNT(*)::int FROM teacher_cohort_learners l WHERE l.cohort_id = c.id) AS student_count
FROM teacher_cohorts c
LEFT JOIN teacher_cohort_sources s ON s.cohort_id = c.id
LEFT JOIN LATERAL (SELECT a.name FROM scheduling_academicterm a
                   WHERE a.institution_id = s.institution_id AND a.is_active ORDER BY a.start_date DESC LIMIT 1) t ON true
WHERE c.teacher_id = $1
  -- A class given to another teacher takes its heatmap with it.
  AND ((c.class_id IS NULL AND NOT c.of_class) OR s.cohort_id IS NOT NULL)
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only cohorts linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (c.class_id IS NULL AND c.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (c.class_id IS NULL AND NOT c.personal AND sqlc.arg(show_unsorted)::boolean)
       OR s.institution_id = sqlc.arg(workspace_school)::bigint)
ORDER BY c.created_at ASC, c.id ASC;

-- name: GetTeacherCohortByID :one
SELECT c.id, c.teacher_id, c.class_id, c.title, c.term, c.color_key, c.of_class, COALESCE(s.recorded, false)::boolean AS recorded
FROM teacher_cohorts c
LEFT JOIN teacher_cohort_sources s ON s.cohort_id = c.id
WHERE c.id = $1 AND c.teacher_id = $2
  AND ((c.class_id IS NULL AND NOT c.of_class) OR s.cohort_id IS NOT NULL)
  -- Workspace (internal/teacherscope): 0 = every workspace, -1 = personal; unsorted items (no class, not
  -- personal) show where show_unsorted says (Workspace.ShowsUnsorted);
  -- otherwise only cohorts linked to this teacher's class at that school.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (c.class_id IS NULL AND c.personal AND sqlc.arg(workspace_school)::bigint = -1)
       OR (c.class_id IS NULL AND NOT c.personal AND sqlc.arg(show_unsorted)::boolean)
       OR s.institution_id = sqlc.arg(workspace_school)::bigint);

-- name: ListTeacherClassChoices :many
-- The classes of this workspace a teacher may put a cohort on, or with the streams a class space, with their school's
-- current term.
SELECT c.id, c.title::text AS title, v.name::text AS grade_level, COALESCE(s.name, '')::text AS subject, i.name::text AS school,
       COALESCE(t.name, '')::text AS term, t.start_date AS term_starts, t.end_date AS term_ends
FROM classes_class c
JOIN institutions_institution i ON i.id = c.institution_id
JOIN curriculum_classlevel v ON v.id = c.class_level_id
LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
LEFT JOIN curriculum_subject s ON s.id = o.subject_id
LEFT JOIN LATERAL (SELECT a.name, a.start_date, a.end_date FROM scheduling_academicterm a
                   WHERE a.institution_id = i.id AND a.is_active ORDER BY a.start_date DESC LIMIT 1) t ON true
WHERE c.teacher_id = sqlc.arg(teacher_id) AND (sqlc.arg(with_streams)::boolean OR NOT c.is_stream)
  AND (sqlc.arg(workspace_school)::bigint = 0 OR c.institution_id = sqlc.arg(workspace_school)::bigint)
ORDER BY v.internal_canonical_grade, c.title, c.id;

-- name: NameClassCohort :one
-- Gives the cohort Maple keeps for a class the teacher's own name, term and colour.
UPDATE teacher_cohorts SET title = $3, term = $4, color_key = $5, of_class = false
WHERE teacher_id = $1 AND class_id = $2 AND of_class
RETURNING id, teacher_id, class_id, title, term, color_key;

-- name: CohortTopics :many
-- The topics of a class's subject at its level, in the curriculum's order: the columns of its heatmap.
SELECT t.id, t.name
FROM teacher_cohort_sources s
JOIN curriculum_topic t ON t.subject_id = s.subject_id AND t.class_level_id = s.class_level_id
WHERE s.cohort_id = $1 AND s.recorded
ORDER BY t."order", t.id;

-- name: CohortStandings :many
-- What each learner's Skill Tree draws for each of the class's topics: its score, or while that is nothing what its
-- marked work was given so far (mastery's skillState.shown). A topic with nothing marked has no row.
SELECT l.student_id, t.id AS topic_id,
       (CASE WHEN m.score_so_far IS NOT NULL AND COALESCE(m.weighted_mastery_score, 0) = 0 THEN m.score_so_far
             ELSE m.weighted_mastery_score END)::float8 AS percent,
       (m.score_so_far IS NOT NULL AND COALESCE(m.weighted_mastery_score, 0) = 0)::boolean AS so_far
FROM teacher_cohort_sources s
JOIN teacher_cohort_learners l ON l.cohort_id = s.cohort_id
JOIN curriculum_topic t ON t.subject_id = s.subject_id AND t.class_level_id = s.class_level_id
JOIN learner_skill_mastery m ON m.learner_id = l.student_id AND m.skill_code = 'skill-subject-' || t.subject_id || '-t' || t.id
WHERE s.cohort_id = $1 AND s.recorded
  AND (m.score_so_far IS NOT NULL
       OR (m.weighted_mastery_score IS NOT NULL AND m.status NOT IN ('not_yet_assessed', 'not_started')));

-- name: CohortGaps :many
-- The open gaps the learners' own pages name in the class's topics.
SELECT g.learner_id, t.id AS topic_id, t.name AS topic, g.category, g.severity, g.summary
FROM teacher_cohort_sources s
JOIN teacher_cohort_learners l ON l.cohort_id = s.cohort_id
JOIN curriculum_topic t ON t.subject_id = s.subject_id AND t.class_level_id = s.class_level_id
JOIN learner_learning_gaps g ON g.learner_id = l.student_id AND g.skill_code = 'skill-subject-' || t.subject_id || '-t' || t.id AND g.resolved_at IS NULL
WHERE s.cohort_id = $1 AND s.recorded
ORDER BY g.learner_id, t."order", t.id, g.id;

-- name: CohortMissedOutcomes :many
-- The learning outcomes of the class's topics a learner was last assessed on without demonstrating them, with the work.
SELECT m.learner_id, m.topic_id, m.topic, m.outcome, m.level, m.work, m.worked_at::timestamptz AS worked_at
FROM (SELECT DISTINCT ON (e.learner_id, e.competency_id) e.learner_id, t.id AS topic_id, t.name AS topic, t."order" AS position,
             o.id AS outcome_id, o.description AS outcome, e.level, e.title AS work, e.worked_at
      FROM teacher_cohort_sources s
      JOIN teacher_cohort_learners l ON l.cohort_id = s.cohort_id
      JOIN curriculum_topic t ON t.subject_id = s.subject_id AND t.class_level_id = s.class_level_id
      JOIN curriculum_topiccompetency o ON o.topic_id = t.id
      JOIN competency_evidence_work e ON e.learner_id = l.student_id AND e.competency_id = o.id AND e.superseded_at IS NULL
      WHERE s.cohort_id = $1 AND s.recorded
      ORDER BY e.learner_id, e.competency_id, e.recorded_at DESC, e.id DESC) m
WHERE m.level <> 'demonstrating'
ORDER BY m.learner_id, m.position, m.topic_id, m.outcome_id;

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
-- In the order they were put in the cohort, else by name.
SELECT
    l.student_id,
    u.email,
    u.full_name,
    COALESCE(s.avatar_key, '')::text AS avatar_key
FROM teacher_cohort_learners l
JOIN accounts_user u ON u.id = l.student_id
LEFT JOIN teacher_cohort_students s ON s.cohort_id = l.cohort_id AND s.student_id = l.student_id
WHERE l.cohort_id = $1
ORDER BY s.enrolled_at ASC NULLS LAST, u.full_name, l.student_id;

-- name: CohortHasStudent :one
SELECT EXISTS (
    SELECT 1 FROM teacher_cohort_learners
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
