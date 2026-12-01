-- +goose Up
-- Tutoring a parent books for their child (internal/ops recommendations → internal/tutoring): the parent's
-- wallet pays when they book, and the session waits as 'requested', with no time, until the tutor schedules
-- it (it then becomes 'booked') or declines it (it is cancelled and the payer refunded in full).
ALTER TABLE tutor_bookings ALTER COLUMN starts_at DROP NOT NULL;
ALTER TABLE tutor_bookings ADD COLUMN payer_id bigint REFERENCES accounts_user(id);
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check
    CHECK (status IN ('requested', 'booked', 'done', 'cancelled'));
-- Only a request waits without a time; a booked or finished session always has one.
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_time_check
    CHECK (status IN ('requested', 'cancelled') OR starts_at IS NOT NULL);
CREATE INDEX tutor_bookings_payer ON tutor_bookings (payer_id) WHERE payer_id IS NOT NULL;

-- What accepting a recommendation did: the reading it assigned, or the session it booked.
ALTER TABLE ops.recommendations ADD COLUMN outcome_json jsonb;

-- +goose Down
ALTER TABLE ops.recommendations DROP COLUMN outcome_json;
DROP INDEX tutor_bookings_payer;
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_time_check;
DELETE FROM tutor_bookings WHERE starts_at IS NULL;
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_status_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_status_check CHECK (status IN ('booked', 'done', 'cancelled'));
ALTER TABLE tutor_bookings DROP COLUMN payer_id;
ALTER TABLE tutor_bookings ALTER COLUMN starts_at SET NOT NULL;
