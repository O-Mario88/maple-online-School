-- +goose Up
-- A mark changed after a class's term was approved takes the approvals back (acceptance audit of 30 December 2026, A04).
-- Each approval taken back is kept, with when and by whose change, and the step may then be signed again.
ALTER TABLE school_report_signoffs
    ADD COLUMN reopened_at timestamptz,
    ADD COLUMN reopened_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    DROP CONSTRAINT school_report_signoffs_class_id_term_id_step_key;
CREATE UNIQUE INDEX school_report_signoffs_in_force ON school_report_signoffs (class_id, term_id, step) WHERE reopened_at IS NULL;
CREATE INDEX school_report_signoffs_class ON school_report_signoffs (class_id, term_id);
CREATE INDEX school_report_signoffs_reopened_by ON school_report_signoffs (reopened_by);

-- What a card was published with besides its marks: the patrons' words and the construct records (A89). Null on a card
-- published before today, which reads them as they stood by the day it went out.
ALTER TABLE grading_reportcard ADD COLUMN kept jsonb;
ALTER TABLE school_report_card_editions ADD COLUMN kept jsonb;

-- +goose Down
ALTER TABLE school_report_card_editions DROP COLUMN kept;
ALTER TABLE grading_reportcard DROP COLUMN kept;
DELETE FROM school_report_signoffs WHERE reopened_at IS NOT NULL;
DROP INDEX school_report_signoffs_reopened_by;
DROP INDEX school_report_signoffs_class;
DROP INDEX school_report_signoffs_in_force;
ALTER TABLE school_report_signoffs DROP COLUMN reopened_by, DROP COLUMN reopened_at,
    ADD CONSTRAINT school_report_signoffs_class_id_term_id_step_key UNIQUE (class_id, term_id, step);
