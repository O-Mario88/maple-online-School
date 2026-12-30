-- +goose Up
-- A mark entered as classwork and an exam in a subject's own class is the subject's mark, the one Report Cards keeps
-- (acceptance audit of 25 December 2026, A69). in_parts says its two parts are to be shown; a mark entered whole has none.
ALTER TABLE grading_subjectgrade ADD COLUMN in_parts boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE grading_subjectgrade DROP COLUMN in_parts;
