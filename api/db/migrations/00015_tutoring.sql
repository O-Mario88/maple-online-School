-- +goose Up
-- Instant tutoring ("15-minute Homework Rescue"): verified teachers offer short one-to-one sessions
-- in their meeting room; a learner books one that starts now and pays from their Maple wallet.

CREATE TABLE tutor_profiles (
    user_id         bigint  PRIMARY KEY REFERENCES accounts_user(id),
    subject         text    NOT NULL CHECK (length(subject) BETWEEN 1 AND 60),
    short           text    NOT NULL DEFAULT '',
    levels          text    NOT NULL DEFAULT '',
    price_minor     bigint  NOT NULL CHECK (price_minor > 0),
    currency        char(3) NOT NULL DEFAULT 'UGX',
    session_minutes int     NOT NULL DEFAULT 15 CHECK (session_minutes BETWEEN 5 AND 120),
    meeting_link    text    NOT NULL,
    available       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutor_bookings (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_id      bigint NOT NULL REFERENCES accounts_user(id),
    tutor_id        bigint NOT NULL REFERENCES tutor_profiles(user_id),
    subject         text   NOT NULL,
    starts_at       timestamptz NOT NULL,
    minutes         int    NOT NULL CHECK (minutes BETWEEN 5 AND 120),
    price_minor     bigint NOT NULL CHECK (price_minor > 0),
    currency        char(3) NOT NULL,
    status          text   NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'done', 'cancelled')),
    idempotency_key text   NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, idempotency_key)
);
CREATE INDEX tutor_bookings_tutor ON tutor_bookings (tutor_id, starts_at);

-- A learner's rating of a session they had; a tutor's rating and review count are counted from these.
CREATE TABLE tutor_reviews (
    booking_id bigint PRIMARY KEY REFERENCES tutor_bookings(id),
    rating     int    NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    text   NOT NULL DEFAULT '' CHECK (length(comment) <= 500),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- The Maple wallet: top-ups in (positive), bookings out (negative). The balance is the sum.
CREATE TABLE wallet_entries (
    id           bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint  NOT NULL REFERENCES accounts_user(id),
    amount_minor bigint  NOT NULL CHECK (amount_minor <> 0),
    currency     char(3) NOT NULL,
    kind         text    NOT NULL CHECK (kind IN ('topup', 'booking', 'refund', 'adjustment')),
    reference    text    NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_entries_user ON wallet_entries (user_id, created_at);

-- +goose Down
DROP TABLE wallet_entries;
DROP TABLE tutor_reviews;
DROP TABLE tutor_bookings;
DROP TABLE tutor_profiles;
