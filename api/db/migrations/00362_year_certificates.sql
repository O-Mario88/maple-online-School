-- +goose Up
-- An independent learner's year-end certificate of completion (Edwin, 23 Dec 2026): one per learner, class level and
-- year, issued by Maple once the year is complete.
ALTER TABLE certificates
    ADD COLUMN class_level_id bigint REFERENCES curriculum_classlevel(id) ON DELETE SET NULL,
    ADD COLUMN year smallint CHECK (year BETWEEN 2000 AND 2100);
CREATE UNIQUE INDEX certificates_one_per_year ON certificates (holder_id, class_level_id, year) WHERE year IS NOT NULL;

-- +goose Down
DROP INDEX certificates_one_per_year;
ALTER TABLE certificates DROP COLUMN year, DROP COLUMN class_level_id;
