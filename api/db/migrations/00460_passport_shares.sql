-- +goose Up
-- The links a learner makes to share their Learning Passport (acceptance audit A100). Only the link's hash is kept, so
-- the database can't open one, and each stops opening after a month.
CREATE TABLE passport_shares (
    token_hash bytea       PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    learner_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX passport_shares_learner ON passport_shares (learner_id);

-- +goose Down
DROP TABLE passport_shares;
