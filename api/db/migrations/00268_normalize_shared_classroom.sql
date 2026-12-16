-- +goose Up
-- Replace shared_classroom_rooms.payload_json JSON blob with normalized relational columns and child tables.

DROP TABLE IF EXISTS shared_classroom_rooms;

CREATE TABLE IF NOT EXISTS shared_classroom_rooms (
    slug             TEXT PRIMARY KEY,
    title            TEXT NOT NULL,
    board_label      TEXT NOT NULL DEFAULT '',
    students_count   INT NOT NULL DEFAULT 0,
    teacher_name     TEXT NOT NULL DEFAULT '',
    elapsed_seconds  INT NOT NULL DEFAULT 0,
    length_seconds   INT NOT NULL DEFAULT 3600,
    stage_asset      TEXT NOT NULL DEFAULT '',
    chat_count       INT NOT NULL DEFAULT 0,
    notes_title      TEXT NOT NULL DEFAULT '',
    notes_steps      TEXT[] NOT NULL DEFAULT '{}',
    notes_key_point  TEXT NOT NULL DEFAULT '',
    notes_examples   TEXT[] NOT NULL DEFAULT '{}',
    poll_question    TEXT NOT NULL DEFAULT '',
    poll_options     TEXT[] NOT NULL DEFAULT '{}',
    poll_votes       INT[] NOT NULL DEFAULT '{}',
    recording_notice TEXT NOT NULL DEFAULT '',
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_classroom_tiles (
    id          BIGSERIAL PRIMARY KEY,
    room_slug   TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    photo_asset TEXT NOT NULL DEFAULT '',
    speaking    BOOLEAN NOT NULL DEFAULT false,
    sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shared_classroom_participants (
    id          BIGSERIAL PRIMARY KEY,
    room_slug   TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'student',
    mic_state   TEXT NOT NULL DEFAULT 'muted',
    hand_raised BOOLEAN NOT NULL DEFAULT false,
    note        TEXT NOT NULL DEFAULT '',
    photo_asset TEXT NOT NULL DEFAULT '',
    sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shared_classroom_transcripts (
    id         BIGSERIAL PRIMARY KEY,
    room_slug  TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    at_label   TEXT NOT NULL DEFAULT '',
    speaker    TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shared_classroom_assignments (
    id         BIGSERIAL PRIMARY KEY,
    room_slug  TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'Homework',
    due_label  TEXT NOT NULL DEFAULT '',
    tint_hex   TEXT NOT NULL DEFAULT '#1D4ED8',
    soft_hex   TEXT NOT NULL DEFAULT '#EFF6FF',
    status     TEXT NOT NULL DEFAULT 'todo',
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shared_classroom_resources (
    id         BIGSERIAL PRIMARY KEY,
    room_slug  TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    meta       TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shared_classroom_breakouts (
    id            BIGSERIAL PRIMARY KEY,
    room_slug     TEXT NOT NULL REFERENCES shared_classroom_rooms(slug) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    members_count INT NOT NULL DEFAULT 0,
    sort_order    INT NOT NULL DEFAULT 0
);

ALTER TABLE shared_classroom_chat
    ADD COLUMN IF NOT EXISTS time_label TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS photo_asset TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS is_teacher BOOLEAN NOT NULL DEFAULT false;

-- +goose Down
DROP TABLE IF EXISTS shared_classroom_breakouts;
DROP TABLE IF EXISTS shared_classroom_resources;
DROP TABLE IF EXISTS shared_classroom_assignments;
DROP TABLE IF EXISTS shared_classroom_transcripts;
DROP TABLE IF EXISTS shared_classroom_participants;
DROP TABLE IF EXISTS shared_classroom_tiles;
DROP TABLE IF EXISTS shared_classroom_rooms;
CREATE TABLE shared_classroom_rooms (
    slug         TEXT PRIMARY KEY,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
