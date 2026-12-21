-- +goose Up
-- Who work set for a class space reaches: the learners who joined it by its code, and those actively enrolled in the
-- school class behind it. Every count of a space's learners reads this, so a count is always people who are there.
CREATE VIEW class_space_learners AS
SELECT m.space_id, m.student_id
FROM teacher_class_space_members m
UNION
SELECT s.id AS space_id, e.student_id
FROM teacher_class_spaces s
JOIN classes_classenrollment e ON e.enrolled_class_id = s.class_id AND e.status = 'active';

-- A count typed in beside the learners told teachers their work had reached people who weren't there.
ALTER TABLE teacher_class_spaces DROP COLUMN students_count;

-- +goose Down
ALTER TABLE teacher_class_spaces ADD COLUMN students_count int NOT NULL DEFAULT 0 CHECK (students_count >= 0);
DROP VIEW class_space_learners;
