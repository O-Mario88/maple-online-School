-- +goose Up
-- A published course's title, description, curriculum or subject, changed by its teacher, passes Maple's quality check
-- again before learners see it (acceptance audit A54). Until then approved keeps the words that passed, which is what
-- learners are shown; it is empty while nothing waits.
ALTER TABLE teacher_courses ADD COLUMN approved jsonb;

-- +goose Down
ALTER TABLE teacher_courses DROP COLUMN approved;
