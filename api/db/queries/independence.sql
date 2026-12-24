-- Independence measures (docs/learning-framework.md, step 7; migration 00373).

-- name: AddActivityAssessedEvent :exec
-- The event of one assessment of an Activity of Integration or a practical, for Python. It is built from what was
-- just stored, in the same transaction, and carries no words of the learner's or the teacher's: the work, the task,
-- the support it was done with (unknown where the activity declared none; a follow-up task is done without prompts),
-- the follow-up it was done for and how long after the first work, how many times it was handed in, and the best
-- level on each outcome. Its revision is the assessment's place among the work's assessments, so a correction is
-- later than what it replaces, and an event written again from the records is the event it was. Days are UTC.
INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id, subject_key, curriculum_version,
                                         revision, payload)
SELECT 'activity-assessment-' || x.id, 'activity_assessed', at.learner_id, 'activity-attempt-' || at.id,
       'subject-' || a.subject_id,
       coalesce((SELECT v.version_label FROM curriculum_curriculumversion v WHERE v.id = a.curriculum_version_id), ''),
       (SELECT count(*) FROM activity_assessments n WHERE n.attempt_id = at.id AND n.id <= x.id)::int,
       jsonb_build_object(
           'schema_version', 1,
           'attempt_id', at.id,
           'item_id', a.id,
           'state', x.outcome,
           'support', coalesce(g.mode, CASE WHEN a.follow_up_only THEN 'independent' ELSE 'unknown' END),
           'purpose', coalesce(f.purpose, ''),
           'hand_ins', at.submissions,
           'handed_in_on', to_char(at.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
           'assessed_on', to_char(x.assessed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
           'delay_days', CASE WHEN f.id IS NULL THEN NULL
                              ELSE floor(extract(epoch FROM at.submitted_at - src.submitted_at) / 86400)::int END,
           'outcomes', coalesce((
               SELECT jsonb_agg(jsonb_build_object('outcome_id', l.competency_id, 'level', l.level) ORDER BY l.competency_id)
               FROM (SELECT c.competency_id,
                            (ARRAY['further_practice', 'developing', 'demonstrating'])[
                                max(CASE r.level WHEN 'demonstrating' THEN 3 WHEN 'developing' THEN 2 ELSE 1 END)] AS level
                     FROM activity_assessment_criteria r
                     JOIN assessment_rubric_criteria c ON c.id = r.criterion_id AND c.competency_id IS NOT NULL
                     WHERE r.assessment_id = x.id
                     GROUP BY c.competency_id) l), '[]'::jsonb))
FROM activity_assessments x
JOIN activity_attempts at ON at.id = x.attempt_id
JOIN learning_activities a ON a.id = at.activity_id
LEFT JOIN activity_guidance g ON g.id = at.guidance_id
LEFT JOIN activity_follow_ups f ON f.attempt_id = at.id AND f.status <> 'cancelled'
LEFT JOIN activity_attempts src ON src.id = f.source_attempt_id
WHERE x.id = sqlc.arg(assessment_id) AND x.outcome = 'assessed' AND a.kind IN ('integration', 'practical')
ON CONFLICT (event_id) DO NOTHING;

-- name: LearnerIndependence :one
-- When a learner's measures were last worked out, and whether an assessment of theirs is still waiting to be counted.
SELECT coalesce(i.calculation_version, '')::text AS calculation_version, i.refreshed_at, i.source_watermark,
       EXISTS (SELECT 1 FROM analytics_processing_events e WHERE e.learner_id = u.id AND e.event_type = 'activity_assessed'
                 AND e.status = 'pending')::bool AS awaiting
FROM accounts_user u
LEFT JOIN learner_independence i ON i.learner_id = u.id
WHERE u.id = sqlc.arg(learner_id);

-- name: AttemptIndependence :many
-- The measures of a piece of work's learner on each outcome the work's rubric assesses; an outcome nothing has been
-- worked out for has none.
SELECT k.id AS competency_id, k.description::text AS description, o.evidence, o.measures, coalesce(o.observed, false)::bool AS observed,
       o.last_evidence_on
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN curriculum_topiccompetency k ON k.id IN (SELECT c.competency_id FROM assessment_rubric_criteria c
                                               WHERE c.rubric_id = a.rubric_id AND c.competency_id IS NOT NULL)
LEFT JOIN learner_independence_outcomes o ON o.competency_id = k.id AND o.learner_id = at.learner_id
WHERE at.id = sqlc.arg(attempt_id)
ORDER BY k.id;

-- name: IndependenceWork :many
-- The evidence behind a learner's independence, for the teacher's report (Edwin's marking workspace of 24 December
-- 2026, section 8): the learner's own activity work at the same school on an outcome the open work's rubric
-- assesses, with the support it was done with (as the event to the analytics says it), where it stands, and the
-- marks of the assessment that stands with the marks it could carry; then each follow-up still to be done. A draft
-- is the learner's alone and a cancelled follow-up is not evidence. Marks are -1 where none were given, and the
-- attempt is 0 for a follow-up not yet handed in.
WITH open_work AS (
    SELECT at.learner_id, a.institution_id, a.rubric_id
    FROM activity_attempts at JOIN learning_activities a ON a.id = at.activity_id
    WHERE at.id = sqlc.arg(attempt_id)
), shared AS (
    SELECT a.id, a.title, a.follow_up_only, a.rubric_id
    FROM learning_activities a, open_work w
    WHERE a.kind IN ('integration', 'practical') AND a.institution_id IS NOT DISTINCT FROM w.institution_id
      AND EXISTS (SELECT 1 FROM assessment_rubric_criteria c
                  JOIN assessment_rubric_criteria mine ON mine.competency_id = c.competency_id AND mine.rubric_id = w.rubric_id
                  WHERE c.rubric_id = a.rubric_id)
)
SELECT at.id AS attempt_id, s.title::text AS title,
       COALESCE(g.mode, CASE WHEN s.follow_up_only THEN 'independent' ELSE 'unknown' END)::text AS support,
       (f.id IS NOT NULL)::bool AS follow_up, at.status::text AS status, at.submitted_at,
       COALESCE((SELECT sum(ac.marks)
                 FROM activity_assessments x JOIN activity_assessment_criteria ac ON ac.assessment_id = x.id
                 WHERE at.status = 'assessed' AND x.outcome = 'assessed'
                   AND x.id = (SELECT max(y.id) FROM activity_assessments y WHERE y.attempt_id = at.id AND y.superseded_at IS NULL)), -1)::int AS marks,
       COALESCE((SELECT sum(c.max_marks) FROM assessment_rubric_criteria c WHERE c.rubric_id = s.rubric_id), 0)::int AS max_marks
FROM activity_attempts at
JOIN shared s ON s.id = at.activity_id
LEFT JOIN activity_guidance g ON g.id = at.guidance_id
LEFT JOIN activity_follow_ups f ON f.attempt_id = at.id AND f.status <> 'cancelled'
WHERE at.learner_id = (SELECT learner_id FROM open_work) AND at.status <> 'in_progress'
UNION ALL
SELECT 0::bigint, s.title::text, 'independent', true, 'scheduled', NULL::timestamptz, -1, 0
FROM activity_follow_ups f
JOIN shared s ON s.id = f.activity_id
LEFT JOIN activity_attempts done ON done.id = f.attempt_id
WHERE f.learner_id = (SELECT learner_id FROM open_work) AND f.status = 'scheduled'
  AND (done.id IS NULL OR done.status = 'in_progress')
ORDER BY 6 NULLS LAST, 2
LIMIT 200;
