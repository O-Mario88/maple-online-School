-- +goose Up
-- Parent Portal › Messages & Meeting Booker:
-- threads, chat messages, booked parent-teacher meetings, and school announcements.

CREATE TABLE IF NOT EXISTS parent_message_threads (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    thread_key     TEXT NOT NULL,
    kind           TEXT NOT NULL CHECK (kind IN ('teacher', 'announcements', 'support')),
    name           TEXT NOT NULL,
    avatar_asset   TEXT NOT NULL DEFAULT '',
    subject        TEXT NOT NULL DEFAULT '',
    child_label    TEXT NOT NULL DEFAULT '',
    preview        TEXT NOT NULL DEFAULT '',
    preview_long   TEXT NOT NULL DEFAULT '',
    time_label     TEXT NOT NULL DEFAULT 'Just now',
    unread_count   INT NOT NULL DEFAULT 0,
    online         BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order     INT NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_user_id, thread_key)
);

CREATE INDEX IF NOT EXISTS parent_message_threads_parent_idx
    ON parent_message_threads (parent_user_id, sort_order, id);

CREATE TABLE IF NOT EXISTS parent_chat_messages (
    id             BIGSERIAL PRIMARY KEY,
    thread_id      BIGINT NOT NULL REFERENCES parent_message_threads(id) ON DELETE CASCADE,
    sender_side    TEXT NOT NULL CHECK (sender_side IN ('teacher', 'me')),
    body           TEXT NOT NULL,
    time_label     TEXT NOT NULL,
    voice_duration TEXT NOT NULL DEFAULT '',
    file_name      TEXT NOT NULL DEFAULT '',
    file_size      TEXT NOT NULL DEFAULT '',
    sort_order     INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS parent_chat_messages_thread_idx
    ON parent_chat_messages (thread_id, sort_order, id);

CREATE TABLE IF NOT EXISTS parent_teacher_meetings (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    teacher_name   TEXT NOT NULL,
    subject        TEXT NOT NULL DEFAULT '',
    child_label    TEXT NOT NULL DEFAULT '',
    meeting_type   TEXT NOT NULL DEFAULT 'Parent–Teacher Meeting',
    mode           TEXT NOT NULL DEFAULT 'video',
    when_label     TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Rescheduled', 'Cancelled')),
    avatar_asset   TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_user_id, teacher_name, when_label)
);

CREATE INDEX IF NOT EXISTS parent_teacher_meetings_parent_idx
    ON parent_teacher_meetings (parent_user_id, id DESC);

CREATE TABLE IF NOT EXISTS parent_school_announcements (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title          TEXT NOT NULL,
    body           TEXT NOT NULL,
    date_label     TEXT NOT NULL,
    icon           TEXT NOT NULL DEFAULT 'clock',
    tone           TEXT NOT NULL DEFAULT 'orange',
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, title)
);

-- +goose Down
DROP TABLE IF EXISTS parent_school_announcements;
DROP TABLE IF EXISTS parent_teacher_meetings;
DROP TABLE IF EXISTS parent_chat_messages;
DROP TABLE IF EXISTS parent_message_threads;
