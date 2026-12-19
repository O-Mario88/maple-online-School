-- +goose Up
-- School Connect's Centre step (Edwin's mockup 06, approved 19 Dec 2026): the board's fee shows as its registration
-- fee and its examination fee, as the board's notice sets them, and the selected examination names its board in full.
-- The registration part is kept; the examination part is the rest of the board's fee.
ALTER TABLE national_exam_requirements ADD COLUMN registration_fee_ugx bigint NOT NULL DEFAULT 0;
ALTER TABLE national_exam_requirements ADD CONSTRAINT national_exam_requirements_registration_fee
    CHECK (registration_fee_ugx BETWEEN 0 AND board_fee_ugx);

ALTER TABLE national_exam_types ADD COLUMN board_name text NOT NULL DEFAULT '';
UPDATE national_exam_types SET board_name = 'Uganda National Examinations Board' WHERE board = 'UNEB';

-- +goose Down
ALTER TABLE national_exam_types DROP COLUMN board_name;
ALTER TABLE national_exam_requirements DROP CONSTRAINT national_exam_requirements_registration_fee;
ALTER TABLE national_exam_requirements DROP COLUMN registration_fee_ugx;
