-- What should follow an activity once it is marked: the teacher's rule, and the evidence that proposes a learner for
-- it (migration 00391). A rule never assigns.

-- name: FollowUpRule :one
SELECT r.task_id, r.purpose, r.category, r.receivers, r.below, r.rules, r.retention,
       coalesce(t.title, '')::text AS task_title, coalesce(t.kind, '')::text AS task_kind, t.minutes AS task_minutes
FROM activity_follow_up_rules r LEFT JOIN learning_activities t ON t.id = r.task_id
WHERE r.activity_id = $1;

-- name: SaveFollowUpRule :exec
INSERT INTO activity_follow_up_rules (activity_id, task_id, purpose, category, receivers, below, rules, retention, updated_by)
VALUES (sqlc.arg(activity_id), sqlc.narg(task_id), sqlc.arg(purpose), sqlc.arg(category), sqlc.arg(receivers), sqlc.narg(below),
        sqlc.arg(rules)::text[], sqlc.arg(retention), sqlc.narg(updated_by))
ON CONFLICT (activity_id) DO UPDATE SET task_id = excluded.task_id, purpose = excluded.purpose, category = excluded.category,
    receivers = excluded.receivers, below = excluded.below, rules = excluded.rules, retention = excluded.retention,
    updated_by = excluded.updated_by, updated_at = now();

-- name: RemoveFollowUpRule :exec
DELETE FROM activity_follow_up_rules WHERE activity_id = $1;

-- name: RuleTaskFits :one
-- A task named by an activity's rule, beside the activity: whether it is a follow-up task its school may use, of the
-- same class and subject, published, and on an outcome the activity is marked on.
SELECT (t.follow_up_only AND t.status <> 'archived' AND (t.origin = 'maple' OR t.institution_id = a.institution_id)
        AND t.class_level_id = a.class_level_id AND t.subject_id = a.subject_id)::bool AS usable,
       (t.status = 'published')::bool AS published,
       EXISTS (SELECT 1 FROM assessment_rubric_criteria mine
               JOIN assessment_rubric_criteria theirs ON theirs.competency_id = mine.competency_id
               WHERE mine.rubric_id = t.rubric_id AND theirs.rubric_id = a.rubric_id)::bool AS shares_outcome
FROM learning_activities a JOIN learning_activities t ON t.id = sqlc.arg(task_id)
WHERE a.id = sqlc.arg(activity_id);

-- name: MarkedCriteria :many
-- The level the assessment that stands gave each criterion of pieces of work, with the step it marks and the support
-- the work was done with.
SELECT at.id AS attempt_id, c.id AS criterion_id, c.name::text AS name, c.part, c.second_part, r.level,
       learning_activity_support(at.activity_id, at.guidance_id)::text AS support
FROM activity_attempts at
JOIN activity_assessments x ON x.attempt_id = at.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
JOIN activity_assessment_criteria r ON r.assessment_id = x.id
JOIN assessment_rubric_criteria c ON c.id = r.criterion_id
WHERE at.id = ANY(sqlc.arg(attempt_ids)::bigint[])
ORDER BY at.id, c.position, c.id;

-- name: OutcomeRecords :many
-- What learners' assessed work says of each outcome an activity is marked on: the newest level, in how many pieces of
-- work it was the lowest, and Python's count of first tasks done alone, with how many of those went well.
SELECT e.learner_id, e.competency_id, k.description::text AS description,
       count(DISTINCT (e.source_kind, e.source_id)) FILTER (WHERE e.level = 'further_practice')::int AS low,
       ((array_agg(e.level ORDER BY e.recorded_at DESC, e.id DESC))[1])::text AS latest,
       coalesce((max(o.measures -> 'independent_success' ->> 'numerator'))::int, 0)::int AS won,
       coalesce((max(o.measures -> 'independent_success' ->> 'denominator'))::int, 0)::int AS alone
