-- +goose Up
-- One-to-one career counselling in a learner's Career Compass (/learn/careers?tab=counselor and /counseling/:session).
--
-- career_counsellors: the counsellors Maple has checked, with what a learner sees before booking (no ratings or session
-- counts are kept, since Maple has none to show). career_counselling_slots: the times each counsellor offers.
-- career_counselling_bookings: a learner's booking of one slot, with the topic they chose and the private video room
-- (Jitsi) the session meets in. A slot has at most one booking that isn't cancelled.
CREATE TABLE career_counsellors (
    id          bigserial PRIMARY KEY,
    name        text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    title       text        NOT NULL DEFAULT '' CHECK (length(title) <= 160),
    about       text        NOT NULL DEFAULT '' CHECK (length(about) <= 600),
    location    text        NOT NULL DEFAULT '' CHECK (length(location) <= 120),
    languages   text[]      NOT NULL DEFAULT '{}',
    focus       text[]      NOT NULL DEFAULT '{}',
    areas       text[]      NOT NULL DEFAULT '{}',
    photo_key   text        NOT NULL DEFAULT '' CHECK (photo_key = '' OR photo_key ~ '^[a-z0-9][a-z0-9/._-]*$'),
    verified_on date,
    active      boolean     NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE career_counselling_slots (
    id            bigserial PRIMARY KEY,
    counsellor_id bigint      NOT NULL REFERENCES career_counsellors(id) ON DELETE CASCADE,
    starts_at     timestamptz NOT NULL,
    minutes       integer     NOT NULL DEFAULT 45 CHECK (minutes BETWEEN 15 AND 120),
    UNIQUE (counsellor_id, starts_at)
);
CREATE INDEX career_counselling_slots_starts_idx ON career_counselling_slots (starts_at);

CREATE TABLE career_counselling_bookings (
    id           bigserial PRIMARY KEY,
    slot_id      bigint      NOT NULL REFERENCES career_counselling_slots(id) ON DELETE CASCADE,
    learner_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    topic        text        NOT NULL CHECK (length(topic) BETWEEN 1 AND 120),
    room         text        NOT NULL UNIQUE CHECK (room ~ '^maple-[a-z0-9]{20}$'),
    created_at   timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz
);
CREATE UNIQUE INDEX career_counselling_bookings_open_slot_idx ON career_counselling_bookings (slot_id) WHERE cancelled_at IS NULL;
CREATE INDEX career_counselling_bookings_learner_idx ON career_counselling_bookings (learner_id, created_at DESC);

-- +goose Down
DROP TABLE career_counselling_bookings;
DROP TABLE career_counselling_slots;
DROP TABLE career_counsellors;
