-- A teacher's follow-up plan for a piece of assessed work (migration 00382). The study is study recommendations and
-- the unseen task an activity follow-up; the plan groups them.

-- name: FollowUpPlans :many
-- A piece of work's plans: the one that stands first, then cancelled and finished ones, newest first.
SELECT * FROM activity_follow_up_plans WHERE source_attempt_id = $1 ORDER BY (status IN ('cancelled', 'finished')), id DESC;

-- name: LockLivePlan :one
SELECT * FROM activity_follow_up_plans WHERE source_attempt_id = $1 AND status IN ('draft', 'scheduled') FOR UPDATE;

-- name: LockPlan :one
SELECT * FROM activity_follow_up_plans WHERE id = $1 FOR UPDATE;

-- name: AddPlan :one
INSERT INTO activity_follow_up_plans (source_attempt_id, learner_id, created_by) VALUES ($1, $2, sqlc.narg(created_by)) RETURNING id;

-- name: WritePlan :exec
UPDATE activity_follow_up_plans SET subtopic = sqlc.arg(subtopic), difficulty = sqlc.arg(difficulty), intervention = sqlc.arg(intervention),
       kinds = sqlc.arg(kinds), priority = sqlc.arg(priority), compulsory = sqlc.arg(compulsory), resources = sqlc.arg(resources),
       starts_on = sqlc.narg(starts_on), due_on = sqlc.narg(due_on), reassess_on = sqlc.narg(reassess_on),
       retention_on = sqlc.narg(retention_on), success_criteria = sqlc.arg(success_criteria),
       learner_message = sqlc.arg(learner_message), parent_guidance = sqlc.arg(parent_guidance), notices = sqlc.arg(notices),
       updated_at = now()
WHERE id = sqlc.arg(id);

-- name: SchedulePlan :exec
UPDATE activity_follow_up_plans SET status = 'scheduled', scheduled_at = now(), updated_at = now() WHERE id = $1;

-- name: CancelPlan :exec
UPDATE activity_follow_up_plans SET status = 'cancelled', cancelled_at = now(), cancelled_by = sqlc.narg(cancelled_by),
       cancel_reason = sqlc.arg(reason), updated_at = now()
WHERE id = sqlc.arg(id);

-- name: FinishPlan :exec
-- A scheduled plan with nothing left to be done, kept as it was when the next plan takes its place.
UPDATE activity_follow_up_plans SET status = 'finished', updated_at = now() WHERE id = $1 AND status = 'scheduled';

-- name: MovePlanRetention :exec
-- Moved to a later day, the teacher is told again when it comes.
UPDATE activity_follow_up_plans SET retention_on = sqlc.narg(retention_on), retention_told_at = NULL, updated_at = now() WHERE id = sqlc.arg(id);

-- name: PlanStudy :many
-- The study a plan set: each recommendation with how far its learner has got. What the learner's own records show
-- counts as theirs to say: a library item finished and opened since the plan was set, or an exercise handed in since,
-- is attempted; an item only opened is started. target is what opens it for the learner, a squad only while they are
-- in it. The unseen task's result (reassessed, retained) says whether the gap closed, not whether this was studied, so
-- the study then stands where its learner had left it.
SELECT r.id, r.status, r.resource_kind, coalesce(r.content_item_id::text, '')::text AS content_item, r.resource_ref,
       r.resource_title, r.effort_minutes, r.due_on,
       (CASE WHEN (rr.state IN ('assigned', 'started', 'blocked') OR rr.state IN ('reassessed', 'retained') AND rr.own_state IN ('assigned', 'started', 'blocked'))
                  AND (g.is_completed
                       OR EXISTS (SELECT 1 FROM exercise_attempts x
                                  WHERE r.resource_ref = 'exercise:' || x.exercise_id AND x.learner_id = rr.learner_id AND x.submitted_at >= r.created_at))
                 THEN 'attempted'
             WHEN rr.state = 'assigned' AND g.id IS NOT NULL THEN 'started'
             WHEN rr.state IN ('reassessed', 'retained') THEN rr.own_state
             ELSE coalesce(rr.state, 'removed') END)::text AS state,
       coalesce(r.content_item_id::text,
                CASE WHEN r.resource_ref LIKE 'exercise:%' THEN split_part(r.resource_ref, ':', 2) END,
                (SELECT s.slug FROM study_squads s JOIN study_squad_standing_members m ON m.squad_id = s.id
                 WHERE r.resource_ref = 'squad:' || s.id AND m.user_id = sqlc.arg(learner_id)), '')::text AS target,
       (r.due_on IS NOT NULL AND r.due_on < (now() AT TIME ZONE 'Africa/Kampala')::date)::bool AS past_due,
       coalesce(i.content_type, '')::text AS content_type
