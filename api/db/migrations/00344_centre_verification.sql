-- +goose Up
-- Maple Command's Centre verification (Edwin's School Connect mockup 19). Before Maple decides on a centre, someone at
-- Maple reads its registration certificate and records the board's reference and the period it is valid for. The centre
-- keeps them once approved, so it isn't asked for the certificate again while that period lasts.
ALTER TABLE exam_centre_submissions
    ADD COLUMN board_ref text NOT NULL DEFAULT '' CHECK (length(board_ref) <= 60),
    ADD COLUMN valid_from date,
    ADD COLUMN valid_until date,
    ADD COLUMN checked_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    ADD COLUMN checked_at timestamptz,
    ADD CONSTRAINT exam_centre_submissions_checked CHECK (
        num_nulls(checked_at, valid_from, valid_until) IN (0, 3) AND (checked_at IS NULL) = (board_ref = '') AND valid_until > valid_from);

ALTER TABLE network_exam_centres
    ADD COLUMN board_ref text NOT NULL DEFAULT '' CHECK (length(board_ref) <= 60),
    ADD COLUMN valid_from date,
    ADD COLUMN valid_until date,
    ADD CONSTRAINT network_exam_centres_certificate CHECK (
        num_nulls(valid_from, valid_until) IN (0, 2) AND (valid_from IS NULL) = (board_ref = '') AND valid_until > valid_from);

-- What waits for Maple, oldest first.
CREATE INDEX exam_centre_submissions_queue_idx ON exam_centre_submissions (submitted_at, id) WHERE status = 'submitted';
CREATE INDEX network_result_submissions_queue_idx ON network_result_submissions (submitted_at, id) WHERE decision IS NULL;
CREATE INDEX network_prospectus_submissions_queue_idx ON network_prospectus_submissions (submitted_at, id) WHERE status = 'submitted';

-- +goose Down
DROP INDEX network_prospectus_submissions_queue_idx;
DROP INDEX network_result_submissions_queue_idx;
DROP INDEX exam_centre_submissions_queue_idx;
ALTER TABLE network_exam_centres DROP CONSTRAINT network_exam_centres_certificate, DROP COLUMN valid_until, DROP COLUMN valid_from, DROP COLUMN board_ref;
ALTER TABLE exam_centre_submissions DROP CONSTRAINT exam_centre_submissions_checked, DROP COLUMN checked_at, DROP COLUMN checked_by,
    DROP COLUMN valid_until, DROP COLUMN valid_from, DROP COLUMN board_ref;
