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
