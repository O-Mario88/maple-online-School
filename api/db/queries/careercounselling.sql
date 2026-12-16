-- One-to-one career counselling in a learner's Career Compass.

-- name: CareerCounsellors :many
SELECT id, name, title, about, location, languages, focus, areas, photo_key, verified_on
FROM career_counsellors
WHERE active
ORDER BY name, id;

-- name: OpenCareerCounsellingSlots :many
-- The times still free from now until @until, of counsellors taking bookings.
SELECT s.id, s.counsellor_id, s.starts_at, s.minutes
FROM career_counselling_slots s
JOIN career_counsellors c ON c.id = s.counsellor_id AND c.active
WHERE s.starts_at > now() AND s.starts_at <= @until::timestamptz
  AND NOT EXISTS (SELECT 1 FROM career_counselling_bookings b WHERE b.slot_id = s.id AND b.cancelled_at IS NULL)
ORDER BY s.starts_at, s.id;

-- name: LearnerCareerCounselling :many
-- A learner's bookings that aren't cancelled, newest first.
SELECT b.id, b.topic, b.room, s.counsellor_id, s.starts_at, s.minutes
FROM career_counselling_bookings b
JOIN career_counselling_slots s ON s.id = b.slot_id
WHERE b.learner_id = @learner_id AND b.cancelled_at IS NULL
ORDER BY s.starts_at DESC, b.id DESC
LIMIT 50;

-- name: LockLearnerForCounselling :exec
-- Serialises one learner's bookings, so two at once can't both pass the one-upcoming-session rule.
SELECT pg_advisory_xact_lock(hashtextextended('career-counselling', @learner_id::bigint));

-- name: LearnerUpcomingCounselling :one
-- How many sessions the learner has booked that haven't ended yet.
SELECT count(*)::int
FROM career_counselling_bookings b
JOIN career_counselling_slots s ON s.id = b.slot_id
WHERE b.learner_id = @learner_id AND b.cancelled_at IS NULL
  AND s.starts_at + make_interval(mins => s.minutes) > now();

-- name: CareerCounsellingSlotForBooking :one
-- A slot a learner may still book: in the future, its counsellor taking bookings, and free.
SELECT s.id, s.counsellor_id, s.starts_at, s.minutes
FROM career_counselling_slots s
JOIN career_counsellors c ON c.id = s.counsellor_id AND c.active
WHERE s.id = @slot_id AND s.starts_at > now()
FOR UPDATE OF s;

-- name: AddCareerCounsellingBooking :one
INSERT INTO career_counselling_bookings (slot_id, learner_id, topic, room)
VALUES (@slot_id, @learner_id, @topic, @room)
ON CONFLICT (slot_id) WHERE cancelled_at IS NULL DO NOTHING
RETURNING id;

-- name: CancelCareerCounselling :execrows
-- A learner cancels a session of theirs that hasn't started.
UPDATE career_counselling_bookings b
SET cancelled_at = now()
FROM career_counselling_slots s
WHERE b.id = @booking_id AND b.learner_id = @learner_id AND b.cancelled_at IS NULL
  AND s.id = b.slot_id AND s.starts_at > now();

-- name: LearnerCareerCounsellingSession :one
SELECT b.id, b.topic, b.room, s.counsellor_id, s.starts_at, s.minutes,
       c.name, c.title, c.photo_key
FROM career_counselling_bookings b
JOIN career_counselling_slots s ON s.id = b.slot_id
JOIN career_counsellors c ON c.id = s.counsellor_id
WHERE b.id = @booking_id AND b.learner_id = @learner_id AND b.cancelled_at IS NULL;
