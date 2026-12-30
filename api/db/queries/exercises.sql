-- Exercises (migration 00061, docs/curriculum-cbc.md phase 5d). Go owns every write and every mark.
--
-- Who sees what, as for activities: a learner sees published exercises of a class and subject of theirs that are
-- Maple's or one of their schools' (and an archived one they tried); a school's exercise belongs to its teaching
-- staff, a Maple exercise to Maple's platform admins.

-- name: InsertExercise :one
INSERT INTO exercises (title, instructions, curriculum_version_id, class_level_id, subject_id, topic_id, outcome_id, difficulty,
    origin, institution_id, status, created_by, published_at)
VALUES (sqlc.arg(title), sqlc.arg(instructions), sqlc.arg(curriculum_version_id), sqlc.arg(class_level_id), sqlc.arg(subject_id),
    sqlc.arg(topic_id), sqlc.narg(outcome_id), sqlc.arg(difficulty), sqlc.arg(origin), sqlc.narg(institution_id), sqlc.arg(status),
    sqlc.narg(created_by), CASE WHEN sqlc.arg(status)::text = 'published' THEN now() END)
RETURNING id;

-- name: UpdateExercise :exec
UPDATE exercises SET title = sqlc.arg(title), instructions = sqlc.arg(instructions), curriculum_version_id = sqlc.arg(curriculum_version_id),
    class_level_id = sqlc.arg(class_level_id), subject_id = sqlc.arg(subject_id), topic_id = sqlc.arg(topic_id),
    outcome_id = sqlc.narg(outcome_id), difficulty = sqlc.arg(difficulty), status = sqlc.arg(status), updated_at = now(),
    published_at = coalesce(published_at, CASE WHEN sqlc.arg(status)::text = 'published' THEN now() END)
WHERE id = sqlc.arg(id);

-- name: LockExercise :one
-- The exercise to change, with whose it is and whether anyone has tried it.
SELECT e.id, e.origin, e.institution_id, e.status,
       EXISTS (SELECT 1 FROM exercise_attempts a WHERE a.exercise_id = e.id)::bool AS tried
FROM exercises e WHERE e.id = $1 FOR UPDATE;

-- name: ArchiveExercise :exec
UPDATE exercises SET status = 'archived', updated_at = now() WHERE id = $1;

-- name: DeleteExerciseQuestions :exec
DELETE FROM exercise_questions WHERE exercise_id = $1;

-- name: InsertExerciseQuestion :exec
INSERT INTO exercise_questions (exercise_id, position, type, prompt, stimulus, options, answer, pairs, accepted, number, tolerance,
    unit, model_answer, explanation, marks, style, outcome_id)
VALUES (sqlc.arg(exercise_id), sqlc.arg(position), sqlc.arg(type), sqlc.arg(prompt), sqlc.arg(stimulus), sqlc.arg(options),
    sqlc.narg(answer), sqlc.arg(pairs), sqlc.arg(accepted), sqlc.narg(number), sqlc.arg(tolerance), sqlc.arg(unit),
    sqlc.arg(model_answer), sqlc.arg(explanation), sqlc.arg(marks), sqlc.arg(style),
    sqlc.narg(outcome_id));

-- name: ExerciseByID :one
SELECT e.id, e.title, e.instructions, e.class_level_id, cl.name::text AS class_name, e.subject_id, s.name::text AS subject_name,
       e.topic_id, t.name::text AS topic_name, e.outcome_id, coalesce(tc.description, '')::text AS outcome,
       e.difficulty, e.origin, e.institution_id, coalesce(i.name, '')::text AS school_name, e.status,
       coalesce(u.full_name, '')::text AS author_name, e.updated_at, e.published_at,
       EXISTS (SELECT 1 FROM exercise_attempts a WHERE a.exercise_id = e.id)::bool AS tried
