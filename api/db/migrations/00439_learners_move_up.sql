-- +goose Up
-- At the end of a school's year each learner goes to the next class, stays, or leaves (audit A71). A learner is decided
-- once a year; the class they left keeps the record that they were in it.
CREATE TABLE learner_year_moves (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id     bigint NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    learner_id    bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    year_id       bigint NOT NULL REFERENCES school_academic_years(id) ON DELETE CASCADE,
    outcome       text NOT NULL CHECK (outcome IN ('up', 'stay', 'leave')),
    from_class_id bigint REFERENCES classes_class(id) ON DELETE SET NULL,
    to_class_id   bigint REFERENCES classes_class(id) ON DELETE SET NULL,
    average       numeric(5, 2),
    -- When the year's last term was closed: what the new class was set before then was last year's.
    year_closed   timestamptz NOT NULL,
    decided_by    bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    decided_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, year_id, learner_id)
);
CREATE INDEX learner_year_moves_learner ON learner_year_moves (learner_id, decided_at DESC);
CREATE INDEX learner_year_moves_year ON learner_year_moves (year_id);
CREATE INDEX learner_year_moves_from ON learner_year_moves (from_class_id) WHERE from_class_id IS NOT NULL;
CREATE INDEX learner_year_moves_to ON learner_year_moves (to_class_id) WHERE to_class_id IS NOT NULL;
CREATE INDEX learner_year_moves_by ON learner_year_moves (decided_by) WHERE decided_by IS NOT NULL;

-- Whether work of a school's was over, or was set with no last day, before the year closed that a learner moved up from.
-- That is last year's work of the class they are in now, which they were never set.
-- +goose StatementBegin
CREATE FUNCTION before_moving_up(learner bigint, school bigint, at timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM learner_year_moves y
                   WHERE y.learner_id = learner AND y.school_id = school AND y.outcome = 'up' AND at < y.year_closed)
$$;
-- +goose StatementEnd

-- The assignments that are learners' to see: what is set for a class they are in or a class space they joined, and
-- what they have handed in, wherever they are now.
-- +goose StatementBegin
CREATE FUNCTION learner_work(learners bigint[]) RETURNS TABLE (assessment_id bigint) LANGUAGE sql STABLE AS $$
    SELECT t.assessment_id
      FROM classes_classenrollment e
      JOIN classes_class c ON c.id = e.enrolled_class_id
      LEFT JOIN teacher_class_spaces s ON s.class_id = c.id
      JOIN assessment_classes t ON t.class_id = c.id OR t.space_id = s.id
      JOIN assessments_assessment a ON a.id = t.assessment_id
     WHERE e.student_id = ANY(learners) AND e.status = 'active'
       AND NOT before_moving_up(e.student_id, c.institution_id, COALESCE(a.due_at, a.created_at))
    UNION
    SELECT t.assessment_id FROM teacher_class_space_members m JOIN assessment_classes t ON t.space_id = m.space_id
     WHERE m.student_id = ANY(learners)
    UNION
    SELECT b.assessment_id FROM assessments_submission b WHERE b.student_id = ANY(learners)
$$;
-- +goose StatementEnd

-- An activity of the school's that was over before they moved up isn't set for them either.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION learning_activity_set_for(activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM learning_activities a
        WHERE a.id = activity AND a.status = 'published' AND NOT a.follow_up_only
          AND NOT before_moving_up(learner, a.institution_id, COALESCE(a.due_at, a.published_at, a.created_at))
          AND EXISTS (
              SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
              WHERE e.student_id = learner AND e.status = 'active'
                AND CASE a.origin WHEN 'maple' THEN EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = c.id)
                                  ELSE c.institution_id = a.institution_id END)
          AND learning_activity_reaches(a.id, learner)
          AND learner_subject_key(learner, a.class_level_id, a.subject_id) IS NOT NULL)
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION learning_activity_set_for(activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM learning_activities a
        WHERE a.id = activity AND a.status = 'published' AND NOT a.follow_up_only
          AND EXISTS (
              SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
              WHERE e.student_id = learner AND e.status = 'active'
                AND CASE a.origin WHEN 'maple' THEN EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = c.id)
                                  ELSE c.institution_id = a.institution_id END)
          AND learning_activity_reaches(a.id, learner)
          AND learner_subject_key(learner, a.class_level_id, a.subject_id) IS NOT NULL)
$$;
-- +goose StatementEnd
DROP FUNCTION learner_work(bigint[]);
DROP FUNCTION before_moving_up(bigint, bigint, timestamptz);
DROP TABLE learner_year_moves;
