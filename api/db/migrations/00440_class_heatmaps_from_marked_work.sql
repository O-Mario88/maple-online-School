-- +goose Up
-- A teacher's class heatmap draws the class's own topics, learners and marked work (audit A11). A cohort of a class that
-- teaches a subject reads its learners' Skill Trees; only one of no such class keeps figures a teacher types.

-- What a topic's marked work was given while it has no score: the Skill Tree draws it, so the heatmap needs it kept.
ALTER TABLE learner_skill_mastery ADD COLUMN score_so_far numeric(6,3);

-- of_class marks the cohort Maple keeps for a class by itself; its title and term are the class's own.
ALTER TABLE teacher_cohorts ADD COLUMN of_class boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX teacher_cohorts_of_class ON teacher_cohorts (teacher_id, class_id) WHERE of_class;

-- Who is on a cohort's heatmap, and whether its figures come from marked work. A class that is no longer the teacher's
-- leaves both.
CREATE VIEW teacher_cohort_sources AS
SELECT c.id AS cohort_id, k.id AS class_id, k.class_level_id, i.subject_id, k.title::text AS class_title, k.institution_id,
       (i.subject_id IS NOT NULL AND NOT k.is_stream) AS recorded
FROM teacher_cohorts c
JOIN classes_class k ON k.id = c.class_id AND k.teacher_id = c.teacher_id
LEFT JOIN institutions_institutionsubject i ON i.id = k.institution_subject_id;

CREATE VIEW teacher_cohort_learners AS
SELECT s.cohort_id, e.student_id
FROM teacher_cohort_sources s
JOIN classes_classenrollment e ON e.enrolled_class_id = s.class_id AND e.status = 'active'
UNION
SELECT m.cohort_id, m.student_id
FROM teacher_cohort_students m
WHERE NOT EXISTS (SELECT 1 FROM teacher_cohort_sources s WHERE s.cohort_id = m.cohort_id AND s.recorded);

-- Work out once more the learners whose marked work has no score yet, so that what it was given is kept.
INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id)
SELECT 'evidence-' || m.learner_id, 'evidence_changed', m.learner_id, ''
FROM (SELECT DISTINCT learner_id FROM learner_skill_mastery WHERE status <> 'not_yet_assessed') m
ON CONFLICT (event_id) DO NOTHING;

-- The curricula a teacher works in when no school says: their country's, or every one Maple teaches where it has none.
-- +goose StatementBegin
CREATE FUNCTION teacher_tracks(teacher bigint) RETURNS SETOF bigint LANGUAGE sql STABLE AS $$
    WITH taught AS (
        SELECT DISTINCT e.track_id FROM curriculum_classlevel v JOIN curriculum_educationlevel e ON e.id = v.level_id WHERE v.offered
    ), home AS (
        SELECT t.id FROM taught
        JOIN curriculum_curriculumtrack t ON t.id = taught.track_id
        JOIN curriculum_country c ON c.id = t.country_id
        JOIN accounts_user u ON u.id = teacher AND u.country_code = c.code
    )
    SELECT id FROM home
    UNION ALL
    SELECT track_id FROM taught WHERE NOT EXISTS (SELECT 1 FROM home)
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION teacher_tracks(bigint);
DELETE FROM analytics_processing_events WHERE event_type = 'evidence_changed';
DROP VIEW teacher_cohort_learners;
DROP VIEW teacher_cohort_sources;
DROP INDEX teacher_cohorts_of_class;
ALTER TABLE teacher_cohorts DROP COLUMN of_class;
ALTER TABLE learner_skill_mastery DROP COLUMN score_so_far;
