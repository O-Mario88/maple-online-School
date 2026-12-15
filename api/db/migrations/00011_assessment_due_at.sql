-- +goose Up
-- When an assignment is due. Optional: a teacher may set open-ended work. Learners' lists sort by it
-- and their home shows what is due next.
ALTER TABLE assessments_assessment ADD COLUMN due_at timestamptz;

-- +goose Down
ALTER TABLE assessments_assessment DROP COLUMN due_at;
