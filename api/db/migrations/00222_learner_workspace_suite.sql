-- +goose Up
-- Learner Portal Complete Workspace Suite (assignment work, feedback, passport, projects, shorts, squads)

CREATE TABLE IF NOT EXISTS learner_workspace_modules (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    module_key      TEXT NOT NULL,
    payload_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (learner_user_id, module_key)
);

CREATE TABLE IF NOT EXISTS learner_work_submissions (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    assignment_ref  TEXT NOT NULL,
    response_text   TEXT NOT NULL DEFAULT '',
    files_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
    status          TEXT NOT NULL DEFAULT 'submitted',
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learner_project_proposals (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    subject         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending_approval',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learner_short_flashcards (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    short_ref       TEXT NOT NULL,
    title           TEXT NOT NULL,
    subject         TEXT NOT NULL DEFAULT '',
    saved_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (learner_user_id, short_ref)
);

CREATE TABLE IF NOT EXISTS learner_squad_messages (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    squad_id        TEXT NOT NULL,
    sender_name     TEXT NOT NULL,
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS learner_squad_messages;
DROP TABLE IF EXISTS learner_short_flashcards;
DROP TABLE IF EXISTS learner_project_proposals;
DROP TABLE IF EXISTS learner_work_submissions;
DROP TABLE IF EXISTS learner_workspace_modules;
