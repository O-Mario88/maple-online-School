-- Instant tutoring and the Maple wallet (migration 00015).

-- name: AvailableTutors :many
-- Tutors taking sessions now, most reviewed (most experienced) first; a rating and its review count come from learners' reviews.
SELECT p.user_id, u.full_name, p.subject, p.short, p.levels, p.price_minor, p.currency, p.session_minutes,
       COALESCE(avg(r.rating), 0)::float8 AS rating, count(r.booking_id)::int AS reviews
FROM tutor_profiles p
JOIN accounts_user u ON u.id = p.user_id
LEFT JOIN tutor_bookings b ON b.tutor_id = p.user_id
LEFT JOIN tutor_reviews r ON r.booking_id = b.id
WHERE p.available AND u.is_active AND (sqlc.narg(subject)::text IS NULL OR p.subject ILIKE sqlc.narg(subject))
GROUP BY p.user_id, u.full_name
ORDER BY reviews DESC, rating DESC, p.user_id
LIMIT 50;

-- name: GetTutor :one
SELECT p.user_id, u.full_name, p.subject, p.price_minor, p.currency, p.session_minutes, p.meeting_link, p.available
FROM tutor_profiles p JOIN accounts_user u ON u.id = p.user_id
WHERE p.user_id = $1 AND u.is_active;

-- name: UpsertTutorProfile :exec
INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (user_id) DO UPDATE SET subject = EXCLUDED.subject, short = EXCLUDED.short, levels = EXCLUDED.levels,
    price_minor = EXCLUDED.price_minor, currency = EXCLUDED.currency, session_minutes = EXCLUDED.session_minutes,
    meeting_link = EXCLUDED.meeting_link, available = EXCLUDED.available;

-- name: LockWalletOwner :exec
-- Serialises one person's wallet: a booking checks the balance and spends it in one step.
SELECT id FROM accounts_user WHERE id = $1 FOR UPDATE;

-- name: WalletBalance :one
SELECT COALESCE(sum(amount_minor), 0)::bigint FROM wallet_entries WHERE user_id = $1 AND currency = $2;

-- name: AddWalletEntry :exec
INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference) VALUES ($1, $2, $3, $4, $5);

-- name: WalletEntries :many
SELECT id, amount_minor, currency, kind, reference, created_at FROM wallet_entries
WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20;

-- name: BookingByKey :one
SELECT id FROM tutor_bookings WHERE learner_id = $1 AND idempotency_key = $2;

-- name: CreateBooking :one
INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, idempotency_key)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id;

-- name: GetBooking :one
SELECT b.id, b.learner_id, l.full_name AS learner_name, b.tutor_id, t.full_name AS tutor_name, b.subject, b.starts_at,
       b.minutes, b.price_minor, b.currency, b.status, b.kind, p.meeting_link, COALESCE(b.payer_id, 0)::bigint AS payer_id
FROM tutor_bookings b
JOIN accounts_user l ON l.id = b.learner_id
JOIN accounts_user t ON t.id = b.tutor_id
JOIN tutor_profiles p ON p.user_id = b.tutor_id
WHERE b.id = $1;

-- name: MyBookings :many
-- A learner's bookings, a tutor's, or the ones a parent paid for: requests waiting for a time first, then newest.
SELECT b.id, b.learner_id, l.full_name AS learner_name, b.tutor_id, t.full_name AS tutor_name, b.subject, b.starts_at,
       b.minutes, b.price_minor, b.currency, b.status, b.kind, p.meeting_link, COALESCE(b.payer_id, 0)::bigint AS payer_id
FROM tutor_bookings b
JOIN accounts_user l ON l.id = b.learner_id
JOIN accounts_user t ON t.id = b.tutor_id
JOIN tutor_profiles p ON p.user_id = b.tutor_id
-- A tutor sees a booking only once it is paid.
WHERE b.learner_id = $1 OR b.payer_id = $1 OR (b.tutor_id = $1 AND b.status NOT IN ('awaiting_payment', 'payment_failed'))
ORDER BY b.starts_at DESC NULLS FIRST, b.id DESC
LIMIT 50;

-- name: AddReview :exec
INSERT INTO tutor_reviews (booking_id, rating, comment) VALUES ($1, $2, $3)
ON CONFLICT (booking_id) DO NOTHING;

