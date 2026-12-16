-- +goose Up
-- Teacher › Course editor: a video block's poster, the course image the editor and the lesson show before it plays.
ALTER TABLE teacher_course_blocks ADD COLUMN poster_file_id bigint REFERENCES teacher_course_resources(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE teacher_course_blocks DROP COLUMN poster_file_id;
