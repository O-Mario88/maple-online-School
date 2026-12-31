-- +goose Up
-- A study recommendation says which outcome and which piece of work it answers, and the next marked work on that outcome
-- says whether it helped (audit F-20). What it opens is a thing Maple can open for that learner, at the exact place
-- (F-18): an exercise, an earlier assignment, an activity, an earlier lesson and its recording join the kinds. Rows from
-- before keep the kinds and words they had.
ALTER TABLE study_recommendations
    ADD COLUMN competency_id bigint REFERENCES curriculum_topiccompetency (id) ON DELETE SET NULL,
    -- The work that will check it ("assignment:12", "activity:3"); empty where any fresh marked work on the outcome will.
    ADD COLUMN check_task text NOT NULL DEFAULT '',
    ADD COLUMN check_title text NOT NULL DEFAULT '';
ALTER TABLE study_recommendations DROP CONSTRAINT study_recommendations_resource_kind_check;
ALTER TABLE study_recommendations ADD CONSTRAINT study_recommendations_resource_kind_check CHECK (resource_kind IN (
    'library_item', 'past_paper', 'video', 'live_session', 'project', 'practical', 'squad', 'other',
    'exercise', 'assignment', 'activity', 'lesson', 'recording'));
CREATE INDEX study_recommendations_competency_idx ON study_recommendations (competency_id) WHERE competency_id IS NOT NULL;

ALTER TABLE study_recommendation_recipients
    -- The learner's level on the outcome when it was set, and the evidence that gave it: the work it answers.
    ADD COLUMN evidence_id bigint REFERENCES competency_evidence (id) ON DELETE SET NULL,
    ADD COLUMN before_level text NOT NULL DEFAULT '',
    -- The first fresh marked work since, how it compares, and the latest work that showed it was kept or had slipped.
    ADD COLUMN result_id bigint REFERENCES competency_evidence (id) ON DELETE SET NULL,
    ADD COLUMN result text NOT NULL DEFAULT '' CHECK (result IN ('', 'improved', 'unchanged', 'declined', 'unknown')),
    ADD COLUMN later_id bigint REFERENCES competency_evidence (id) ON DELETE SET NULL,
    ADD COLUMN slipped boolean NOT NULL DEFAULT false,
    ADD COLUMN next_check_on date,
    -- Two rounds in a row did not reach the outcome: the teacher talks with the learner and changes the plan.
    ADD COLUMN conference boolean NOT NULL DEFAULT false,
    -- Where the learner had got to before the marked work decided, to go back to if that work's mark is corrected.
    ADD COLUMN own_state text NOT NULL DEFAULT '',
    ADD COLUMN removed_because text NOT NULL DEFAULT '' CHECK (removed_because IN ('', 'mark_corrected')),
    -- The last thing its teacher was told about it, so nothing is told twice.
    ADD COLUMN told text NOT NULL DEFAULT '';

-- Each piece of evidence with the learner's own piece of work it came from, the task that work was, its title, when it was
-- handed in, and whether it is known to have been done with help. A correction changes the evidence, never the work.
CREATE VIEW competency_evidence_work AS
SELECT ev.id, ev.learner_id, ev.competency_id, ev.level, ev.source_kind, ev.source_id, ev.recorded_at, ev.superseded_at,
       CASE WHEN ev.source_kind = 'assignment' THEN 'submission:' || ev.source_id ELSE 'attempt:' || x.attempt_id END AS work,
       CASE WHEN ev.source_kind = 'assignment' THEN 'assignment:' || sub.assessment_id ELSE 'activity:' || at.activity_id END AS task,
       COALESCE(w.title, a.title, '')::text AS title,
       COALESCE(sub.submitted_at, at.submitted_at, ev.recorded_at) AS worked_at,
       COALESCE(CASE WHEN a.id IS NOT NULL THEN learning_activity_support(a.id, at.guidance_id) IN ('guided', 'light', 'structured') END, false) AS helped
