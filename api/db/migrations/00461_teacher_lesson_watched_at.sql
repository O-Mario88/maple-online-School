-- +goose Up
-- When a learner reached their place in a teacher's lesson, so a place a phone sends late, after losing its connection,
-- doesn't replace one they reached since on another device. Unknown for places kept before this.
ALTER TABLE teacher_course_progress ADD COLUMN watched_at timestamptz;

-- +goose Down
ALTER TABLE teacher_course_progress DROP COLUMN watched_at;
