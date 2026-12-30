-- +goose Up
-- Whose work a teacher opens (acceptance audit, A02; Edwin, 30 Dec 2026). Before, any teacher of a school could open,
-- change and assess activity work of learners they don't teach.

-- A Maple project a teacher set for a class. Whoever set it last marks the class's work on it.
CREATE TABLE project_settings (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    activity_id bigint      NOT NULL REFERENCES learning_activities (id) ON DELETE CASCADE,
    class_id    bigint      NOT NULL REFERENCES classes_class (id) ON DELETE CASCADE,
    set_by      bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    set_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (activity_id, class_id)
);
CREATE INDEX project_settings_class ON project_settings (class_id);
CREATE INDEX project_settings_teacher ON project_settings (set_by);

-- Whether a person is on a school's staff today.
-- +goose StatementBegin
CREATE FUNCTION works_at(person bigint, school bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership m
                   WHERE m.user_id = person AND m.institution_id = school AND m.status = 'active' AND m.role NOT IN ('student', 'parent'))
$$;
-- +goose StatementEnd

-- Whether a teacher on a school's staff teaches a class there in a subject: it is their subject class; the timetable gives them the subject there;
-- or it is a class without a subject of its own, they are its teacher, and the timetable gives the subject to nobody else.
-- +goose StatementBegin
CREATE FUNCTION teaches_class_subject(teacher bigint, class bigint, subject bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM classes_class c LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
        WHERE c.id = class
          AND works_at(teacher, c.institution_id)
          AND ((c.teacher_id = teacher
                AND (i.subject_id = subject
                     OR (i.subject_id IS NULL AND NOT EXISTS (
                         SELECT 1 FROM scheduling_timetableslot o WHERE o.assigned_class_id = c.id AND o.subject_id = subject
                            AND o.is_active AND NOT o.is_draft AND o.teacher_id <> teacher))))
               OR EXISTS (SELECT 1 FROM scheduling_timetableslot t WHERE t.assigned_class_id = c.id AND t.teacher_id = teacher
                             AND t.subject_id = subject AND t.is_active AND NOT t.is_draft)))
$$;
-- +goose StatementEnd

-- Whether a teacher teaches a learner a subject, in a class the learner has a place in today.
-- +goose StatementBegin
CREATE FUNCTION teaches_learner_subject(teacher bigint, learner bigint, subject bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM classes_classenrollment e
                   WHERE e.student_id = learner AND e.status = 'active' AND teaches_class_subject(teacher, e.enrolled_class_id, subject))
$$;
-- +goose StatementEnd

-- Whether a teacher teaches the class a school's activity or exercise is for: the class it was given to, else a class of
-- its level and subject at the school.
-- +goose StatementBegin
CREATE FUNCTION teaches_level_subject(teacher bigint, school bigint, class_level bigint, subject bigint, only_class bigint)
RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN only_class IS NOT NULL THEN teaches_class_subject(teacher, only_class, subject)
                ELSE EXISTS (SELECT 1 FROM classes_class c WHERE c.institution_id = school AND c.class_level_id = class_level
                             AND teaches_class_subject(teacher, c.id, subject)) END
$$;
-- +goose StatementEnd

-- Whether a teacher marks a learner's work on a project. A school's project is marked by the teacher who created it. A
-- project Maple wrote is marked by the teacher who set it for the learner's class; where none did, by the teacher who
-- teaches the learner its subject, or, for a learner in no school, one who has set them work in it.
-- +goose StatementBegin
CREATE FUNCTION marks_project_of(teacher bigint, activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT CASE
        WHEN a.origin = 'school' THEN a.created_by IS NOT NULL AND a.created_by = teacher
        WHEN s.set_by IS NOT NULL THEN s.set_by = teacher
        WHEN EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = learner AND m.status = 'active')
            THEN teaches_learner_subject(teacher, learner, a.subject_id)
        ELSE EXISTS (SELECT 1 FROM assessments_submission sub
                     JOIN assessments_assessment asm ON asm.id = sub.assessment_id
                     JOIN curriculum_topic tp ON tp.id = asm.topic_id
                     WHERE sub.student_id = learner AND asm.created_by_id = teacher
                       AND tp.subject_id = a.subject_id AND tp.class_level_id = a.class_level_id)
        END
    FROM learning_activities a
    LEFT JOIN LATERAL (
        SELECT p.set_by FROM project_settings p
        JOIN classes_class c ON c.id = p.class_id
        JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = learner AND e.status = 'active'
        -- One who has left the school marks nothing there any more.
        WHERE p.activity_id = a.id AND works_at(p.set_by, c.institution_id)
        ORDER BY p.set_at DESC, p.id DESC LIMIT 1) s ON true
    WHERE a.id = activity
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION marks_project_of(bigint, bigint, bigint);
DROP FUNCTION teaches_level_subject(bigint, bigint, bigint, bigint, bigint);
DROP FUNCTION teaches_learner_subject(bigint, bigint, bigint);
DROP FUNCTION teaches_class_subject(bigint, bigint, bigint);
DROP FUNCTION works_at(bigint, bigint);
DROP TABLE project_settings;
