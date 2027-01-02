-- +goose Up
-- A Short's own video, and what its card writes on the chalkboard until one is played. A Short with no video yet says so.
ALTER TABLE maple_shorts ADD COLUMN video_url text, ADD COLUMN board text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE maple_shorts DROP COLUMN video_url, DROP COLUMN board;
