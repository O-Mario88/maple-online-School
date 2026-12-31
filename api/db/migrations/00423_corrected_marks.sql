-- +goose Up
-- A corrected term mark takes the place of the wrong one from the day that was given, so putting right a mistake never
-- reads as a learner improving or slipping (audit of 24 December 2026, F02). The wrong mark stays, marked corrected.
ALTER TABLE grading_subjectgrade_history ADD COLUMN corrected_at timestamptz;

-- +goose Down
ALTER TABLE grading_subjectgrade_history DROP COLUMN corrected_at;
