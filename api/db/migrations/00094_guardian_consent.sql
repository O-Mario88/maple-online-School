-- +goose Up
-- A learner under 18 who signs up alone waits for a parent or guardian (accounts_user.guardian_status = 'pending').
-- They name a guardian's email; Maple emails a private link to /consent, and the guardian agrees or declines without
-- signing in. Only a hash of each token is kept. Asking again replaces the open link. A link lasts seven days and is
-- used once; the row keeps who decided, what and when, and the consent text's version.
CREATE TABLE guardian_consent_requests (
    id             bigserial PRIMARY KEY,
    learner_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    guardian_email text        NOT NULL,
    message        text        NOT NULL DEFAULT '',
    token_hash     bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    expires_at     timestamptz NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    replaced_at    timestamptz,
    decided_at     timestamptz,
    decision       text        CHECK (decision IN ('approved', 'declined')),
    guardian_name  text        NOT NULL DEFAULT '',
    terms_version  text        NOT NULL DEFAULT '',
    CHECK (expires_at > created_at),
    CHECK ((decision IS NULL) = (decided_at IS NULL))
);
CREATE INDEX guardian_consent_requests_learner_idx ON guardian_consent_requests (learner_id, created_at DESC);

-- +goose Down
DROP TABLE guardian_consent_requests;
