-- +goose Up
-- Parent claim codes (internal/family): a school's admissions staff issue a one-time code for a learner,
-- printed on the Parent Claim card; a parent who enters it links to that learner straight away, the
-- school's decision having been made when the code was issued. Only a hash of each code is stored.
CREATE TABLE parent_claim_codes (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code_hash  bytea       NOT NULL UNIQUE CHECK (length(code_hash) = 32),
    student_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    issued_by  bigint      NOT NULL REFERENCES accounts_user(id),
    issued_at  timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    claimed_by bigint      REFERENCES accounts_user(id),
    claimed_at timestamptz,
    link_id    bigint      REFERENCES parent_portal_parentstudentlink(id) ON DELETE SET NULL,
    CHECK ((claimed_by IS NULL) = (claimed_at IS NULL))
);
CREATE INDEX parent_claim_codes_student ON parent_claim_codes (student_id);

-- +goose Down
DROP TABLE parent_claim_codes;
