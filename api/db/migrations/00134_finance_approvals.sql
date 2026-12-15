-- +goose Up
-- Maker-checker (spec part O §63). A school's finance settings hold its approval threshold: with one set, a journal
-- entry at or above it is posted only after someone other than its writer approves it, and no one approves a bill
-- they raised. Without one, approvals stay off as before.
CREATE TABLE fin_settings (
    school_id                bigint      PRIMARY KEY REFERENCES institutions_institution(id),
    approval_threshold_minor bigint      CHECK (approval_threshold_minor > 0),
    updated_by               bigint      REFERENCES accounts_user(id),
    updated_at               timestamptz NOT NULL DEFAULT now()
);

-- An entry's approval, or why it was sent back. Changing a draft clears both.
ALTER TABLE fin_manual_entries
    ADD COLUMN approved_by bigint      REFERENCES accounts_user(id),
    ADD COLUMN approved_at timestamptz,
    ADD COLUMN rejected_by bigint      REFERENCES accounts_user(id),
    ADD COLUMN rejected_at timestamptz,
    ADD COLUMN rejection   text        NOT NULL DEFAULT '' CHECK (length(rejection) <= 300);

-- +goose Down
ALTER TABLE fin_manual_entries
    DROP COLUMN rejection, DROP COLUMN rejected_at, DROP COLUMN rejected_by, DROP COLUMN approved_at, DROP COLUMN approved_by;
DROP TABLE fin_settings;
