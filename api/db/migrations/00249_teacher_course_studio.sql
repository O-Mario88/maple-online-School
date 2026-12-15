-- +goose Up
-- Teacher › Studio: a draft built from Maple's curriculum keeps the subject and class level it came from, and each
-- lesson the topic it was built from, so the review can show the topic's competency.
ALTER TABLE teacher_courses ADD COLUMN subject_id bigint REFERENCES curriculum_subject(id) ON DELETE SET NULL;
ALTER TABLE teacher_courses ADD COLUMN class_level_id bigint REFERENCES curriculum_classlevel(id) ON DELETE SET NULL;
ALTER TABLE teacher_course_lessons ADD COLUMN topic_id bigint REFERENCES curriculum_topic(id) ON DELETE SET NULL;
CREATE INDEX teacher_course_lessons_topic ON teacher_course_lessons (topic_id) WHERE topic_id IS NOT NULL;

-- +goose Down
DROP INDEX teacher_course_lessons_topic;
ALTER TABLE teacher_course_lessons DROP COLUMN topic_id;
ALTER TABLE teacher_courses DROP COLUMN class_level_id;
ALTER TABLE teacher_courses DROP COLUMN subject_id;
