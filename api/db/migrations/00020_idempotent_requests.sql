-- +goose Up
-- The first answer to each POST sent with an Idempotency-Key, so a second press, a double-click or a
-- retry after a lost reply gets that answer back instead of creating the record again
-- (internal/idempotency). One row per person and key; status is NULL while the first request runs.

CREATE TABLE idempotent_requests (
    user_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    key          text        NOT NULL CHECK (length(key) BETWEEN 1 AND 255),
    route        text        NOT NULL,
    request_hash bytea       NOT NULL,
    status       int         CHECK (status BETWEEN 200 AND 299),
    content_type text        NOT NULL DEFAULT '',
    body         bytea       NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, key)
);
CREATE INDEX idempotent_requests_created ON idempotent_requests (created_at);

-- +goose Down
DROP TABLE idempotent_requests;
