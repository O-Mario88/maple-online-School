-- +goose Up
-- A teacher writes a lesson's quick check (audit of 24 December 2026, F-05): the learning outcome it looks at, and who
-- wrote it. A learner may answer again once they have read why, so what they knew at first is kept beside it.
ALTER TABLE lesson_quick_checks
    ADD COLUMN outcome_id bigint REFERENCES curriculum_topiccompetency(id) ON DELETE SET NULL,
    ADD COLUMN written_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN written_at timestamptz;
CREATE INDEX lesson_quick_checks_outcome ON lesson_quick_checks (outcome_id) WHERE outcome_id IS NOT NULL;
CREATE INDEX lesson_quick_checks_written_by ON lesson_quick_checks (written_by) WHERE written_by IS NOT NULL;
-- Not known for answers given before this.
ALTER TABLE lesson_quick_check_answers ADD COLUMN first_correct boolean;

-- +goose Down
ALTER TABLE lesson_quick_check_answers DROP COLUMN first_correct;
ALTER TABLE lesson_quick_checks
    DROP COLUMN written_at,
    DROP COLUMN written_by,
    DROP COLUMN outcome_id;
