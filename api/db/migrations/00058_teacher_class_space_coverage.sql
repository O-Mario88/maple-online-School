-- +goose Up
-- Track per-class curriculum coverage percentage (0-100) for the teacher Classes hub.
ALTER TABLE teacher_class_spaces
    ADD COLUMN curriculum_coverage int NOT NULL DEFAULT 0
    CHECK (curriculum_coverage >= 0 AND curriculum_coverage <= 100);

-- +goose Down
ALTER TABLE teacher_class_spaces
    DROP COLUMN curriculum_coverage;
