-- +goose Up
-- A subject's class (Biology S1) knows the grade stream it was made for, so a school sees who teaches each subject to
-- each stream and a learner put in the stream can join its subject classes. Classes made before this have none: their
-- stream is read from their learners when they all share one.
ALTER TABLE classes_class ADD COLUMN stream_id bigint REFERENCES classes_class (id) ON DELETE SET NULL;
ALTER TABLE classes_class ADD CONSTRAINT classes_class_stream_is_not_of_a_stream CHECK (stream_id IS NULL OR NOT is_stream);
CREATE INDEX classes_class_of_stream ON classes_class (stream_id) WHERE stream_id IS NOT NULL;

-- +goose Down
DROP INDEX classes_class_of_stream;
ALTER TABLE classes_class DROP COLUMN stream_id;
