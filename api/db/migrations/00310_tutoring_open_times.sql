-- +goose Up
-- Booking a time from a teacher's page (/@handle), as its design's booking card does: the times come from the
-- tutoring hours the teacher publishes in their storefront editor, and a learner books a 1:1 or a seat in a small
-- group class at one of them. A teacher who runs group classes sets the group's price, length and seats here.
ALTER TABLE tutor_profiles
    ADD COLUMN group_price_minor bigint CHECK (group_price_minor > 0),
    ADD COLUMN group_minutes     integer CHECK (group_minutes BETWEEN 5 AND 120),
    ADD COLUMN group_seats       integer CHECK (group_seats BETWEEN 2 AND 30),
    ADD CONSTRAINT tutor_profiles_group_whole CHECK (
        (group_price_minor IS NULL) = (group_minutes IS NULL) AND (group_minutes IS NULL) = (group_seats IS NULL));

-- 'slot' is a 1:1 at a chosen time and 'group' a seat in a group class at one; both start at their time once paid.
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_kind_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_kind_check CHECK (kind IN ('rescue', 'request', 'slot', 'group'));

-- +goose Down
ALTER TABLE tutor_bookings DROP CONSTRAINT tutor_bookings_kind_check;
ALTER TABLE tutor_bookings ADD CONSTRAINT tutor_bookings_kind_check CHECK (kind IN ('rescue', 'request')) NOT VALID;
ALTER TABLE tutor_profiles DROP CONSTRAINT tutor_profiles_group_whole,
    DROP COLUMN group_price_minor, DROP COLUMN group_minutes, DROP COLUMN group_seats;
