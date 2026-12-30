-- An independent follow-up of assessed work (docs/learning-framework.md, section 4, step 6; migration 00372).

-- name: FollowUpSource :one
-- The work a follow-up would follow, locked while one is scheduled.
SELECT at.id, at.learner_id, at.status, at.submitted_at, a.id AS activity_id, a.kind, a.class_level_id, a.subject_id,
       a.rubric_id, a.follow_up_only
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
WHERE at.id = $1
FOR UPDATE OF at;

-- name: FollowUpTask :one
-- A task proposed as a learner's follow-up: whether it is new to them, assesses an outcome the source's rubric
-- assesses, and how much support its guidance gives ('' where it has none).
SELECT a.id, a.kind, a.status, a.origin, a.institution_id, a.class_level_id, a.subject_id, a.follow_up_only,
       EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id))::bool AS attempted,
       EXISTS (SELECT 1 FROM activity_follow_ups f WHERE f.activity_id = a.id AND f.learner_id = sqlc.arg(learner_id)
                 AND f.status <> 'cancelled')::bool AS scheduled,
       EXISTS (SELECT 1 FROM assessment_rubric_criteria mine
               JOIN assessment_rubric_criteria theirs ON theirs.competency_id = mine.competency_id
               WHERE mine.rubric_id = a.rubric_id AND theirs.rubric_id = sqlc.arg(source_rubric_id))::bool AS shares_outcome,
       coalesce((SELECT g.mode FROM activity_guidance g WHERE g.activity_id = a.id ORDER BY g.version DESC LIMIT 1), '')::text AS support
FROM learning_activities a
WHERE a.id = sqlc.arg(id);

-- name: LiveFollowUp :one
-- Whether the work already has a follow-up of the purpose that is not cancelled.
SELECT EXISTS (SELECT 1 FROM activity_follow_ups WHERE source_attempt_id = sqlc.arg(source_attempt_id)
                 AND purpose = sqlc.arg(purpose) AND status <> 'cancelled')::bool;

-- name: FollowUpsToDo :one
-- Whether a learner still has the task to do as a follow-up: one scheduled and neither done nor cancelled.
SELECT EXISTS (SELECT 1 FROM activity_follow_ups WHERE activity_id = sqlc.arg(activity_id) AND status = 'scheduled')::bool;

-- name: AddFollowUp :one
INSERT INTO activity_follow_ups (source_attempt_id, learner_id, purpose, activity_id, opens_at, due_at, scheduled_by)
VALUES (sqlc.arg(source_attempt_id), sqlc.arg(learner_id), sqlc.arg(purpose), sqlc.arg(activity_id), sqlc.arg(opens_at),
        sqlc.arg(due_at), sqlc.narg(scheduled_by))
RETURNING id;

-- name: LockFollowUp :one
SELECT id, source_attempt_id, status, decision FROM activity_follow_ups WHERE id = $1 FOR UPDATE;

-- name: CancelFollowUp :exec
UPDATE activity_follow_ups SET status = 'cancelled', cancelled_at = now(), cancelled_by = sqlc.narg(cancelled_by),
       cancel_reason = sqlc.arg(reason)
WHERE id = sqlc.arg(id);

-- name: CompleteFollowUp :exec
-- The learner hands in the task of their follow-up: inside its window it is completed, after it completed late.
UPDATE activity_follow_ups SET attempt_id = sqlc.arg(attempt_id), completed_at = now(),
       status = CASE WHEN now() <= due_at THEN 'completed' ELSE 'completed_late' END
WHERE learner_id = sqlc.arg(learner_id) AND activity_id = sqlc.arg(activity_id) AND status = 'scheduled';

-- name: FollowUpHolds :one
-- Whether the learner is in the middle of a follow-up of their work on this activity: started, not handed in, and
-- still inside its window. Their first work is put away until they hand the task in.
SELECT EXISTS (
    SELECT 1 FROM activity_follow_ups f
    JOIN activity_attempts src ON src.id = f.source_attempt_id
    JOIN activity_attempts w ON w.activity_id = f.activity_id AND w.learner_id = f.learner_id
    WHERE f.learner_id = sqlc.arg(learner_id) AND src.activity_id = sqlc.arg(activity_id)
      AND f.status = 'scheduled' AND now() <= f.due_at AND w.status = 'in_progress'
)::bool;

-- name: FollowUps :many
-- Follow-ups by the work they follow (source_attempt_id), by the work done for them (work_attempt_id), by their own
-- id, or a learner's in one class and subject; the oldest first. A learner's are those that have opened and are not
-- cancelled. work_id and work_status are the learner's work on the task, 0 and '' before they start.
SELECT f.id, f.purpose, f.source_attempt_id, f.learner_id, f.opens_at, f.due_at, f.status, f.completed_at,
       f.cancelled_at, f.cancel_reason, f.created_at, (f.plan_id IS NOT NULL)::bool AS planned, f.decision, f.decided_at,
       ta.id AS task_id, ta.title AS task_title, ta.kind AS task_kind, ta.rubric_id AS task_rubric_id,
       sa.id AS source_id, sa.title AS source_title, sa.kind AS source_kind, sa.rubric_id AS source_rubric_id,
       coalesce(w.id, 0)::bigint AS work_id, coalesce(w.status, '')::text AS work_status,
       (now() >= f.opens_at)::bool AS opened, (now() > f.due_at)::bool AS past_due
