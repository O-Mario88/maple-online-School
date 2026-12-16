-- +goose Up
-- Maple Command › Communications › Messages: Maple's own conversations with schools, teachers, parents and its
-- teams. A conversation keeps how it is shown in the inbox (its kind, line under the name, icon or photo, its
-- preview and when it last moved, how many messages are unread and how many mention the inbox), the people in it,
-- its messages with the file attached and who reacted, the files and links shared in it, the tasks and meetings made
-- from it, and which admins have muted it.

CREATE TABLE command_comms_threads (
    id           bigserial   PRIMARY KEY,
    ref          text        NOT NULL UNIQUE CHECK (length(ref) BETWEEN 1 AND 40),
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    kind         text        NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
    sub          text        NOT NULL DEFAULT '' CHECK (length(sub) <= 120),
    icon         text        NOT NULL DEFAULT '' CHECK (length(icon) <= 40),
    tone         text        NOT NULL DEFAULT '' CHECK (length(tone) <= 20),
    photo_key    text        NOT NULL DEFAULT '',
    verified     boolean     NOT NULL DEFAULT false,
    created_at   timestamptz,
    created_by   text        NOT NULL DEFAULT '' CHECK (length(created_by) <= 120),
    archived     boolean     NOT NULL DEFAULT false,
    unread       integer     NOT NULL DEFAULT 0 CHECK (unread >= 0),
    mentions     integer     NOT NULL DEFAULT 0 CHECK (mentions >= 0),
    preview      text        NOT NULL DEFAULT '' CHECK (length(preview) <= 300),
    last_at      timestamptz NOT NULL
);
CREATE INDEX command_comms_threads_last ON command_comms_threads (last_at DESC, id DESC);

CREATE TABLE command_comms_participants (
    thread_id bigint  NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    position  integer NOT NULL,
    name      text    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    role      text    NOT NULL DEFAULT '' CHECK (length(role) <= 80),
    photo_key text    NOT NULL DEFAULT '',
    online    boolean NOT NULL DEFAULT false,
    PRIMARY KEY (thread_id, position)
);

CREATE TABLE command_comms_messages (
    id        bigserial   PRIMARY KEY,
    thread_id bigint      NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    at        timestamptz NOT NULL,
    by_name   text        NOT NULL CHECK (length(by_name) BETWEEN 1 AND 120),
    body      text        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    mentions  text[]      NOT NULL DEFAULT '{}',
    file_name text        NOT NULL DEFAULT '' CHECK (length(file_name) <= 200),
    file_size text        NOT NULL DEFAULT '' CHECK (length(file_size) <= 20)
);
CREATE INDEX command_comms_messages_thread ON command_comms_messages (thread_id, at, id);

CREATE TABLE command_comms_reactions (
    seq        bigserial PRIMARY KEY,
    message_id bigint    NOT NULL REFERENCES command_comms_messages (id) ON DELETE CASCADE,
    emoji      text      NOT NULL CHECK (length(emoji) BETWEEN 1 AND 16),
    who        text      NOT NULL CHECK (length(who) BETWEEN 1 AND 120),
    UNIQUE (message_id, emoji, who)
);

CREATE TABLE command_comms_files (
    thread_id bigint  NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    position  integer NOT NULL,
    name      text    NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    size      text    NOT NULL DEFAULT '' CHECK (length(size) <= 20),
    kind      text    NOT NULL CHECK (kind IN ('pdf', 'doc', 'xls')),
    shared_on date    NOT NULL,
    PRIMARY KEY (thread_id, position)
);

CREATE TABLE command_comms_links (
    thread_id bigint  NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    position  integer NOT NULL,
    url       text    NOT NULL CHECK (length(url) BETWEEN 1 AND 500),
    PRIMARY KEY (thread_id, position)
);

CREATE TABLE command_comms_tasks (
    id        bigserial   PRIMARY KEY,
    thread_id bigint      NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    body      text        NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
    by_name   text        NOT NULL CHECK (length(by_name) BETWEEN 1 AND 120),
    at        timestamptz NOT NULL
);
CREATE INDEX command_comms_tasks_thread ON command_comms_tasks (thread_id, at DESC, id DESC);

CREATE TABLE command_comms_meetings (
    id        bigserial   PRIMARY KEY,
    thread_id bigint      NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    starts_at timestamptz NOT NULL,
    minutes   integer     NOT NULL CHECK (minutes BETWEEN 5 AND 480),
    by_name   text        NOT NULL CHECK (length(by_name) BETWEEN 1 AND 120),
    at        timestamptz NOT NULL
);
CREATE INDEX command_comms_meetings_thread ON command_comms_meetings (thread_id, at DESC, id DESC);

CREATE TABLE command_comms_mutes (
    thread_id bigint NOT NULL REFERENCES command_comms_threads (id) ON DELETE CASCADE,
    user_id   bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    PRIMARY KEY (thread_id, user_id)
);

-- +goose Down
DROP TABLE command_comms_mutes;
DROP TABLE command_comms_meetings;
DROP TABLE command_comms_tasks;
DROP TABLE command_comms_links;
DROP TABLE command_comms_files;
DROP TABLE command_comms_reactions;
DROP TABLE command_comms_messages;
DROP TABLE command_comms_participants;
DROP TABLE command_comms_threads;
