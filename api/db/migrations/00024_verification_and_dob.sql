-- +goose Up
-- T-11 (SP-004): verification state for teachers, school founders and schools.
-- T-14 (SP-003): store date_of_birth and guardian_status on accounts_user.
ALTER TABLE accounts_user
    ADD COLUMN IF NOT EXISTS verified_at timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS verified_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS date_of_birth date,
    ADD COLUMN IF NOT EXISTS guardian_status text NOT NULL DEFAULT 'not_required'
        CHECK (guardian_status IN ('not_required', 'pending', 'approved'));

ALTER TABLE institutions_institution
    ADD COLUMN IF NOT EXISTS verified_at timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS verified_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE institutions_institution
    DROP COLUMN IF EXISTS verified_by,
    DROP COLUMN IF EXISTS verified_at;

ALTER TABLE accounts_user
    DROP COLUMN IF EXISTS guardian_status,
    DROP COLUMN IF EXISTS date_of_birth,
    DROP COLUMN IF EXISTS verified_by,
    DROP COLUMN IF EXISTS verified_at;
