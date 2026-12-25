-- +goose Up
-- A teacher corrects an assessment of an activity by making a new one that replaces it, with the reason
-- (docs/learning-framework.md, section 4, step 3). The replaced assessment and its competency evidence stay on
-- record and stop counting: superseded_at says when. Reports read only evidence that has not been superseded.
ALTER TABLE activity_assessments
    ADD COLUMN supersedes_id     bigint REFERENCES activity_assessments(id) ON DELETE SET NULL,
    ADD COLUMN correction_reason text NOT NULL DEFAULT '' CHECK (length(correction_reason) <= 500),
    ADD COLUMN superseded_at     timestamptz;
ALTER TABLE competency_evidence ADD COLUMN superseded_at timestamptz;

-- An attempt was only ever meant to hold one assessment that counts. Where records made outside the API hold more,
-- the newest stands, as every report already read it, and the earlier ones and their evidence are marked replaced.
WITH ranked AS (
    SELECT id, lead(assessed_at) OVER (PARTITION BY attempt_id ORDER BY assessed_at, id) AS replaced_at
    FROM activity_assessments WHERE outcome = 'assessed'
)
UPDATE activity_assessments x SET superseded_at = r.replaced_at
FROM ranked r WHERE r.id = x.id AND r.replaced_at IS NOT NULL;

UPDATE competency_evidence e SET superseded_at = x.superseded_at
FROM activity_assessments x
WHERE x.id = e.source_id AND x.superseded_at IS NOT NULL
  AND e.source_kind IN ('activity_of_integration', 'project', 'practical');

-- One assessment counts for an attempt at a time, whatever two requests do at once.
CREATE UNIQUE INDEX activity_assessments_one_effective ON activity_assessments (attempt_id)
    WHERE outcome = 'assessed' AND superseded_at IS NULL;
-- An assessment is replaced by one correction.
CREATE UNIQUE INDEX activity_assessments_replaced_once ON activity_assessments (supersedes_id) WHERE supersedes_id IS NOT NULL;
CREATE INDEX competency_evidence_effective ON competency_evidence (learner_id, competency_id, recorded_at DESC)
    WHERE superseded_at IS NULL;

-- +goose Down
DROP INDEX competency_evidence_effective;
DROP INDEX activity_assessments_replaced_once;
DROP INDEX activity_assessments_one_effective;
ALTER TABLE competency_evidence DROP COLUMN superseded_at;
ALTER TABLE activity_assessments DROP COLUMN superseded_at, DROP COLUMN correction_reason, DROP COLUMN supersedes_id;
