-- +goose Up
-- A learner's unsent answers to a piece of work, kept on Maple so they are there on any device until the work is
-- handed in. Only the learner reads them; the teacher only ever sees what is submitted (assessments_submission).
CREATE TABLE learner_work_drafts (
    assessment_id bigint      NOT NULL REFERENCES assessments_assessment (id) ON DELETE CASCADE,
    student_id    bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    answers_data  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    saved_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (assessment_id, student_id)
);
CREATE INDEX learner_work_drafts_student ON learner_work_drafts (student_id);

-- +goose Down
DROP TABLE learner_work_drafts;
