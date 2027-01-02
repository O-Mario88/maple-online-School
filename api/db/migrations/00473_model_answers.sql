-- +goose Up
-- The answer a teacher would give to work they set. It stands apart from builder_config, which learners are sent with
-- the work: a learner reads it only with their own released mark (internal/assignmentfeedback).
ALTER TABLE assessments_assessment ADD COLUMN model_answer text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE assessments_assessment DROP COLUMN model_answer;