FROM study_recommendations r
LEFT JOIN resources_contentitem i ON i.id = r.content_item_id
LEFT JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.learner_id = sqlc.arg(learner_id)
LEFT JOIN resources_contentengagement g ON g.content_item_id = r.content_item_id AND g.student_id = rr.learner_id AND g.last_accessed >= r.created_at
WHERE r.follow_up_plan_id = sqlc.arg(plan_id)
ORDER BY r.id;

-- name: PlanFollowUps :many
-- The unseen tasks a plan scheduled, for its reassessment and its retention day, with the learner's work on each once
-- started.
SELECT f.id, f.activity_id, f.purpose, f.status, f.opens_at, f.due_at, ta.title, ta.minutes,
       coalesce(w.id, 0)::bigint AS work_id, coalesce(w.status, '')::text AS work_status,
       (now() >= f.opens_at)::bool AS opened, (now() > f.due_at)::bool AS past_due
FROM activity_follow_ups f
JOIN learning_activities ta ON ta.id = f.activity_id
LEFT JOIN activity_attempts w ON w.activity_id = f.activity_id AND w.learner_id = f.learner_id
WHERE f.plan_id = $1
ORDER BY f.id;

-- name: EndEarlierRetention :exec
-- A new plan names a day of its own for the second check, so the one an earlier, finished plan left waiting is called
-- off, unless the learner has begun it.
UPDATE activity_follow_ups f SET status = 'cancelled', cancelled_at = now(), cancelled_by = sqlc.narg(cancelled_by),
       cancel_reason = 'A newer follow-up plan has its own day for this check.'
WHERE f.source_attempt_id = sqlc.arg(source_attempt_id) AND f.purpose = 'retention' AND f.status = 'scheduled' AND f.plan_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM activity_attempts w WHERE w.activity_id = f.activity_id AND w.learner_id = f.learner_id);

-- name: LearnerFollowUpDays :many
-- The days of a learner's follow-up plans between two dates, where the teacher put them on the learner's calendar: study
-- still to be done, by its deadline, the unseen tasks on the day they open, and a second check with no task yet. A task
-- has no title before it opens.
SELECT d.on_day::date AS on_day, d.kind::text AS kind, d.title::text AS title, s.name AS subject, a.id AS activity_id, a.kind AS activity_kind,
       (cardinality(a.tasks) > 0)::boolean AS has_tasks,
       COALESCE(learner_subject_key(p.learner_id, a.class_level_id, a.subject_id), 'subject-' || a.subject_id)::text AS subject_key
FROM activity_follow_up_plans p
JOIN activity_attempts at ON at.id = p.source_attempt_id
JOIN learning_activities a ON a.id = at.activity_id
JOIN curriculum_subject s ON s.id = a.subject_id
JOIN LATERAL (
    SELECT r.due_on AS on_day, CASE WHEN i.content_type = 'video' THEN 'video' WHEN i.id IS NOT NULL THEN 'book' ELSE split_part(r.resource_ref, ':', 1) END AS kind,
           r.resource_title AS title
    FROM study_recommendations r
    JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.learner_id = p.learner_id
    LEFT JOIN resources_contentitem i ON i.id = r.content_item_id
    WHERE r.follow_up_plan_id = p.id AND r.status = 'active' AND rr.state IN ('assigned', 'started', 'blocked')
    UNION ALL
    SELECT (f.opens_at AT TIME ZONE 'Africa/Kampala')::date, 'task', CASE WHEN f.opens_at <= now() THEN t.title ELSE '' END
    FROM activity_follow_ups f JOIN learning_activities t ON t.id = f.activity_id
    WHERE f.plan_id = p.id AND f.status = 'scheduled'
    UNION ALL
    SELECT w.retention_on, 'retention', '' FROM follow_up_retention_waiting w WHERE w.plan_id = p.id
) d ON d.on_day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(to_day)::date
WHERE p.learner_id = sqlc.arg(learner_id) AND p.status IN ('scheduled', 'finished') AND 'learner_calendar' = ANY(p.notices)
ORDER BY d.on_day, d.kind, d.title, a.id;

-- name: SetFollowUpPlan :exec
UPDATE activity_follow_ups SET plan_id = sqlc.arg(plan_id) WHERE id = sqlc.arg(id);

-- name: MoveFollowUp :exec
-- Moved to a later day, the learner is told again when it opens.
UPDATE activity_follow_ups SET told_at = CASE WHEN sqlc.arg(opens_at)::timestamptz > now() THEN NULL ELSE told_at END,
       opens_at = sqlc.arg(opens_at), due_at = sqlc.arg(due_at)
WHERE id = sqlc.arg(id);

