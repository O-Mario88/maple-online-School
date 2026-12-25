-- Progress for parents and next steps for teachers (internal/subjects, docs/curriculum-cbc.md phase 7d; specification
-- §32, §53, §88). Read-only: a parent's report reuses the learner's own progress (progress.sql), worked out for each of
-- their approved children; a teacher's class view reads the same records for the class's learners at once. Who may
-- read which class is insights.ManagedClass's rule (the class teacher, or the school's leaders).

-- name: SupportClass :one
-- A class with its level and, when the school set one, its curriculum subject.
SELECT c.id, c.title::text AS title, c.class_level_id, cl.name::text AS level_name, c.institution_id,
       isub.subject_id AS subject_id, COALESCE(s.name, '')::text AS subject_name
FROM classes_class c
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject s ON s.id = isub.subject_id
WHERE c.id = sqlc.arg(id);

-- name: SupportLearners :many
-- The class's active learners, by name.
SELECT u.id, u.full_name::text AS full_name
FROM classes_classenrollment e
JOIN accounts_user u ON u.id = e.student_id
WHERE e.enrolled_class_id = sqlc.arg(class_id) AND e.status = 'active' AND u.is_active
ORDER BY u.full_name, u.id;

-- name: SupportOutcomes :many
-- The level's learning outcomes on the version, with their topic and subject: the class's subject only when it has
-- one, else every subject of the level.
SELECT tc.id, tc.topic_id, tp.name::text AS topic_name, tp.subject_id, s.name::text AS subject_name,
       COALESCE(tc.code, '')::text AS code, tc.description::text AS description
FROM curriculum_topiccompetency tc
JOIN curriculum_topic tp ON tp.id = tc.topic_id
JOIN curriculum_subject s ON s.id = tp.subject_id
WHERE tp.class_level_id = sqlc.arg(class_level_id) AND tc.curriculum_version_id = sqlc.arg(version_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR tp.subject_id = sqlc.narg(subject_id))
ORDER BY s.name, tp."order", tp.id, tc.id;

-- name: SupportEvidence :many
-- The level a teacher last assessed each learner at on each outcome.
SELECT DISTINCT ON (ev.learner_id, ev.competency_id) ev.learner_id, ev.competency_id, ev.level
FROM competency_evidence ev
WHERE ev.learner_id = ANY(sqlc.arg(learner_ids)::bigint[]) AND ev.competency_id = ANY(sqlc.arg(outcome_ids)::bigint[])
  AND ev.superseded_at IS NULL
ORDER BY ev.learner_id, ev.competency_id, ev.recorded_at DESC, ev.id DESC;

-- name: SupportExercises :many
-- The published exercises on the level (and the class's subject) the school's learners may see: Maple's and the
-- school's own, foundation first.
SELECT e.id, e.title, e.subject_id, e.topic_id, e.outcome_id
FROM exercises e
WHERE e.class_level_id = sqlc.arg(class_level_id) AND e.status = 'published'
  AND (sqlc.narg(subject_id)::bigint IS NULL OR e.subject_id = sqlc.narg(subject_id))
  AND (e.origin = 'maple' OR e.institution_id = sqlc.arg(school_id))
ORDER BY e.topic_id, array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty), e.id;

-- name: SupportExerciseTries :many
-- Each learner's tries at the exercises: how many, and their best checked try as a percentage (-1 until one is
-- checked), as the learner's own progress reads it.
SELECT x.exercise_id, x.learner_id, count(*)::int AS attempts,
       COALESCE(max(round(x.score * 100.0 / NULLIF(x.max_score, 0))) FILTER (WHERE x.checked), -1)::int AS best
FROM exercise_attempts x
WHERE x.exercise_id = ANY(sqlc.arg(exercise_ids)::bigint[]) AND x.learner_id = ANY(sqlc.arg(learner_ids)::bigint[])
GROUP BY x.exercise_id, x.learner_id;

-- name: SupportActivities :many
-- The published Activities of Integration, projects and practicals on the level (and the class's subject) the
-- school's learners may do, with their topics and whether the school set it (else it is Maple's), earliest due first.
SELECT a.id, a.kind, a.title, a.subject_id, a.due_at, (a.origin <> 'maple')::boolean AS own,
       COALESCE((SELECT array_agg(t.topic_id ORDER BY t.topic_id) FROM learning_activity_topics t WHERE t.activity_id = a.id), '{}')::bigint[] AS topic_ids
FROM learning_activities a
WHERE a.class_level_id = sqlc.arg(class_level_id) AND a.status = 'published' AND a.kind IN ('integration', 'project', 'practical')
  AND NOT a.follow_up_only AND (a.opens_at IS NULL OR a.opens_at <= now())
  AND (sqlc.narg(subject_id)::bigint IS NULL OR a.subject_id = sqlc.narg(subject_id))
  AND (a.origin = 'maple' OR a.institution_id = sqlc.arg(school_id))
ORDER BY a.due_at NULLS LAST, a.id;

-- name: SupportNotGiven :many
-- The learners each activity was not given to, for work given to a class, to squads or to chosen learners, so that
-- nobody is counted as missing work they were never set.
SELECT a.id AS activity_id, l.learner_id::bigint AS learner_id
FROM learning_activities a
CROSS JOIN unnest(sqlc.arg(learner_ids)::bigint[]) AS l(learner_id)
WHERE a.id = ANY(sqlc.arg(activity_ids)::bigint[]) AND a.audience <> 'level' AND NOT learning_activity_given(a.id, l.learner_id);

-- name: SupportAttempts :many
-- Where each learner stands on the activities: their own attempt (its status, and whether they handed it in), and for
-- a project their team's final report, as handed_in.
SELECT at.activity_id, at.learner_id, at.status::text AS status, (at.submitted_at IS NOT NULL)::boolean AS handed_in
FROM activity_attempts at
WHERE at.activity_id = ANY(sqlc.arg(activity_ids)::bigint[]) AND at.learner_id = ANY(sqlc.arg(learner_ids)::bigint[])
UNION ALL
SELECT t.activity_id, m.learner_id, 'team'::text, (t.final_submitted_at IS NOT NULL)::boolean
FROM project_team_members m
JOIN project_teams t ON t.id = m.team_id
WHERE t.activity_id = ANY(sqlc.arg(activity_ids)::bigint[]) AND m.learner_id = ANY(sqlc.arg(learner_ids)::bigint[]);