FROM exercises e
JOIN curriculum_classlevel cl ON cl.id = e.class_level_id
JOIN curriculum_subject s ON s.id = e.subject_id
JOIN curriculum_topic t ON t.id = e.topic_id
LEFT JOIN curriculum_topiccompetency tc ON tc.id = e.outcome_id
LEFT JOIN institutions_institution i ON i.id = e.institution_id
LEFT JOIN accounts_user u ON u.id = e.created_by
WHERE e.id = $1;

-- name: ExerciseQuestions :many
SELECT * FROM exercise_questions WHERE exercise_id = $1 ORDER BY position;

-- name: StaffExercises :many
-- A school's exercises for its teaching staff, Maple's for platform admins, newest first, with how they are used:
-- tries, learners, the average of each learner's latest checked try, and how many learners' latest checked try
-- shows a gap (under half the marks).
WITH latest AS (
    SELECT DISTINCT ON (a.exercise_id, a.learner_id) a.exercise_id, a.score, a.max_score
    FROM exercise_attempts a WHERE a.checked
    ORDER BY a.exercise_id, a.learner_id, a.id DESC
)
SELECT e.id, e.title, e.status, e.origin, e.difficulty, cl.name::text AS class_name, s.name::text AS subject_name,
       t.name::text AS topic_name, coalesce(i.name, '')::text AS school_name, e.updated_at,
       (SELECT count(*) FROM exercise_questions q WHERE q.exercise_id = e.id)::bigint AS questions,
       (SELECT count(*) FROM exercise_attempts a WHERE a.exercise_id = e.id)::bigint AS attempts,
       (SELECT count(DISTINCT a.learner_id) FROM exercise_attempts a WHERE a.exercise_id = e.id)::bigint AS learners,
       coalesce((SELECT round(avg(l.score * 100.0 / l.max_score)) FROM latest l WHERE l.exercise_id = e.id), -1)::int AS average,
       (SELECT count(*) FROM latest l WHERE l.exercise_id = e.id AND l.score * 2 < l.max_score)::bigint AS gaps
FROM exercises e
JOIN curriculum_classlevel cl ON cl.id = e.class_level_id
JOIN curriculum_subject s ON s.id = e.subject_id
JOIN curriculum_topic t ON t.id = e.topic_id
LEFT JOIN institutions_institution i ON i.id = e.institution_id
WHERE (e.origin = 'school' AND e.institution_id = ANY(sqlc.arg(schools)::bigint[])
       AND (e.created_by = sqlc.arg(person)::bigint OR e.institution_id = ANY(sqlc.arg(leads)::bigint[])
            OR teaches_level_subject(sqlc.arg(person)::bigint, e.institution_id, e.class_level_id, e.subject_id, NULL)))
   OR (e.origin = 'maple' AND sqlc.arg(platform_admin)::bool)
ORDER BY e.updated_at DESC, e.id DESC
LIMIT 200;

-- name: LearnerExercises :many
-- A class and subject's exercises the learner may see (on one topic when topic is set), easiest first, with how
-- many times they tried each and their best checked score as a percentage (-1 until a try is checked).
SELECT e.id, e.title, e.topic_id, t.name::text AS topic_name, coalesce(tc.description, '')::text AS outcome, e.difficulty,
       e.origin, e.status,
       (SELECT count(*) FROM exercise_questions q WHERE q.exercise_id = e.id)::bigint AS questions,
       (SELECT count(*) FROM exercise_attempts a WHERE a.exercise_id = e.id AND a.learner_id = sqlc.arg(learner_id))::bigint AS attempts,
       coalesce((SELECT max(round(a.score * 100.0 / a.max_score)) FROM exercise_attempts a
                 WHERE a.exercise_id = e.id AND a.learner_id = sqlc.arg(learner_id) AND a.checked), -1)::int AS best
FROM exercises e
JOIN curriculum_topic t ON t.id = e.topic_id
LEFT JOIN curriculum_topiccompetency tc ON tc.id = e.outcome_id
WHERE e.class_level_id = sqlc.arg(class_level_id) AND e.subject_id = sqlc.arg(subject_id)
  AND (sqlc.narg(topic_id)::bigint IS NULL OR e.topic_id = sqlc.narg(topic_id))
  AND (e.status = 'published' OR (e.status = 'archived' AND EXISTS (
      SELECT 1 FROM exercise_attempts a WHERE a.exercise_id = e.id AND a.learner_id = sqlc.arg(learner_id))))
  AND (e.origin = 'maple' OR e.institution_id = ANY(sqlc.arg(schools)::bigint[]))