-- name: PlanGap :one
-- What the plan's gap reads from the work: the learner, the subject, and the marks the standing assessment gave.
SELECT u.full_name AS learner_name, s.name AS subject_name, at.learner_id, at.status, at.submitted_at, a.id AS activity_id, a.title,
       COALESCE((SELECT sum(ac.marks) FROM activity_assessments x JOIN activity_assessment_criteria ac ON ac.assessment_id = x.id
                 WHERE x.attempt_id = at.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL), -1)::int AS score,
       COALESCE((SELECT sum(c.max_marks) FROM assessment_rubric_criteria c WHERE c.rubric_id = a.rubric_id), 0)::int AS max_marks,
       COALESCE((SELECT array_agg(t.name ORDER BY t."order", t.id) FROM learning_activity_topics lt JOIN curriculum_topic t ON t.id = lt.topic_id
                 WHERE lt.activity_id = a.id), '{}')::text[] AS topics
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN accounts_user u ON u.id = at.learner_id
JOIN curriculum_subject s ON s.id = a.subject_id
WHERE at.id = $1;

-- name: PlanLibraryItems :many
-- Library items that fit the gap and the learner may open: published, of the work's class and subject, Maple's or
-- of a school the learner is in, on a topic of the activity or aligned to an outcome its rubric assesses. A
-- teacher's guide is never offered, nor an item the reader cannot open.
SELECT i.id::text AS id, i.title, i.description, i.content_type, coalesce(i.duration_seconds, 0)::int AS seconds,
       (EXISTS (SELECT 1 FROM library_item_outcomes o JOIN assessment_rubric_criteria c ON c.competency_id = o.competency_id
                WHERE o.item_id = i.id AND c.rubric_id = sa.rubric_id))::bool AS on_outcome
FROM resources_contentitem i
JOIN activity_attempts src ON src.id = sqlc.arg(source_attempt_id)
JOIN learning_activities sa ON sa.id = src.activity_id
WHERE i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
  AND i.subject_id = sa.subject_id AND i.class_level_id = sa.class_level_id
  AND (i.visibility_scope = 'global'
       OR (i.visibility_scope = 'institution'
           AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
                       WHERE m.user_id = src.learner_id AND m.status = 'active' AND m.institution_id = i.owner_institution_id)))
  AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
  AND (i.topic_id IN (SELECT lt.topic_id FROM learning_activity_topics lt WHERE lt.activity_id = sa.id)
       OR EXISTS (SELECT 1 FROM library_item_outcomes o JOIN assessment_rubric_criteria c ON c.competency_id = o.competency_id
                  WHERE o.item_id = i.id AND c.rubric_id = sa.rubric_id))
ORDER BY on_outcome DESC, i.title, i.id
LIMIT 50;

-- name: PlanExercises :many
-- Published exercises on a topic of the activity or an outcome its rubric assesses, Maple's or of a school the
-- learner is in.
SELECT e.id, e.title, (SELECT count(*) FROM exercise_questions eq WHERE eq.exercise_id = e.id)::int AS questions
FROM exercises e
JOIN activity_attempts src ON src.id = sqlc.arg(source_attempt_id)
JOIN learning_activities sa ON sa.id = src.activity_id
WHERE e.status = 'published' AND e.subject_id = sa.subject_id AND e.class_level_id = sa.class_level_id
  AND (e.origin = 'maple'
       OR EXISTS (SELECT 1 FROM institutions_institutionmembership m
                  WHERE m.user_id = src.learner_id AND m.status = 'active' AND m.institution_id = e.institution_id))
  AND (e.topic_id IN (SELECT lt.topic_id FROM learning_activity_topics lt WHERE lt.activity_id = sa.id)
       OR EXISTS (SELECT 1 FROM assessment_rubric_criteria c WHERE c.rubric_id = sa.rubric_id
                  AND (c.competency_id = e.outcome_id
                       OR EXISTS (SELECT 1 FROM exercise_questions q WHERE q.exercise_id = e.id AND q.outcome_id = c.competency_id))))
ORDER BY e.title, e.id
LIMIT 50;

-- name: PlanSquads :many
-- The learner's own squads in a class of the work's level and subject: those that study a topic of the work, and those
-- whose teacher named no topic.
SELECT s.id, s.slug, s.name
FROM study_squads s
JOIN classes_class c ON c.id = s.class_id
JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
JOIN activity_attempts src ON src.id = sqlc.arg(source_attempt_id)
JOIN learning_activities sa ON sa.id = src.activity_id
WHERE c.class_level_id = sa.class_level_id AND isub.subject_id = sa.subject_id AND s.ended_at IS NULL
  AND (s.topic_id IS NULL OR EXISTS (SELECT 1 FROM learning_activity_topics lt WHERE lt.activity_id = sa.id AND lt.topic_id = s.topic_id))
  AND EXISTS (SELECT 1 FROM study_squad_members m WHERE m.squad_id = s.id AND m.user_id = src.learner_id AND m.removed_at IS NULL)
  AND EXISTS (SELECT 1 FROM classes_classenrollment e
              WHERE e.enrolled_class_id = c.id AND e.student_id = src.learner_id AND e.status = 'active')
