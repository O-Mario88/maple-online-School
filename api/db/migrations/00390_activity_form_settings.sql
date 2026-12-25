-- +goose Up
-- The rest of what the teacher's activity form says of an activity (Edwin's specification of 24 December 2026).
--
-- audience is whom the work is given to. Every activity before this went to a whole class level of the school, and
-- still does ('level'). 'class' is everyone in audience_class_id today; 'squads' and 'learners' are the chosen study
-- squads or learners of that class. opens_at is when they first meet it.
ALTER TABLE learning_activities
    ADD COLUMN purpose text NOT NULL DEFAULT 'regular' CHECK (purpose IN ('regular', 'diagnostic', 'practice', 'follow_up',
        'reassessment', 'retention', 'extension', 'examination')),
    ADD COLUMN difficulty text NOT NULL DEFAULT '' CHECK (difficulty IN ('', 'foundation', 'intermediate', 'advanced')),
    ADD COLUMN participation text NOT NULL DEFAULT 'individual' CHECK (participation IN ('individual', 'group')),
    ADD COLUMN opens_at timestamptz,
    ADD COLUMN audience text NOT NULL DEFAULT 'level' CHECK (audience IN ('level', 'class', 'squads', 'learners')),
    ADD COLUMN audience_class_id bigint REFERENCES classes_class(id) ON DELETE SET NULL,
    -- What the teacher marks against; only staff read it.
    ADD COLUMN teacher_guide jsonb CHECK (teacher_guide IS NULL OR jsonb_typeof(teacher_guide) = 'object'),
    -- One entry for each task in order: the outcome it asks for and the library item it carries.
    ADD COLUMN task_details jsonb CHECK (task_details IS NULL OR jsonb_typeof(task_details) = 'array'),
    -- The form as the teacher left it, so a half-written draft loses nothing. It decides nothing: every rule reads
    -- the columns beside it.
    ADD COLUMN form jsonb CHECK (form IS NULL OR jsonb_typeof(form) = 'object'),
    ADD CONSTRAINT learning_activities_audience_school CHECK (audience = 'level' OR origin = 'school');
CREATE INDEX learning_activities_audience_class ON learning_activities (audience_class_id) WHERE audience_class_id IS NOT NULL;

CREATE TABLE learning_activity_squads (
    activity_id bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    squad_id    bigint NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, squad_id)
);
CREATE INDEX learning_activity_squads_squad ON learning_activity_squads (squad_id);

CREATE TABLE learning_activity_learners (
    activity_id bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    learner_id  bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, learner_id)
);
CREATE INDEX learning_activity_learners_learner ON learning_activity_learners (learner_id);

-- The step of the work a criterion marks, where it marks one; the second part has its own mark already.
ALTER TABLE assessment_rubric_criteria
    ADD COLUMN part text NOT NULL DEFAULT '' CHECK (part IN ('', 'understand', 'plan', 'solve', 'reflect')),
    ADD CONSTRAINT assessment_rubric_criteria_one_part CHECK (part = '' OR NOT second_part);

-- A learner has always been shown the percentage by which a second part's figure changed; now the teacher chooses, and
-- what is already written goes on showing it.
UPDATE learning_activities SET second_part_detail = second_part_detail || '{"show_percent": true}'
WHERE jsonb_typeof(second_part_detail -> 'change') = 'object';

-- Whether an activity is given to a learner, as things stand now: whoever leaves the class or the squad stops
-- being given it, and work already begun stays theirs.
-- +goose StatementBegin
CREATE FUNCTION learning_activity_given(activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = activity AND at.learner_id = learner)
        OR EXISTS (
            SELECT 1 FROM learning_activities a
            WHERE a.id = activity
              AND CASE a.audience
                  WHEN 'level' THEN true
                  WHEN 'squads' THEN EXISTS (
                      SELECT 1 FROM learning_activity_squads r JOIN study_squad_standing_members m ON m.squad_id = r.squad_id
                      WHERE r.activity_id = a.id AND m.user_id = learner)
                  ELSE EXISTS (SELECT 1 FROM classes_classenrollment e
                               WHERE e.enrolled_class_id = a.audience_class_id AND e.student_id = learner AND e.status = 'active')
                       AND (a.audience = 'class' OR EXISTS (
                           SELECT 1 FROM learning_activity_learners r WHERE r.activity_id = a.id AND r.learner_id = learner))
              END)
$$;
-- +goose StatementEnd

-- Whether a learner meets an activity now: it is given to them and its day has come, or they have begun it. One rule
-- for every place that lists or opens activities for a learner.
-- +goose StatementBegin
CREATE FUNCTION learning_activity_reaches(activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT learning_activity_given(activity, learner)
       AND (EXISTS (SELECT 1 FROM learning_activities a WHERE a.id = activity AND (a.opens_at IS NULL OR a.opens_at <= now()))
            OR EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = activity AND at.learner_id = learner))
$$;
-- +goose StatementEnd

-- The support a piece of work was done with, as the evidence says it: the level of its guidance, and unknown where
-- none was declared or where a squad could talk about the work before it was finished, since nobody records who
-- was helped. A follow-up task has no discussion and is done without prompts.
-- +goose StatementBegin
CREATE FUNCTION learning_activity_support(activity bigint, guidance bigint) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN g.mode IN ('guided', 'light', 'structured') THEN g.mode
                WHEN a.follow_up_only THEN coalesce(g.mode, 'independent')
                WHEN a.discussion = 'open' OR (a.discussion <> 'closed' AND a.second_part_detail @> '{"squad_before": true}') THEN 'unknown'
                ELSE coalesce(g.mode, 'unknown') END
    FROM learning_activities a LEFT JOIN activity_guidance g ON g.id = guidance
    WHERE a.id = activity
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION learning_activity_support(bigint, bigint);
DROP FUNCTION learning_activity_reaches(bigint, bigint);
DROP FUNCTION learning_activity_given(bigint, bigint);
ALTER TABLE assessment_rubric_criteria DROP CONSTRAINT assessment_rubric_criteria_one_part, DROP COLUMN part;
DROP TABLE learning_activity_learners;
DROP TABLE learning_activity_squads;
-- Work given to fewer than the whole level must not open to everyone when the column that says so goes.
UPDATE learning_activities SET status = 'archived' WHERE status = 'published' AND (audience <> 'level' OR opens_at > now());
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_audience_school, DROP COLUMN form, DROP COLUMN task_details,
    DROP COLUMN teacher_guide, DROP COLUMN audience_class_id, DROP COLUMN audience, DROP COLUMN opens_at,
    DROP COLUMN participation, DROP COLUMN difficulty, DROP COLUMN purpose;
