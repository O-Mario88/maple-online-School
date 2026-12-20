-- +goose Up
-- Stores real learner file uploads, camera-captured handwritten scan photos, and recorded
-- viva voice note audio blobs for assignments directly in Postgres.

CREATE TABLE IF NOT EXISTS learner_assignment_uploads (
    id              BIGSERIAL PRIMARY KEY,
    brief_id        BIGINT NOT NULL REFERENCES learner_assignment_briefs(id) ON DELETE CASCADE,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind            TEXT NOT NULL DEFAULT 'file',
    filename        TEXT NOT NULL,
    content_type    TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes      BIGINT NOT NULL DEFAULT 0,
    duration_secs   INT NOT NULL DEFAULT 0,
    bytes           BYTEA NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learner_assignment_uploads_brief
    ON learner_assignment_uploads (brief_id, learner_user_id, created_at ASC);

-- +goose Down
DROP INDEX IF EXISTS idx_learner_assignment_uploads_brief;
DROP TABLE IF EXISTS learner_assignment_uploads;
