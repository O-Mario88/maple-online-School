-- +goose Up
-- Maple's strict finance policy (institutional roles spec §6–7), replacing the configurable profiles of 00133.
-- Finance positions are now the Director (oversight), the Bursar/Accountant (the only operating role), and the
-- Assistant Bursar and Accounts Clerk templates, which grant nothing. Schools no longer customise what a position
-- allows. Existing finance managers and accountants become the school's bursar; cashiers, approvers and auditors lose
-- their finance access, and the school re-assigns it under the new policy.
INSERT INTO fin_staff (school_id, user_id, profile, granted_by, granted_at)
SELECT school_id, user_id, 'bursar', granted_by, granted_at FROM fin_staff WHERE profile IN ('finance_manager', 'accountant')
ON CONFLICT DO NOTHING;
DELETE FROM fin_staff WHERE profile NOT IN ('director', 'bursar');
ALTER TABLE fin_staff DROP CONSTRAINT fin_staff_profile_check;
ALTER TABLE fin_staff ADD CONSTRAINT fin_staff_profile_check
    CHECK (profile IN ('director', 'bursar', 'assistant_bursar', 'accounts_clerk'));
DROP TABLE fin_profile_rights;

-- Independent authorization (spec §7): the Director or Head Teacher records that a high-risk item may go ahead, such as
-- a refund, a large bill, a large fee discount or reopening a period. Recording it changes no accounting record; the
-- Bursar then executes the item, which Maple refuses without an authorization nobody has used yet. An authorization
-- is never changed or deleted.
CREATE TABLE fin_authorizations (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id     bigint      NOT NULL REFERENCES institutions_institution(id),
    object        text        NOT NULL CHECK (object IN ('bill', 'payment', 'invoice', 'period')),
    object_id     bigint      NOT NULL,
    note          text        NOT NULL CHECK (length(note) BETWEEN 5 AND 300),
    authorized_by bigint      NOT NULL REFERENCES accounts_user(id),
    authorized_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_authorizations_object ON fin_authorizations (school_id, object, object_id);
CREATE TRIGGER fin_authorizations_immutable BEFORE UPDATE OR DELETE ON fin_authorizations
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- Each authorization lets one action through, once.
CREATE TABLE fin_authorization_uses (
    authorization_id bigint      PRIMARY KEY REFERENCES fin_authorizations(id),
    action           text        NOT NULL,
    used_by          bigint      REFERENCES accounts_user(id),
    used_at          timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER fin_authorization_uses_immutable BEFORE UPDATE OR DELETE ON fin_authorization_uses
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE fin_authorization_uses;
DROP TABLE fin_authorizations;
CREATE TABLE fin_profile_rights (
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id),
    profile    text        NOT NULL CHECK (profile IN ('director', 'finance_manager', 'accountant', 'bursar', 'cashier', 'approver', 'auditor')),
    rights     text[]      NOT NULL,
    updated_by bigint      REFERENCES accounts_user(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, profile)
);
DELETE FROM fin_staff WHERE profile IN ('assistant_bursar', 'accounts_clerk');
ALTER TABLE fin_staff DROP CONSTRAINT fin_staff_profile_check;
ALTER TABLE fin_staff ADD CONSTRAINT fin_staff_profile_check
    CHECK (profile IN ('director', 'finance_manager', 'accountant', 'bursar', 'cashier', 'approver', 'auditor'));
