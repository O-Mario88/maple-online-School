-- +goose Up
-- Tutoring is paid directly by mobile money or card when it is booked, not from a Maple wallet (Edwin's decision,
-- 10 Dec 2026, platform audit P10): Maple doesn't hold customers' money for spending with teachers. A booking waits
-- as awaiting_payment until the provider confirms its payment; a refused payment leaves it payment_failed, and
-- the payer may pay again. A rescue starts when it is paid; a parent's request then waits for the tutor's time.
-- A paid session that is declined is refunded to the number that paid. Sessions paid from a wallet before this
-- change are refunded to the wallet, the way they were paid.

ALTER TABLE tutor_bookings ADD COLUMN kind text NOT NULL DEFAULT 'rescue' CHECK (kind IN ('rescue', 'request'));
UPDATE tutor_bookings SET kind = 'request' WHERE payer_id IS NOT NULL;

ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check
    CHECK (status IN ('awaiting_payment', 'payment_failed', 'requested', 'booked', 'done', 'cancelled'));
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_time_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_time_check
    CHECK (status IN ('awaiting_payment', 'payment_failed', 'requested', 'cancelled') OR starts_at IS NOT NULL);

-- Each attempt to pay for a booking. At most one waits at a time and at most one succeeds.
CREATE TABLE tutoring_payments (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id         bigint      NOT NULL REFERENCES tutor_bookings(id),
    payer_id           bigint      NOT NULL REFERENCES accounts_user(id),
    method             text        NOT NULL CHECK (method IN ('mtn_momo', 'airtel_money', 'card')),
    phone              text        NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
    provider           text        NOT NULL DEFAULT '', -- set when the payment goes to its provider
    provider_reference text        UNIQUE,
    amount_minor       bigint      NOT NULL CHECK (amount_minor > 0),
    currency           char(3)     NOT NULL,
    status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
    failure_reason     text        NOT NULL DEFAULT '' CHECK (length(failure_reason) <= 200),
    -- refund_due: the booking was cancelled after it was paid and the money hasn't gone back yet.
    refund_status      text        NOT NULL DEFAULT 'none' CHECK (refund_status IN ('none', 'refund_due', 'refunded')),
    refund_reference   text        NOT NULL DEFAULT '',
    created_at         timestamptz NOT NULL DEFAULT now(),
    settled_at         timestamptz,
    CHECK (refund_status = 'none' OR status = 'succeeded')
);
CREATE INDEX tutoring_payments_booking ON tutoring_payments (booking_id);
CREATE UNIQUE INDEX tutoring_payments_one_waiting ON tutoring_payments (booking_id) WHERE status = 'pending';
CREATE UNIQUE INDEX tutoring_payments_one_paid ON tutoring_payments (booking_id) WHERE status = 'succeeded';
CREATE INDEX tutoring_payments_refund_due ON tutoring_payments (created_at) WHERE refund_status = 'refund_due';

-- +goose Down
DROP TABLE tutoring_payments;
UPDATE tutor_bookings SET status = 'cancelled' WHERE status IN ('awaiting_payment', 'payment_failed');
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_time_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_time_check
    CHECK (status IN ('requested', 'cancelled') OR starts_at IS NOT NULL);
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check
    CHECK (status IN ('requested', 'booked', 'done', 'cancelled'));
ALTER TABLE tutor_bookings DROP COLUMN kind;
