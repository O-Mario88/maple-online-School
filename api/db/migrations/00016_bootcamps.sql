-- +goose Up
-- Bootcamps: short Maple courses of live sessions with a teacher, open to any learner (not tied to a
-- school's class). A learner enrols (paid from their wallet when it has a price), joins each session
-- in its meeting room, and watches the replay after. Progress is the sessions held so far.

CREATE TABLE bootcamps (
    id          bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug        text    NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,80}$'),
    title       text    NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
    subject     text    NOT NULL CHECK (length(subject) BETWEEN 1 AND 60),
    host_id     bigint  NOT NULL REFERENCES accounts_user(id),
    certificate boolean NOT NULL DEFAULT false,
    price_minor bigint  NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
    currency    char(3) NOT NULL DEFAULT 'UGX',
    published   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bootcamp_sessions (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bootcamp_id  bigint NOT NULL REFERENCES bootcamps(id),
    position     int    NOT NULL CHECK (position > 0),
    title        text   NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    short        text   NOT NULL DEFAULT '',
    starts_at    timestamptz NOT NULL,
    minutes      int    NOT NULL CHECK (minutes BETWEEN 10 AND 240),
    meeting_link text   NOT NULL,
    replay_url   text,
    UNIQUE (bootcamp_id, position)
);
CREATE INDEX bootcamp_sessions_start ON bootcamp_sessions (bootcamp_id, starts_at);

CREATE TABLE bootcamp_enrolments (
    bootcamp_id bigint NOT NULL REFERENCES bootcamps(id),
    learner_id  bigint NOT NULL REFERENCES accounts_user(id),
    enrolled_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (bootcamp_id, learner_id)
);
CREATE INDEX bootcamp_enrolments_learner ON bootcamp_enrolments (learner_id);

-- A learner joined this session (recorded when they open its room).
CREATE TABLE bootcamp_attendance (
    session_id bigint NOT NULL REFERENCES bootcamp_sessions(id),
    learner_id bigint NOT NULL REFERENCES accounts_user(id),
    joined_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, learner_id)
);

-- +goose Down
DROP TABLE bootcamp_attendance;
DROP TABLE bootcamp_enrolments;
DROP TABLE bootcamp_sessions;
DROP TABLE bootcamps;
