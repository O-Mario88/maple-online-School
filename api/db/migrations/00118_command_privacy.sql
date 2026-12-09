-- +goose Up
-- Maple Command › Security › Data Requests: what was decided on each privacy request and by whom (the note the
-- requester is given, the records kept by law on a deletion, when an export's download window closes, who verified the
-- requester and the guardian); the scope items' descriptions the review panel shows; and the schools the tenant filter
-- offers.
ALTER TABLE command_privacy_requests
    ADD COLUMN decision_note        text        NOT NULL DEFAULT '' CHECK (length(decision_note) <= 2000),
    ADD COLUMN retained             text[]      NOT NULL DEFAULT '{}',
    ADD COLUMN link_expires         timestamptz,
    ADD COLUMN decided_at           timestamptz,
    ADD COLUMN decided_by           text        NOT NULL DEFAULT '' CHECK (length(decided_by) <= 160),
    ADD COLUMN identity_verified_by text        NOT NULL DEFAULT '' CHECK (length(identity_verified_by) <= 160),
    ADD COLUMN guardian_verified_by text        NOT NULL DEFAULT '' CHECK (length(guardian_verified_by) <= 160);

CREATE TABLE command_privacy_scopes (
    item     text    PRIMARY KEY CHECK (length(item) BETWEEN 1 AND 80),
    position integer NOT NULL,
    info     text    NOT NULL CHECK (length(info) BETWEEN 1 AND 200)
);

CREATE TABLE command_privacy_tenants (
    position integer PRIMARY KEY,
    name     text    NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 120)
);

-- +goose Down
DROP TABLE command_privacy_tenants;
DROP TABLE command_privacy_scopes;
ALTER TABLE command_privacy_requests
    DROP COLUMN guardian_verified_by,
    DROP COLUMN identity_verified_by,
    DROP COLUMN decided_by,
    DROP COLUMN decided_at,
    DROP COLUMN link_expires,
    DROP COLUMN retained,
    DROP COLUMN decision_note;