ORDER BY t."order", t.id, array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty), e.id;

-- name: LearnerMayOpenExercise :one
SELECT EXISTS (
    SELECT 1 FROM exercises e
    WHERE e.id = sqlc.arg(id) AND e.class_level_id = sqlc.arg(class_level_id) AND e.subject_id = sqlc.arg(subject_id)
      AND (e.status = 'published' OR (e.status = 'archived' AND EXISTS (
          SELECT 1 FROM exercise_attempts a WHERE a.exercise_id = e.id AND a.learner_id = sqlc.arg(learner_id))))
      AND (e.origin = 'maple' OR e.institution_id = ANY(sqlc.arg(schools)::bigint[]))
)::bool;

-- name: InsertExerciseAttempt :one
INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked, ask_question, ask_kind, diagnostic)
VALUES (sqlc.arg(exercise_id), sqlc.arg(learner_id), sqlc.arg(answers), sqlc.arg(results), sqlc.arg(score), sqlc.arg(max_score), sqlc.arg(checked),
    sqlc.narg(ask_question), sqlc.arg(ask_kind), sqlc.arg(diagnostic))
RETURNING id;

-- name: SaveExerciseAttemptOutcome :exec
-- The try's marks on one outcome, worked out again when the learner checks their written answers.
INSERT INTO exercise_attempt_outcomes (attempt_id, outcome_id, marks, max_marks)
VALUES (sqlc.arg(attempt_id), sqlc.arg(outcome_id), sqlc.arg(marks), sqlc.arg(max_marks))
ON CONFLICT (attempt_id, outcome_id) DO UPDATE SET marks = excluded.marks, max_marks = excluded.max_marks;

-- name: LatestExerciseAttempt :one
SELECT * FROM exercise_attempts WHERE exercise_id = sqlc.arg(exercise_id) AND learner_id = sqlc.arg(learner_id)
ORDER BY id DESC LIMIT 1;

-- name: LockLatestExerciseAttempt :one
SELECT * FROM exercise_attempts WHERE exercise_id = sqlc.arg(exercise_id) AND learner_id = sqlc.arg(learner_id)
ORDER BY id DESC LIMIT 1 FOR UPDATE;

-- name: ExerciseAttemptStats :one
-- How many times the learner tried, and their best checked score (-1 until a try is checked).
SELECT count(*)::bigint AS attempts, coalesce(max(round(score * 100.0 / max_score)) FILTER (WHERE checked), -1)::int AS best
FROM exercise_attempts WHERE exercise_id = sqlc.arg(exercise_id) AND learner_id = sqlc.arg(learner_id);

-- name: SaveExerciseSelfChecks :exec
UPDATE exercise_attempts SET self_checks = sqlc.arg(self_checks), score = sqlc.arg(score), checked = sqlc.arg(checked)
WHERE id = sqlc.arg(id);

-- name: SaveExerciseThought :exec
UPDATE exercise_attempts SET thought = sqlc.arg(thought) WHERE id = sqlc.arg(id);

-- name: MayManageSchoolExercise :one
-- Whether a school's exercise is this person's to open and change: they wrote it, teach its class, or lead the school.
SELECT EXISTS (
    SELECT 1 FROM exercises e
    WHERE e.id = sqlc.arg(id) AND e.origin = 'school' AND e.institution_id = ANY(sqlc.arg(schools)::bigint[])
      AND (e.created_by = sqlc.arg(person)::bigint OR e.institution_id = ANY(sqlc.arg(leads)::bigint[])
           OR teaches_level_subject(sqlc.arg(person)::bigint, e.institution_id, e.class_level_id, e.subject_id, NULL)))::bool;