FROM activity_follow_ups f
JOIN learning_activities ta ON ta.id = f.activity_id
JOIN activity_attempts src ON src.id = f.source_attempt_id
JOIN learning_activities sa ON sa.id = src.activity_id
LEFT JOIN activity_attempts w ON w.activity_id = f.activity_id AND w.learner_id = f.learner_id
WHERE (sqlc.narg(source_attempt_id)::bigint IS NULL OR f.source_attempt_id = sqlc.narg(source_attempt_id))
  AND (sqlc.narg(work_attempt_id)::bigint IS NULL OR (w.id = sqlc.narg(work_attempt_id) AND f.status <> 'cancelled'))
  AND (sqlc.narg(id)::bigint IS NULL OR f.id = sqlc.narg(id))
  AND (sqlc.narg(learner_id)::bigint IS NULL
       OR (f.learner_id = sqlc.narg(learner_id) AND f.status <> 'cancelled' AND f.opens_at <= now()
           AND ta.class_level_id = sqlc.narg(class_level_id) AND ta.subject_id = sqlc.narg(subject_id)))
ORDER BY f.created_at, f.id;

-- name: FollowUpLevels :many
-- The level the assessment that stands gives each outcome in pieces of work: the best of the criteria that assess it.
SELECT x.attempt_id, c.competency_id::bigint AS competency_id, k.description::text AS description, x.assessed_at,
       max(CASE r.level WHEN 'demonstrating' THEN 3 WHEN 'developing' THEN 2 ELSE 1 END)::int AS level
FROM activity_assessments x
JOIN activity_assessment_criteria r ON r.assessment_id = x.id
JOIN assessment_rubric_criteria c ON c.id = r.criterion_id AND c.competency_id IS NOT NULL
JOIN curriculum_topiccompetency k ON k.id = c.competency_id
WHERE x.attempt_id = ANY(sqlc.arg(attempt_ids)::bigint[]) AND x.outcome = 'assessed' AND x.superseded_at IS NULL
GROUP BY x.attempt_id, c.competency_id, k.description, x.assessed_at
ORDER BY x.attempt_id, c.competency_id;

-- name: FollowUpMarks :many
-- The marks the assessment that stands gave each criterion of pieces of work, with the marks the criterion carries
-- and the support the work was done with (as the event to the analytics says it), for reading a follow-up beside
-- its first work. Marks are -1 where the criterion was given none, and the marks carried 0 where it carries none. Of a
-- group project only what the learner showed alone is read: not the group's mark, nor what they gave to its work.
SELECT at.id AS attempt_id, c.name::text AS name, coalesce(r.marks, -1)::int AS marks, coalesce(c.max_marks, 0)::int AS max_marks,
       (CASE WHEN p.grouping = 'group' THEN 'group' ELSE learning_activity_support(a.id, at.guidance_id) END)::text AS support
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN activity_assessments x ON x.attempt_id = at.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
JOIN assessment_rubric_criteria c ON c.rubric_id = a.rubric_id
LEFT JOIN activity_assessment_criteria r ON r.assessment_id = x.id AND r.criterion_id = c.id
LEFT JOIN project_briefs p ON p.activity_id = a.id
WHERE at.id = ANY(sqlc.arg(attempt_ids)::bigint[]) AND c.aspect NOT IN ('team', 'contribution')
ORDER BY at.id, c.position, c.id;

-- name: DecideFollowUp :execrows
-- Records the teacher's decision on a follow-up whose task is assessed. It is made once.
UPDATE activity_follow_ups f SET decision = sqlc.arg(decision), decided_by = sqlc.narg(decided_by), decided_at = now()
WHERE f.id = sqlc.arg(id) AND f.decision = '' AND f.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM activity_attempts w WHERE w.id = f.attempt_id AND w.status = 'assessed');

-- name: FollowUpTasks :many
-- The follow-up tasks a piece of work could take: published, of its class and subject, Maple's or one of the
-- teacher's schools the learner is in, assessing an outcome its rubric assesses, and new to the learner.
SELECT a.id, a.title, a.kind, a.origin, a.minutes
FROM learning_activities a
JOIN activity_attempts src ON src.id = sqlc.arg(source_attempt_id)
JOIN learning_activities sa ON sa.id = src.activity_id
WHERE a.follow_up_only AND a.status = 'published' AND a.id <> sa.id
  AND a.class_level_id = sa.class_level_id AND a.subject_id = sa.subject_id
  AND (a.origin = 'maple'
       OR (a.institution_id = ANY(sqlc.arg(schools)::bigint[])
           AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
                       WHERE m.user_id = src.learner_id AND m.status = 'active' AND m.institution_id = a.institution_id)))
  AND EXISTS (SELECT 1 FROM assessment_rubric_criteria mine
              JOIN assessment_rubric_criteria theirs ON theirs.competency_id = mine.competency_id
              WHERE mine.rubric_id = a.rubric_id AND theirs.rubric_id = sa.rubric_id)
  AND NOT EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = src.learner_id)
  AND NOT EXISTS (SELECT 1 FROM activity_follow_ups f WHERE f.activity_id = a.id AND f.learner_id = src.learner_id AND f.status <> 'cancelled')
ORDER BY a.title, a.id
LIMIT 100;

-- name: FollowUpToMove :one
-- A follow-up with what moving its day depends on: when the first work was handed in, whether a plan set it, and
-- whether the learner has started the task.
SELECT f.id, f.source_attempt_id, f.purpose, f.status, f.opens_at, f.due_at, (f.plan_id IS NOT NULL)::bool AS planned, src.submitted_at,
       (EXISTS (SELECT 1 FROM activity_attempts w WHERE w.activity_id = f.activity_id AND w.learner_id = f.learner_id))::bool AS started
FROM activity_follow_ups f JOIN activity_attempts src ON src.id = f.source_attempt_id
WHERE f.id = $1 FOR UPDATE OF f;