ORDER BY s.name, s.id
LIMIT 10;

-- name: WorkFollowUpEvents :many
-- What happened after a piece of work was assessed, for its history: its plans scheduled and cancelled, a follow-up
-- scheduled or cancelled on its own, the study done, the unseen task handed in and assessed, and what the teacher
-- then decided. A follow-up set or called off with its plan is told once, by the plan.
SELECT e.at::timestamptz AS at, e.kind::text AS kind, e.by_name::text AS by_name, e.title::text AS title
FROM (
    SELECT p.scheduled_at AS at, 'plan_scheduled' AS kind, coalesce(u.full_name, '') AS by_name, '' AS title
    FROM activity_follow_up_plans p LEFT JOIN accounts_user u ON u.id = p.created_by
    WHERE p.source_attempt_id = sqlc.arg(attempt_id) AND p.scheduled_at IS NOT NULL
    UNION ALL
    SELECT p.cancelled_at, 'plan_cancelled', coalesce(u.full_name, ''), p.cancel_reason
    FROM activity_follow_up_plans p LEFT JOIN accounts_user u ON u.id = p.cancelled_by
    WHERE p.source_attempt_id = sqlc.arg(attempt_id) AND p.cancelled_at IS NOT NULL AND p.scheduled_at IS NOT NULL
    UNION ALL
    SELECT f.created_at, 'follow_up_scheduled', coalesce(u.full_name, ''), ta.title
    FROM activity_follow_ups f JOIN learning_activities ta ON ta.id = f.activity_id LEFT JOIN accounts_user u ON u.id = f.scheduled_by
    WHERE f.source_attempt_id = sqlc.arg(attempt_id) AND f.plan_id IS NULL
    UNION ALL
    SELECT f.cancelled_at, 'follow_up_cancelled', coalesce(u.full_name, ''), ta.title
    FROM activity_follow_ups f JOIN learning_activities ta ON ta.id = f.activity_id LEFT JOIN accounts_user u ON u.id = f.cancelled_by
    WHERE f.source_attempt_id = sqlc.arg(attempt_id) AND f.cancelled_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM activity_follow_up_plans p WHERE p.id = f.plan_id AND p.cancelled_at = f.cancelled_at)
    UNION ALL
    SELECT r.updated_at, 'study_cancelled', coalesce(u.full_name, ''), r.resource_title
    FROM study_recommendations r JOIN activity_follow_up_plans p ON p.id = r.follow_up_plan_id LEFT JOIN accounts_user u ON u.id = r.author_id
    WHERE p.source_attempt_id = sqlc.arg(attempt_id) AND r.status = 'withdrawn'
      AND (p.cancelled_at IS NULL OR p.cancelled_at <> r.updated_at)
    UNION ALL
    SELECT rr.updated_at, 'study_done', lu.full_name, r.resource_title
    FROM study_recommendations r JOIN activity_follow_up_plans p ON p.id = r.follow_up_plan_id
    JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.learner_id = p.learner_id
    JOIN accounts_user lu ON lu.id = p.learner_id
    WHERE p.source_attempt_id = sqlc.arg(attempt_id) AND (CASE WHEN rr.state IN ('reassessed', 'retained') THEN rr.own_state ELSE rr.state END) IN ('attempted', 'awaiting_marking')
    UNION ALL
    SELECT f.completed_at, 'follow_up_completed', lu.full_name, ta.title
    FROM activity_follow_ups f JOIN learning_activities ta ON ta.id = f.activity_id JOIN accounts_user lu ON lu.id = f.learner_id
    WHERE f.source_attempt_id = sqlc.arg(attempt_id) AND f.completed_at IS NOT NULL
    UNION ALL
    SELECT x.assessed_at, 'follow_up_assessed', coalesce(u.full_name, ''), ta.title
    FROM activity_follow_ups f JOIN learning_activities ta ON ta.id = f.activity_id
    JOIN activity_assessments x ON x.attempt_id = f.attempt_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
    LEFT JOIN accounts_user u ON u.id = x.assessor_id
    WHERE f.source_attempt_id = sqlc.arg(attempt_id)
    UNION ALL
    SELECT f.decided_at, 'follow_up_decided', coalesce(u.full_name, ''), f.decision
    FROM activity_follow_ups f LEFT JOIN accounts_user u ON u.id = f.decided_by
    WHERE f.source_attempt_id = sqlc.arg(attempt_id) AND f.decided_at IS NOT NULL
) e
ORDER BY e.at, e.kind;
