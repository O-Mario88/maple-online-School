-- +goose Up
-- Read-only access for the external audit firm (the audit and tax spec, Tier 3; phase 27k). One admin proposes a
-- grant to a person's account for one fiscal year, until a date; another approves it. The auditor reads that year's
-- books through /api/v1/audit/ only, never writes, and every read is logged. An admin can't be the auditor
-- (independence), and either admin can revoke a grant.
CREATE TABLE external_auditor_grants (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     bigint      NOT NULL REFERENCES accounts_user(id),
    year_start  date        NOT NULL CHECK (extract(month FROM year_start) = 7 AND extract(day FROM year_start) = 1),
    firm        text        NOT NULL CHECK (length(firm) BETWEEN 1 AND 160),
    expires_on  date        NOT NULL,
    status      text        NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Active', 'Rejected', 'Revoked')),
    proposed_by bigint      NOT NULL REFERENCES accounts_user(id),
    proposed_at timestamptz NOT NULL DEFAULT now(),
    approved_by bigint      REFERENCES accounts_user(id),
    approved_at timestamptz,
    ended_by    bigint      REFERENCES accounts_user(id),
    ended_at    timestamptz,
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((ended_by IS NULL) = (ended_at IS NULL)),
    CHECK (status <> 'Active' OR approved_by IS NOT NULL),
    CONSTRAINT external_auditor_grants_two_people CHECK (approved_by IS NULL OR approved_by <> proposed_by),
    CONSTRAINT external_auditor_grants_independent CHECK (user_id <> proposed_by AND (approved_by IS NULL OR user_id <> approved_by))
);
CREATE UNIQUE INDEX external_auditor_grants_one_open ON external_auditor_grants (user_id, year_start) WHERE status IN ('Proposed', 'Active');

CREATE TABLE external_auditor_reads (
    id       bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    grant_id bigint      NOT NULL REFERENCES external_auditor_grants(id),
    path     text        NOT NULL CHECK (length(path) <= 300),
    read_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX external_auditor_reads_grant ON external_auditor_reads (grant_id, read_at);

-- +goose Down
DROP TABLE external_auditor_reads;
DROP TABLE external_auditor_grants;
