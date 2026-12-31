-- +goose Up
-- When what a teacher set stops opening, a recording taken down for one, the learner is offered the teacher's fallback
-- and the teacher is told once (audit of 24 December 2026, T03 and R03).
ALTER TABLE study_recommendations ADD COLUMN closed_told_at timestamptz;

-- +goose Down
ALTER TABLE study_recommendations DROP COLUMN closed_told_at;
