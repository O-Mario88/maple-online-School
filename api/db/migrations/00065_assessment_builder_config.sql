-- +goose Up
-- Persist rich teacher assignment builder configuration (assessment format,
-- rubric criteria, target class IDs, delivery options, and attachments).
ALTER TABLE assessments_assessment
    ADD COLUMN IF NOT EXISTS builder_config jsonb NOT NULL DEFAULT '{}'::jsonb;

-- +goose Down
ALTER TABLE assessments_assessment DROP COLUMN IF EXISTS builder_config;