FROM competency_evidence e
JOIN curriculum_topiccompetency k ON k.id = e.competency_id
LEFT JOIN learner_independence_outcomes o ON o.learner_id = e.learner_id AND o.competency_id = e.competency_id
WHERE e.superseded_at IS NULL AND e.learner_id = ANY(sqlc.arg(learner_ids)::bigint[])
  AND e.competency_id IN (SELECT c.competency_id FROM learning_activities a JOIN assessment_rubric_criteria c ON c.rubric_id = a.rubric_id
                          WHERE a.id = sqlc.arg(activity_id) AND c.competency_id IS NOT NULL)
GROUP BY e.learner_id, e.competency_id, k.description
ORDER BY e.learner_id, e.competency_id;

-- name: SourceFollowUps :many
-- The follow-ups standing for pieces of work, and whether each was done, assessed and well done at every level.
SELECT f.source_attempt_id, f.purpose, f.activity_id,
       (EXISTS (SELECT 1 FROM activity_assessments x JOIN activity_assessment_criteria r ON r.assessment_id = x.id
                WHERE x.attempt_id = f.attempt_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM activity_assessments x JOIN activity_assessment_criteria r ON r.assessment_id = x.id
                        WHERE x.attempt_id = f.attempt_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
                          AND r.level <> 'demonstrating'))::bool AS done_well
FROM activity_follow_ups f
WHERE f.source_attempt_id = ANY(sqlc.arg(attempt_ids)::bigint[]) AND f.status <> 'cancelled'
ORDER BY f.source_attempt_id, f.id;

-- name: OpenWork :many
-- How many pieces of work with a day still to come learners have to do: follow-ups, activities, assignments and study
-- a teacher set. It is a count alone, for a teacher weighing one more.
SELECT l.id::bigint AS learner_id,
       ((SELECT count(*) FROM activity_follow_ups f WHERE f.learner_id = l.id AND f.status = 'scheduled' AND f.due_at > now())
        + (SELECT count(*) FROM learning_activities a
           WHERE a.status = 'published' AND NOT a.follow_up_only AND a.due_at > now()
             AND EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
                         JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id
                         WHERE e.student_id = l.id AND e.status = 'active' AND c.class_level_id = a.class_level_id
                           AND s.subject_id = a.subject_id AND (a.origin = 'maple' OR a.institution_id = c.institution_id))
             AND learning_activity_reaches(a.id, l.id)
             AND NOT EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = l.id
                               AND at.status IN ('submitted', 'assessed')))
        + (SELECT count(*) FROM assessments_assessment a
           WHERE a.is_published AND a.due_at > now()
             AND EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
                         WHERE t.assessment_id = a.id
                           AND (EXISTS (SELECT 1 FROM classes_classenrollment e
                                        WHERE e.enrolled_class_id = COALESCE(t.class_id, s.class_id) AND e.status = 'active' AND e.student_id = l.id)
                                OR EXISTS (SELECT 1 FROM teacher_class_space_members m WHERE m.space_id = t.space_id AND m.student_id = l.id)))
             AND NOT EXISTS (SELECT 1 FROM assessments_submission b WHERE b.assessment_id = a.id AND b.student_id = l.id AND b.submitted_at IS NOT NULL AND b.status <> 'returned'))
        + (SELECT count(*) FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
           WHERE rr.learner_id = l.id AND r.status = 'active' AND rr.state IN ('assigned', 'started', 'blocked')))::int AS pieces
FROM unnest(sqlc.arg(learner_ids)::bigint[]) AS l(id);

-- name: ActivityTemplates :many
SELECT id, title, kind, created_at FROM activity_templates WHERE owner_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200;

-- name: ActivityTemplate :one
SELECT id, title, kind, form, created_at FROM activity_templates WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id);

-- name: CountActivityTemplates :one
SELECT count(*)::int FROM activity_templates WHERE owner_id = $1;

-- name: AddActivityTemplate :one
INSERT INTO activity_templates (owner_id, title, kind, form)
VALUES (sqlc.arg(owner_id), sqlc.arg(title), sqlc.arg(kind), sqlc.arg(form))
RETURNING id, title, kind, form, created_at;

-- name: RemoveActivityTemplate :execrows
DELETE FROM activity_templates WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id);
