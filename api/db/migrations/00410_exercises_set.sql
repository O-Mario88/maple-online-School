-- +goose Up
-- An exercise set as work (audit of 24 December 2026, F-23). Setting one is a study recommendation, so it is in the
-- learner's plan with its due date. This says who it was set for, lets each question practise its own outcome, and keeps
-- how a try went on each outcome.
ALTER TABLE study_recommendations
    -- The class or squad it was set for as a whole; both null where the teacher chose the learners.
    ADD COLUMN class_id bigint REFERENCES classes_class (id) ON DELETE SET NULL,
    ADD COLUMN squad_id bigint REFERENCES study_squads (id) ON DELETE SET NULL,
    DROP CONSTRAINT study_recommendations_purpose_check,
    ADD CONSTRAINT study_recommendations_purpose_check
        CHECK (purpose IN ('support', 'consolidation', 'challenge', 'exam_practice', 'diagnostic'));
CREATE INDEX study_recommendations_class ON study_recommendations (class_id) WHERE class_id IS NOT NULL;
CREATE INDEX study_recommendations_squad ON study_recommendations (squad_id) WHERE squad_id IS NOT NULL;

-- The outcome a question practises, null for the exercise's own.
ALTER TABLE exercise_questions ADD COLUMN outcome_id bigint REFERENCES curriculum_topiccompetency (id) ON DELETE SET NULL;
CREATE INDEX exercise_questions_outcome ON exercise_questions (outcome_id) WHERE outcome_id IS NOT NULL;

-- Whether a try was the diagnostic a teacher set: it shows where the learner starts, and is no evidence of what they
-- have learned since.
ALTER TABLE exercise_attempts ADD COLUMN diagnostic boolean NOT NULL DEFAULT false;

-- A try's marks on each outcome its questions practise. Tries from before have none, and are read by the exercise's own.
CREATE TABLE exercise_attempt_outcomes (
    attempt_id bigint NOT NULL REFERENCES exercise_attempts (id) ON DELETE CASCADE,
    outcome_id bigint NOT NULL REFERENCES curriculum_topiccompetency (id) ON DELETE CASCADE,
    marks      smallint NOT NULL CHECK (marks >= 0),
    max_marks  smallint NOT NULL CHECK (max_marks > 0),
    PRIMARY KEY (attempt_id, outcome_id),
    CHECK (marks <= max_marks)
);
CREATE INDEX exercise_attempt_outcomes_outcome ON exercise_attempt_outcomes (outcome_id);

-- +goose Down
DROP TABLE exercise_attempt_outcomes;
ALTER TABLE exercise_attempts DROP COLUMN diagnostic;
ALTER TABLE exercise_questions DROP COLUMN outcome_id;
UPDATE study_recommendations SET purpose = 'support' WHERE purpose = 'diagnostic';
ALTER TABLE study_recommendations
    DROP COLUMN class_id,
    DROP COLUMN squad_id,
    DROP CONSTRAINT study_recommendations_purpose_check,
    ADD CONSTRAINT study_recommendations_purpose_check
        CHECK (purpose IN ('support', 'consolidation', 'challenge', 'exam_practice'));