FROM competency_evidence ev
LEFT JOIN assessments_submission sub ON ev.source_kind = 'assignment' AND sub.id = ev.source_id
LEFT JOIN assessments_assessment w ON w.id = sub.assessment_id
LEFT JOIN activity_assessments x ON ev.source_kind <> 'assignment' AND x.id = ev.source_id
LEFT JOIN activity_attempts at ON at.id = x.attempt_id
LEFT JOIN learning_activities a ON a.id = at.activity_id;

-- The name a learner's subject pages go by for a subject at a class level: their own class in it, else the subject of
-- their own set-up; null where they study it in neither.
-- +goose StatementBegin
CREATE FUNCTION learner_subject_key(learner bigint, level bigint, subject bigint) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        (SELECT 'class-' || c.id FROM classes_classenrollment e
         JOIN classes_class c ON c.id = e.enrolled_class_id AND c.class_level_id = level
         JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id AND s.subject_id = subject
         WHERE e.student_id = learner AND e.status = 'active' ORDER BY c.id LIMIT 1),
        (SELECT 'subject-' || subject FROM account_setups u
         WHERE u.account_id = learner AND u.class_level_id = level
           AND (EXISTS (SELECT 1 FROM account_setup_subjects x WHERE x.account_id = learner AND x.subject_id = subject)
                OR (NOT EXISTS (SELECT 1 FROM account_setup_subjects x WHERE x.account_id = learner)
                    AND EXISTS (SELECT 1 FROM curriculum_subjectcombination sc WHERE sc.class_level_id = level AND sc.subject_id = subject)))));
$$;
-- +goose StatementEnd

-- Whether something written for a class level suits a learner: it has no level, or is at or below a level they study in
-- the same curriculum; above says a level above theirs suits them too, as a challenge. A learner whose level nobody
-- recorded is not turned away.
-- +goose StatementBegin
CREATE FUNCTION learner_level_suits(learner bigint, level bigint, above boolean) RETURNS boolean LANGUAGE sql STABLE AS $$
    WITH theirs AS (
        SELECT cl.internal_canonical_grade AS grade, el.track_id
        FROM (SELECT c.class_level_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
              WHERE e.student_id = learner AND e.status = 'active' AND c.class_level_id IS NOT NULL
              UNION SELECT u.class_level_id FROM account_setups u WHERE u.account_id = learner) l
        JOIN curriculum_classlevel cl ON cl.id = l.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id)
    SELECT level IS NULL OR NOT EXISTS (SELECT 1 FROM theirs)
        OR EXISTS (SELECT 1 FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
                   JOIN theirs t ON t.track_id = el.track_id AND (above OR cl.internal_canonical_grade <= t.grade)
                   WHERE cl.id = level);
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION learner_level_suits(bigint, bigint, boolean);
DROP FUNCTION learner_subject_key(bigint, bigint, bigint);
DROP VIEW competency_evidence_work;
ALTER TABLE study_recommendation_recipients DROP COLUMN told, DROP COLUMN removed_because, DROP COLUMN own_state,
    DROP COLUMN conference, DROP COLUMN next_check_on, DROP COLUMN slipped, DROP COLUMN later_id, DROP COLUMN result,
    DROP COLUMN result_id, DROP COLUMN before_level, DROP COLUMN evidence_id;
-- The kinds from before have no word for the new ones: they go back to being named only.
UPDATE study_recommendations SET resource_kind = 'other'
WHERE resource_kind IN ('exercise', 'assignment', 'activity', 'lesson', 'recording');
ALTER TABLE study_recommendations DROP CONSTRAINT study_recommendations_resource_kind_check;
ALTER TABLE study_recommendations ADD CONSTRAINT study_recommendations_resource_kind_check CHECK (resource_kind IN (
    'library_item', 'past_paper', 'video', 'live_session', 'project', 'practical', 'squad', 'other'));
ALTER TABLE study_recommendations DROP COLUMN check_title, DROP COLUMN check_task, DROP COLUMN competency_id;
