-- +goose Up
-- A learner's half-filled School Network application, kept on Maple so it is there on any device: the form as
-- the app holds it and the step they were on. Only the learner reads it; it is cleared when the application is
-- sent, and the school only ever receives what is submitted (shared).
ALTER TABLE network_applications ADD COLUMN draft jsonb, ADD COLUMN draft_step text;

-- +goose Down
ALTER TABLE network_applications DROP COLUMN draft_step, DROP COLUMN draft;