-- name: CreateSessionRequest :one
-- A session someone else pays for (a parent for their child), waiting for the tutor to set a time.
INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key, payer_id, kind)
VALUES (sqlc.arg(learner_id), sqlc.arg(tutor_id), sqlc.arg(subject), NULL, sqlc.arg(minutes), sqlc.arg(price_minor), sqlc.arg(currency),
        'requested', sqlc.arg(idempotency_key), sqlc.arg(payer_id), 'request')
RETURNING id;

-- name: LockBooking :one
SELECT id, learner_id, tutor_id, COALESCE(payer_id, 0)::bigint AS payer_id, subject, status, price_minor, currency, kind, minutes
FROM tutor_bookings WHERE id = $1 FOR UPDATE;

-- name: ScheduleBooking :exec
UPDATE tutor_bookings SET status = 'booked', starts_at = sqlc.arg(starts_at) WHERE id = sqlc.arg(id) AND status = 'requested';

-- name: CancelBooking :exec
UPDATE tutor_bookings SET status = 'cancelled' WHERE id = $1;

-- Tutoring paid directly (migration 00140).

-- name: CreateUnpaidBooking :one
-- A booking waiting for its payment: a rescue (it starts when paid) or a parent's request (it then waits for a time).
INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key, payer_id, kind)
VALUES (@learner_id, @tutor_id, @subject, NULL, @minutes, @price_minor, @currency, 'awaiting_payment', @idempotency_key,
        sqlc.narg(payer_id), @kind)
RETURNING id;

-- name: AddTutoringPayment :one
INSERT INTO tutoring_payments (booking_id, payer_id, method, phone, amount_minor, currency)
VALUES (@booking_id, @payer_id, @method, @phone, @amount_minor, @currency)
RETURNING id;

-- name: WaitingTutoringPayment :one
-- A booking's payment that hasn't been sent to its provider yet.
SELECT id, method, phone, provider, amount_minor, currency FROM tutoring_payments
WHERE booking_id = @booking_id AND status = 'pending' AND provider_reference IS NULL;

-- name: SetTutoringPaymentReference :exec
UPDATE tutoring_payments SET provider = @provider, provider_reference = @provider_reference WHERE id = @id;

-- name: FailTutoringPayment :one
UPDATE tutoring_payments SET status = 'failed', failure_reason = @failure_reason, settled_at = now()
WHERE id = @id AND status = 'pending'
RETURNING booking_id;

-- name: TutoringPaymentByReference :one
SELECT id, booking_id, payer_id, status, amount_minor, currency, method FROM tutoring_payments
WHERE provider = @provider AND provider_reference = @provider_reference FOR UPDATE;

-- name: SucceedTutoringPayment :exec
UPDATE tutoring_payments SET status = 'succeeded', settled_at = now() WHERE id = @id AND status = 'pending';

-- name: SetBookingStatus :exec
UPDATE tutor_bookings SET status = @status WHERE id = @id;

-- name: StartPaidRescue :exec
UPDATE tutor_bookings SET status = 'booked', starts_at = @starts_at WHERE id = @id AND status = 'awaiting_payment';

-- name: PaidTutoringPayment :one
SELECT id, provider, COALESCE(provider_reference, '')::text AS provider_reference, amount_minor, currency, refund_status,
       method, COALESCE(settled_at, created_at)::timestamptz AS settled_at
FROM tutoring_payments WHERE booking_id = @booking_id AND status = 'succeeded' FOR UPDATE;

-- name: SetTutoringRefund :exec
UPDATE tutoring_payments SET refund_status = @refund_status, refund_reference = @refund_reference WHERE id = @id;

-- name: DeliveredUnpostedTutoring :many
-- Paid sessions that have ended and whose delivery Maple's ledger hasn't recorded yet (phase 23c, Flow D1).
SELECT p.id, p.booking_id, p.method, p.amount_minor, COALESCE(p.settled_at, p.created_at)::timestamptz AS settled_at, b.tutor_id
FROM tutoring_payments p JOIN tutor_bookings b ON b.id = p.booking_id
WHERE p.status = 'succeeded' AND p.refund_status = 'none' AND p.currency = 'UGX'
  AND b.status IN ('booked', 'done') AND b.starts_at + make_interval(mins => b.minutes) <= @now
  AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.idempotency_key = 'tutoring:' || p.id || ':delivered')
ORDER BY p.id LIMIT @batch;
