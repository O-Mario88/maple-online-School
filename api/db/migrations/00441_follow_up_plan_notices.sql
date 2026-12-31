-- +goose Up
-- What a follow-up plan's ticks do (acceptance audit of 25 December 2026, A41): study a teacher keeps off My Plan, and
-- the day set for checking the skill again.

ALTER TABLE study_recommendations ADD COLUMN in_plan boolean NOT NULL DEFAULT true;

-- When the plan's teacher was told that its retention day had come with no check set. Days already past tell nobody.
ALTER TABLE activity_follow_up_plans ADD COLUMN retention_told_at timestamptz;
UPDATE activity_follow_up_plans SET retention_told_at = now() WHERE retention_on < (now() AT TIME ZONE 'Africa/Kampala')::date;

-- Plans whose retention day waits for the teacher to choose the check: none is set for the work, and no later plan of
-- the same work names a day of its own.
CREATE VIEW follow_up_retention_waiting AS
SELECT p.id AS plan_id, p.source_attempt_id, p.learner_id, p.created_by, p.retention_on, p.retention_told_at,
       'teacher_queue' = ANY(p.notices) AS queued
FROM activity_follow_up_plans p
WHERE p.status IN ('scheduled', 'finished') AND p.retention_on IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM activity_follow_ups f
                  WHERE f.source_attempt_id = p.source_attempt_id AND f.purpose = 'retention' AND f.status <> 'cancelled')
  AND NOT EXISTS (SELECT 1 FROM activity_follow_up_plans later
                  WHERE later.source_attempt_id = p.source_attempt_id AND later.id > p.id
                    AND later.status IN ('scheduled', 'finished') AND later.retention_on IS NOT NULL);

-- +goose Down
DROP VIEW follow_up_retention_waiting;
ALTER TABLE activity_follow_up_plans DROP COLUMN retention_told_at;
ALTER TABLE study_recommendations DROP COLUMN in_plan;
