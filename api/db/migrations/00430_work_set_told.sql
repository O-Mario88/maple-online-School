-- +goose Up
-- Learners and parents are told when an activity is set, once each (acceptance audit, A23). Before, publishing an activity
-- told nobody, and an independent check opened without a word.

-- Whether an activity is work set for a learner: published by their school, or one of Maple's projects a teacher set for
-- their class; given to them, open, and in a subject they study. Maple's own library of activities is practice, not set work.
-- +goose StatementBegin
CREATE FUNCTION learning_activity_set_for(activity bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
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

CREATE TABLE learning_activity_told (
    activity_id bigint NOT NULL REFERENCES learning_activities (id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    told_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (activity_id, learner_id)
);
CREATE INDEX learning_activity_told_learner ON learning_activity_told (learner_id);

-- Work learners already have is not announced as new when its teacher next saves it.
INSERT INTO learning_activity_told (activity_id, learner_id)
SELECT DISTINCT a.id, e.student_id
FROM learning_activities a
JOIN classes_class c ON c.class_level_id = a.class_level_id AND (a.origin = 'maple' OR c.institution_id = a.institution_id)
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
WHERE a.status = 'published' AND NOT a.follow_up_only
  AND (a.origin <> 'maple' OR EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = c.id))
  AND learning_activity_set_for(a.id, e.student_id);

-- When a learner was told their independent check opened; null until then, and again when it is moved to a later day.
ALTER TABLE activity_follow_ups ADD COLUMN told_at timestamptz;
UPDATE activity_follow_ups SET told_at = now() WHERE opens_at <= now();
CREATE INDEX activity_follow_ups_to_tell ON activity_follow_ups (opens_at) WHERE told_at IS NULL AND status = 'scheduled';

-- +goose Down
DROP INDEX activity_follow_ups_to_tell;
ALTER TABLE activity_follow_ups DROP COLUMN told_at;
DROP TABLE learning_activity_told;
DROP FUNCTION learning_activity_set_for(bigint, bigint);
