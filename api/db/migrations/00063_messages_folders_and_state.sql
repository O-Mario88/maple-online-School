-- +goose Up
-- Add conversation category (topic folder) and per-user state (starred, archived, last_read_at).
ALTER TABLE msg_threads
    ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'academic';

CREATE TABLE IF NOT EXISTS msg_thread_state (
    thread_id    bigint      NOT NULL REFERENCES msg_threads(id) ON DELETE CASCADE,
    user_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    starred      boolean     NOT NULL DEFAULT false,
    archived     boolean     NOT NULL DEFAULT false,
    last_read_at timestamptz,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (thread_id, user_id)
);

CREATE INDEX IF NOT EXISTS msg_thread_state_user_idx ON msg_thread_state (user_id, archived, starred);

-- +goose Down
DROP TABLE IF EXISTS msg_thread_state;
ALTER TABLE msg_threads DROP COLUMN IF EXISTS category;
