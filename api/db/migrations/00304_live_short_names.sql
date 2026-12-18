-- +goose Up
-- A lesson's and an open class's name on a phone's schedule ("S3 Maths · Quadratics"), and a bootcamp
-- session's line under its name ("S3 CBC Double Period (80 min)"). Empty means the full name or the default.
ALTER TABLE lessons_lesson ADD COLUMN short_title text NOT NULL DEFAULT ''
    CHECK (char_length(short_title) <= 60);
ALTER TABLE open_classes ADD COLUMN short_title text NOT NULL DEFAULT ''
    CHECK (char_length(short_title) <= 60);
ALTER TABLE bootcamp_sessions ADD COLUMN detail text NOT NULL DEFAULT ''
    CHECK (char_length(detail) <= 80);

-- +goose Down
ALTER TABLE bootcamp_sessions DROP COLUMN detail;
ALTER TABLE open_classes DROP COLUMN short_title;
ALTER TABLE lessons_lesson DROP COLUMN short_title;
