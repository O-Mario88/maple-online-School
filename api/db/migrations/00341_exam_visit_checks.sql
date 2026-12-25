-- +goose Up
-- School Connect's visit in person (Edwin's mockup 17, approved 19 Dec 2026): what the centre checked when the candidate
-- came with their original documents. A visit moved to another day keeps what was seen, and is checked in again.
CREATE TABLE exam_visit_checks (
    application_id bigint PRIMARY KEY REFERENCES exam_registration_applications(id) ON DELETE CASCADE,
    checked_in_at timestamptz,
    checked_in_by bigint REFERENCES accounts_user(id),
    -- The documents whose originals were seen, by their key in the sitting's requirements.
    originals text[] NOT NULL DEFAULT '{}',
    identity_matched_at timestamptz,
    identity_matched_by bigint REFERENCES accounts_user(id),
    -- The signature as drawn: lines of x, y pairs on a sheet 600 wide and 240 high.
    signature jsonb CHECK (signature IS NULL OR jsonb_typeof(signature) = 'array'),
    signed_name text NOT NULL DEFAULT '',
    signed_relationship text NOT NULL DEFAULT '',
    signed_at timestamptz,
    witnessed_by bigint REFERENCES accounts_user(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((checked_in_at IS NULL) = (checked_in_by IS NULL)),
    CHECK ((identity_matched_at IS NULL) = (identity_matched_by IS NULL)),
    CHECK ((signature IS NULL) = (signed_at IS NULL) AND (signature IS NULL) = (witnessed_by IS NULL)),
    CHECK (signature IS NULL OR length(btrim(signed_name)) > 0)
);

-- The date on the board's evidence of official registration.
ALTER TABLE exam_registration_applications ADD COLUMN evidence_on date;

-- +goose Down
ALTER TABLE exam_registration_applications DROP COLUMN evidence_on;
DROP TABLE exam_visit_checks;
