-- +goose Up
-- Finance permission profiles (spec part O §62): a school gives its staff profiles such as Bursar, Accountant,
-- Cashier or Auditor, and may change what each profile allows. Until a school gives anyone a profile its finance
-- rights follow the school roles as before; once it has, only profiles grant rights (internal/finaccess).
CREATE TABLE fin_staff (
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id),
    user_id    bigint      NOT NULL REFERENCES accounts_user(id),
    profile    text        NOT NULL CHECK (profile IN ('director', 'finance_manager', 'accountant', 'bursar', 'cashier', 'approver', 'auditor')),
    granted_by bigint      REFERENCES accounts_user(id),
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, user_id, profile)
);
CREATE INDEX fin_staff_user ON fin_staff (user_id);

-- A school's own version of a profile; a profile without a row allows its defaults.
CREATE TABLE fin_profile_rights (
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id),
    profile    text        NOT NULL CHECK (profile IN ('director', 'finance_manager', 'accountant', 'bursar', 'cashier', 'approver', 'auditor')),
    rights     text[]      NOT NULL,
    updated_by bigint      REFERENCES accounts_user(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, profile)
);

-- +goose Down
DROP TABLE fin_profile_rights;
DROP TABLE fin_staff;
