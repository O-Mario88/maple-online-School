-- +goose Up
-- Kenya's KICD strands load as topics of each grade's Kenya CBE version and their sub-strands as subtopics, through
-- the curriculum import (internal/curriculum/kicd; docs/kenya-kicd-subjects.md), never through a migration. A
-- sub-strand carries the suggested lessons KICD's design gives it. KICD notes the number may be less or more
-- depending on the context, so it is a suggestion, never a timetable; KICD gives no term or semester split.
ALTER TABLE curriculum_subtopic ADD COLUMN lessons smallint CHECK (lessons BETWEEN 1 AND 400);

-- +goose Down
ALTER TABLE curriculum_subtopic DROP COLUMN lessons;
