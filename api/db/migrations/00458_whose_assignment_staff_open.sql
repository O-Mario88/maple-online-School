-- +goose Up
-- Whose assignment a member of staff opens (acceptance audit A87): their own; as a leader, any set by their school's
-- teachers; and one set for a class they teach its subject. Before, any teacher read every assignment of the school,
-- every hand-in and every mark. Given a learner, it is that learner's work: they are in the class, or at the leader's school.
-- +goose StatementBegin
CREATE FUNCTION staff_opens_assessment(person bigint, work_id bigint, learner bigint, leader_roles text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM assessments_assessment a LEFT JOIN curriculum_topic tp ON tp.id = a.topic_id
        WHERE a.id = work_id AND (
            a.created_by_id = person
            OR EXISTS (SELECT 1 FROM institutions_institutionmembership l
                       JOIN institutions_institutionmembership m ON m.institution_id = l.institution_id AND m.user_id = a.created_by_id AND m.status = 'active'
                       WHERE l.user_id = person AND l.status = 'active' AND l.role = ANY(leader_roles)
                         AND (learner IS NULL OR EXISTS (SELECT 1 FROM institutions_institutionmembership s
                              WHERE s.user_id = learner AND s.institution_id = l.institution_id AND s.status = 'active')))
            OR EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces sp ON sp.id = t.space_id
                       JOIN classes_class c ON c.id = COALESCE(t.class_id, sp.class_id)
                       LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
                       WHERE t.assessment_id = a.id
                         AND CASE WHEN COALESCE(tp.subject_id, i.subject_id) IS NULL THEN c.teacher_id = person AND works_at(person, c.institution_id)
                                  ELSE teaches_class_subject(person, c.id, COALESCE(tp.subject_id, i.subject_id)) END
                         AND (learner IS NULL OR EXISTS (SELECT 1 FROM classes_classenrollment e
                              WHERE e.enrolled_class_id = c.id AND e.student_id = learner AND e.status = 'active')))))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION staff_opens_assessment(bigint, bigint, bigint, text[]);
