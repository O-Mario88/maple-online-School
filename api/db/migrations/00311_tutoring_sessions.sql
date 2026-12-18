-- +goose Up
-- Tutoring sessions a teacher creates, the way they schedule a live class (Edwin, 18 Dec 2026): a 1:1 or a small
-- group at a time they choose, with a price. The teacher adds their own learners (each is invited and pays to
-- confirm their place) and, when the session is open, learners register from the teacher's page.
CREATE TABLE tutoring_sessions (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tutor_id    bigint      NOT NULL REFERENCES tutor_profiles(user_id) ON DELETE CASCADE,
    title       text        NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    kind        text        NOT NULL CHECK (kind IN ('one', 'group')),
    starts_at   timestamptz NOT NULL,
    minutes     integer     NOT NULL CHECK (minutes BETWEEN 15 AND 120),
    seats       integer     NOT NULL CHECK (seats BETWEEN 1 AND 30),
    price_minor bigint      NOT NULL CHECK (price_minor > 0),
    currency    char(3)     NOT NULL DEFAULT 'UGX',
    open        boolean     NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (kind = 'group' OR seats = 1)
);
CREATE INDEX tutoring_sessions_tutor ON tutoring_sessions (tutor_id, starts_at);

-- A booking in a session; 'invited' is a learner the teacher added, holding their place until they pay.
ALTER TABLE tutor_bookings ADD COLUMN session_id bigint REFERENCES tutoring_sessions(id) ON DELETE SET NULL;
CREATE INDEX tutor_bookings_session ON tutor_bookings (session_id) WHERE session_id IS NOT NULL;
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check CHECK (status IN
    ('invited', 'awaiting_payment', 'payment_failed', 'requested', 'booked', 'done', 'cancelled'));

-- +goose Down
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check CHECK (status IN
    ('awaiting_payment', 'payment_failed', 'requested', 'booked', 'done', 'cancelled')) NOT VALID;
ALTER TABLE tutor_bookings DROP COLUMN session_id;
DROP TABLE tutoring_sessions;
