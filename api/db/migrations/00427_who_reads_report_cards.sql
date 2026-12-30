-- +goose Up
-- Who reads report cards and marks (acceptance audit, A03; Edwin, 30 Dec 2026). Before, everyone on a school's staff read
-- every learner's.

-- Whether a person is a learner's class teacher at a school: of their stream, else, where the school keeps no streams, of a
-- class of theirs without a subject. The same rule as reportrights.IsClassTeacher.
-- +goose StatementBegin
CREATE FUNCTION is_class_teacher_of(person bigint, learner bigint, school bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    WITH theirs AS (
        SELECT c.teacher_id, c.is_stream FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
        WHERE e.student_id = learner AND e.status = 'active' AND c.institution_id = school
          AND (c.is_stream OR c.institution_subject_id IS NULL))
    SELECT works_at(person, school)
       AND EXISTS (SELECT 1 FROM theirs WHERE teacher_id = person AND (is_stream OR NOT EXISTS (SELECT 1 FROM theirs WHERE is_stream)))
$$;
-- +goose StatementEnd

-- Whether a teacher teaches a learner anything at a school: a class the learner is in is theirs, or the timetable puts them
-- in front of it.
-- +goose StatementBegin
CREATE FUNCTION teaches_learner_at(teacher bigint, learner bigint, school bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT works_at(teacher, school) AND EXISTS (
        SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
        WHERE e.student_id = learner AND e.status = 'active' AND c.institution_id = school
          AND (c.teacher_id = teacher
               OR EXISTS (SELECT 1 FROM scheduling_timetableslot t WHERE t.assigned_class_id = c.id AND t.teacher_id = teacher
                             AND t.is_active AND NOT t.is_draft)))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION teaches_learner_at(bigint, bigint, bigint);
DROP FUNCTION is_class_teacher_of(bigint, bigint, bigint);
